import crypto from 'node:crypto';
import type { AgentSettings } from '../../src/lib/agentProviders.ts';
import type {
  AgentProviderId,
  ProviderErrorCode,
  RouteSelectionExplanation,
} from '../../src/lib/ai/aiTypes.ts';
import {
  DEFAULT_NVIDIA_FAST_FALLBACK_CHAIN,
  DEFAULT_OMNIROUTE_COMBO,
  splitRoutingApiKeys,
  type ComboHopPreview,
  type KeyProbeResult,
} from '../../src/lib/ai/routingKeyBundle.ts';
import type { AgentChatMessageInput } from '../agentService.ts';
import { getOpenAIToolsSchema, type AgentToolCall } from '../agentTools.ts';
import { validateExternalHttpUrl } from '../orchestrator.ts';
import { normalizeProviderError, ProviderCallError } from './providerErrors.ts';
import {
  buildTextWithAttachments,
  createIdleAbortController,
  mergeAbortSignals,
  readSseLines,
  type AdapterGenerationResult,
} from './providers/adapterTypes.ts';
import { getUserProviderCredential } from './userProviderCredentials.ts';

export const NVIDIA_CHAT_COMPLETIONS_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';

// Fast per-attempt timeouts: a stalled key or model fails over immediately instead of blocking the whole request.
const FAST_TTFB_TIMEOUT_MS = 12_000;
const REASONING_TTFB_TIMEOUT_MS = 18_000;
const STREAM_IDLE_TIMEOUT_MS = 20_000;
const GENERATE_TIMEOUT_MS = 25_000;
const HEALTH_PROBE_TIMEOUT_MS = 12_000;

const KEY_COOLDOWN_MS: Record<string, number> = {
  rate_limited: 60_000,
  quota_exhausted: 5 * 60_000,
  auth_failed: 10 * 60_000,
  timeout: 30_000,
};

const MODEL_TIMEOUT_COOLDOWN_MS = 45_000;
const MODEL_TIMEOUT_COOLDOWN_CAP_MS = 3 * 60_000;

interface KeyHealthEntry {
  cooldownUntil: number;
  lastErrorCode?: ProviderErrorCode;
}

interface ModelHealthEntry {
  cooldownUntil: number;
  consecutiveTimeouts: number;
  latencySamplesMs: number[];
}

export interface ComboHop {
  kind: 'omniroute' | 'nvidia';
  targetUrl: string;
  apiKey: string;
  modelId: string;
  label: string;
  keySlot?: number;
  totalKeys?: number;
  coolingDown: boolean;
}

export interface OmniRouteConfig {
  url: string;
  apiKey?: string;
  model: string;
}

export interface ComboRoutePlan {
  ok: boolean;
  hops: ComboHop[];
  previews: ComboHopPreview[];
  omniRouteConfigured: boolean;
  nvidiaKeyCount: number;
  error?: string;
  explanation: RouteSelectionExplanation;
}

export interface ComboExecuteInput {
  userId?: string;
  preferredModelId?: string;
  nvidiaApiKeyOverride?: string;
  omniRouteUrlOverride?: string;
  omniRouteApiKeyOverride?: string;
  omniRouteModelOverride?: string;
  systemInstruction: string;
  messages: AgentChatMessageInput[];
  agentConfig: AgentSettings;
  supportsTools: boolean;
  supportsVision: boolean;
  streamMode: boolean;
  abortSignal?: AbortSignal;
  onDelta?: (text: string) => void;
  onStatus?: (status: string) => void;
  onRoute?: (routing: RouteSelectionExplanation) => void;
}

export interface ComboExecuteResult extends AdapterGenerationResult {
  providerUsed: AgentProviderId;
  modelUsed: string;
  routeKind: 'omniroute' | 'nvidia';
  hopLabel: string;
  fallbackUsed: boolean;
  routing: RouteSelectionExplanation;
}

// Track cooldowns solely by SHA-256 hash — plaintext API keys are never persisted in health state.
const keyHealthMap = new Map<string, KeyHealthEntry>();
const modelHealthMap = new Map<string, ModelHealthEntry>();
let keyRoundRobinCursor = 0;

function hashKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

export function isReasoningModelId(modelId: string): boolean {
  return /r1|reason|thinking|qwq|kimi-k3|minimax-m3|nemotron-3.*ultra/i.test(modelId);
}

function resolveMaxTokens(reasoningDepth: string | undefined): number {
  if (reasoningDepth === 'fast') return 1024;
  if (reasoningDepth === 'deep') return 4096;
  return 2048;
}

export function isKeyCoolingDown(rawKey: string, now = Date.now()): boolean {
  const h = hashKey(rawKey);
  const entry = keyHealthMap.get(h);
  if (!entry) return false;
  if (entry.cooldownUntil <= now) {
    keyHealthMap.delete(h);
    return false;
  }
  return true;
}

export function markKeyCooldown(
  rawKey: string,
  code: 'rate_limited' | 'quota_exhausted' | 'auth_failed' | 'timeout',
  retryAfterMs?: number,
  now = Date.now()
): void {
  const fallbackMs = KEY_COOLDOWN_MS[code] ?? 60_000;
  const durationMs =
    typeof retryAfterMs === 'number' && Number.isFinite(retryAfterMs) && retryAfterMs > 0
      ? Math.max(1_000, Math.min(retryAfterMs, 15 * 60_000))
      : fallbackMs;
  keyHealthMap.set(hashKey(rawKey), {
    cooldownUntil: now + durationMs,
    lastErrorCode: code,
  });
}

export function markKeyHealthy(rawKey: string): void {
  keyHealthMap.delete(hashKey(rawKey));
}

export function isModelCoolingDown(modelId: string, now = Date.now()): boolean {
  const entry = modelHealthMap.get(modelId);
  if (!entry) return false;
  if (entry.cooldownUntil <= now) {
    entry.cooldownUntil = 0;
    return false;
  }
  return true;
}

export function recordModelTimeout(modelId: string, now = Date.now()): void {
  const entry = modelHealthMap.get(modelId) ?? {
    cooldownUntil: 0,
    consecutiveTimeouts: 0,
    latencySamplesMs: [],
  };
  entry.consecutiveTimeouts += 1;
  entry.cooldownUntil =
    now + Math.min(MODEL_TIMEOUT_COOLDOWN_CAP_MS, MODEL_TIMEOUT_COOLDOWN_MS * entry.consecutiveTimeouts);
  modelHealthMap.set(modelId, entry);
}

export function recordModelSuccess(modelId: string, latencyMs: number): void {
  const entry = modelHealthMap.get(modelId) ?? {
    cooldownUntil: 0,
    consecutiveTimeouts: 0,
    latencySamplesMs: [],
  };
  entry.consecutiveTimeouts = 0;
  entry.cooldownUntil = 0;
  if (latencyMs > 0) {
    entry.latencySamplesMs.unshift(latencyMs);
    if (entry.latencySamplesMs.length > 12) entry.latencySamplesMs.length = 12;
  }
  modelHealthMap.set(modelId, entry);
}

export function getModelAverageLatencyMs(modelId: string): number | undefined {
  const entry = modelHealthMap.get(modelId);
  if (!entry || entry.latencySamplesMs.length === 0) return undefined;
  return Math.round(
    entry.latencySamplesMs.reduce((sum, v) => sum + v, 0) / entry.latencySamplesMs.length
  );
}

export function validateOmniRouteUrl(rawUrl: string): { ok: true; targetUrl: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'OmniRoute URL is empty.' };
  }
  const allowLocal = process.env.ALLOW_LOCAL_AI === 'true';
  const check = validateExternalHttpUrl(trimmed, allowLocal);
  if (!check.ok || !check.url) {
    return {
      ok: false,
      error: check.error || 'OmniRoute URL failed security validation (use https://, or set ALLOW_LOCAL_AI=true for localhost:20128).',
    };
  }
  const normalized = check.url.replace(/\/+$/, '');
  const targetUrl = normalized.endsWith('/chat/completions')
    ? normalized
    : normalized.endsWith('/v1')
    ? `${normalized}/chat/completions`
    : `${normalized}/v1/chat/completions`;
  return { ok: true, targetUrl };
}

export function collectNvidiaKeys(userId?: string, apiKeyOverride?: string): string[] {
  if (apiKeyOverride?.trim()) {
    return splitRoutingApiKeys(apiKeyOverride);
  }
  const userCred = getUserProviderCredential(userId, 'nvidia');
  if (userCred?.apiKey?.trim()) {
    return splitRoutingApiKeys(userCred.apiKey);
  }
  return splitRoutingApiKeys([
    process.env.NVIDIA_API_KEY ?? '',
    process.env.NVIDIA_API_KEY_2 ?? '',
    process.env.NVIDIA_API_KEY_3 ?? '',
    process.env.NVIDIA_API_KEYS ?? '',
  ]);
}

export function getOrderedHealthyNvidiaKeys(
  userId?: string,
  apiKeyOverride?: string,
  now = Date.now()
): { keys: string[]; allCoolingDown: boolean; soonestRetryMs?: number } {
  const pool = collectNvidiaKeys(userId, apiKeyOverride);
  if (pool.length === 0) return { keys: [], allCoolingDown: false };

  const healthy = pool.filter((k) => !isKeyCoolingDown(k, now));
  if (healthy.length > 0) {
    const start = keyRoundRobinCursor % healthy.length;
    keyRoundRobinCursor = (keyRoundRobinCursor + 1) % 1_000_000;
    return {
      keys: [...healthy.slice(start), ...healthy.slice(0, start)],
      allCoolingDown: false,
    };
  }

  let soonestKey = pool[0];
  let soonestUntil = Infinity;
  for (const k of pool) {
    const until = keyHealthMap.get(hashKey(k))?.cooldownUntil ?? now;
    if (until < soonestUntil) {
      soonestUntil = until;
      soonestKey = k;
    }
  }
  return {
    keys: [soonestKey],
    allCoolingDown: true,
    soonestRetryMs: Math.max(0, soonestUntil - now),
  };
}

export function resolveOmniRouteConfig(
  userId?: string,
  overrides?: { url?: string; apiKey?: string; model?: string }
): { ok: true; config: OmniRouteConfig | null } | { ok: false; error: string } {
  const userCustom = getUserProviderCredential(userId, 'custom');
  const rawUrl =
    overrides?.url?.trim() ||
    userCustom?.baseUrl?.trim() ||
    process.env.OMNIROUTE_BASE_URL?.trim() ||
    '';
  if (!rawUrl) return { ok: true, config: null };

  const validated = validateOmniRouteUrl(rawUrl);
  if (!validated.ok) return { ok: false, error: validated.error };

  const apiKey =
    overrides?.apiKey?.trim() ||
    userCustom?.apiKey?.trim() ||
    process.env.OMNIROUTE_API_KEY?.trim() ||
    'omniroute-local';
  const model =
    overrides?.model?.trim() ||
    userCustom?.secondaryKey?.trim() ||
    process.env.OMNIROUTE_MODEL?.trim() ||
    DEFAULT_OMNIROUTE_COMBO;

  return {
    ok: true,
    config: {
      url: validated.targetUrl,
      apiKey,
      model,
    },
  };
}

/**
 * Builds the deterministic OpenUltron-style combo route plan in < 1ms:
 *   1. Optional OmniRoute gateway (/v1/chat/completions)
 *   2. Ordered NVIDIA NIM keys on the preferred model (healthy keys first, round-robin)
 *   3. Fast NVIDIA fallback models (nemotron-3.5-lightning → nemotron-3-nano-omni → gemma-3-12b)
 */
export function buildComboPlan(input: {
  userId?: string;
  preferredModelId?: string;
  nvidiaApiKeyOverride?: string;
  omniRouteUrlOverride?: string;
  omniRouteApiKeyOverride?: string;
  omniRouteModelOverride?: string;
  now?: number;
}): ComboRoutePlan {
  const now = input.now ?? Date.now();
  const hops: ComboHop[] = [];
  const excludedReasons: string[] = [];

  const omniResolved = resolveOmniRouteConfig(input.userId, {
    url: input.omniRouteUrlOverride,
    apiKey: input.omniRouteApiKeyOverride,
    model: input.omniRouteModelOverride,
  });

  if (!omniResolved.ok) {
    excludedReasons.push(`OmniRoute skipped: ${omniResolved.error}`);
  } else if (omniResolved.config) {
    hops.push({
      kind: 'omniroute',
      targetUrl: omniResolved.config.url,
      apiKey: omniResolved.config.apiKey || 'omniroute-local',
      modelId: omniResolved.config.model,
      label: `OmniRoute (${omniResolved.config.model})`,
      coolingDown: false,
    });
  }

  const allNvidiaKeys = collectNvidiaKeys(input.userId, input.nvidiaApiKeyOverride);
  const { keys: orderedKeys, allCoolingDown } = getOrderedHealthyNvidiaKeys(
    input.userId,
    input.nvidiaApiKeyOverride,
    now
  );

  if (allNvidiaKeys.length > 0 && allCoolingDown) {
    excludedReasons.push('All NVIDIA keys cooling down; trying soonest-expiring key.');
  }

  const primaryModel = input.preferredModelId?.trim() || DEFAULT_NVIDIA_FAST_FALLBACK_CHAIN[0];
  const candidateModels = Array.from(
    new Set([primaryModel, ...DEFAULT_NVIDIA_FAST_FALLBACK_CHAIN])
  );
  // Move cooling-down models behind healthy models while still keeping them as last resort.
  const healthyModels = candidateModels.filter((m) => !isModelCoolingDown(m, now));
  const coolingModels = candidateModels.filter((m) => isModelCoolingDown(m, now));
  const orderedModels = [...healthyModels, ...coolingModels];

  if (coolingModels.length > 0) {
    excludedReasons.push(`Cooling models deferred: ${coolingModels.join(', ')}`);
  }

  for (const modelId of orderedModels) {
    const modelCooling = isModelCoolingDown(modelId, now);
    orderedKeys.forEach((apiKey, idx) => {
      const slot = idx + 1;
      hops.push({
        kind: 'nvidia',
        targetUrl: NVIDIA_CHAT_COMPLETIONS_URL,
        apiKey,
        modelId,
        label: `NVIDIA Key ${slot}/${orderedKeys.length}`,
        keySlot: slot,
        totalKeys: orderedKeys.length,
        coolingDown: isKeyCoolingDown(apiKey, now) || modelCooling,
      });
    });
  }

  const previews: ComboHopPreview[] = hops.map((h) => ({
    kind: h.kind,
    label: h.label,
    modelId: h.modelId,
    keySlot: h.keySlot,
    totalKeys: h.totalKeys,
    coolingDown: h.coolingDown,
  }));

  if (hops.length === 0) {
    const msg =
      !omniResolved.ok
        ? omniResolved.error
        : 'No NVIDIA API key or OmniRoute gateway URL is configured yet. Open Models & Keys to add one.';
    return {
      ok: false,
      hops: [],
      previews: [],
      omniRouteConfigured: false,
      nvidiaKeyCount: 0,
      error: msg,
      explanation: {
        mode: 'auto_free',
        taskProfile: 'fast',
        selectedProviderId: 'nvidia',
        selectedModelId: primaryModel,
        reason: msg,
        fallbackUsed: false,
        candidateCount: 0,
        excludedReasons,
      },
    };
  }

  const first = hops[0];
  return {
    ok: true,
    hops,
    previews,
    omniRouteConfigured: Boolean(omniResolved.ok && omniResolved.config),
    nvidiaKeyCount: allNvidiaKeys.length,
    explanation: {
      mode: 'auto_free',
      taskProfile: 'fast',
      selectedProviderId: first.kind === 'omniroute' ? 'custom' : 'nvidia',
      selectedModelId: first.modelId,
      reason: `Combo router (${DEFAULT_OMNIROUTE_COMBO}): ${first.label} · ${first.modelId}`,
      fallbackUsed: false,
      candidateCount: hops.length,
      excludedReasons,
    },
  };
}

function buildMessagesPayload(
  systemInstruction: string,
  messages: AgentChatMessageInput[],
  supportsVision: boolean
): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [{ role: 'system', content: systemInstruction }];
  for (const msg of messages) {
    if (msg.role === 'user') {
      const imageAtts = (msg.attachments ?? []).filter(
        (a) => a.base64Data && a.mimeType.startsWith('image/') && supportsVision
      );
      const textBody = buildTextWithAttachments(msg);
      if (imageAtts.length > 0) {
        out.push({
          role: 'user',
          content: [
            { type: 'text', text: textBody },
            ...imageAtts.map((img) => ({
              type: 'image_url',
              image_url: { url: `data:${img.mimeType};base64,${img.base64Data}` },
            })),
          ],
        });
      } else {
        out.push({ role: 'user', content: textBody });
      }
    } else if (msg.role === 'assistant') {
      if (msg.toolCalls && msg.toolCalls.length > 0) {
        out.push({
          role: 'assistant',
          content: msg.text?.trim() ? msg.text : null,
          tool_calls: msg.toolCalls.map((tc) => ({
            id: tc.id,
            type: 'function',
            function: {
              name: tc.name,
              arguments: JSON.stringify(tc.args ?? {}),
            },
          })),
        });
      } else if (msg.text?.trim()) {
        out.push({ role: 'assistant', content: msg.text });
      }
    } else if (msg.role === 'tool' && msg.toolResults) {
      for (const tr of msg.toolResults) {
        out.push({
          role: 'tool',
          tool_call_id: tr.id,
          content: JSON.stringify(tr.result ?? {}),
        });
      }
    }
  }
  return out;
}

function safeParseToolCalls(
  rawCalls: { id?: string; function?: { name?: string; arguments?: unknown } }[]
): AgentToolCall[] {
  return rawCalls.map((tc, idx) => {
    let parsedArgs: Record<string, unknown> = {};
    const rawArgs = tc.function?.arguments;
    if (typeof rawArgs === 'string' && rawArgs.trim()) {
      try {
        const parsed = JSON.parse(rawArgs);
        if (parsed && typeof parsed === 'object') {
          parsedArgs = parsed as Record<string, unknown>;
        }
      } catch {
        parsedArgs = {};
      }
    } else if (rawArgs && typeof rawArgs === 'object') {
      parsedArgs = rawArgs as Record<string, unknown>;
    }
    return {
      id: tc.id || `oa_${Date.now()}_${idx}`,
      name: tc.function?.name || 'unknown_tool',
      args: parsedArgs,
    };
  });
}

function shouldFailoverOnCode(code: ProviderErrorCode): boolean {
  return (
    code === 'rate_limited' ||
    code === 'quota_exhausted' ||
    code === 'auth_failed' ||
    code === 'timeout' ||
    code === 'network' ||
    code === 'model_unavailable' ||
    code === 'unknown'
  );
}

/**
 * Single-pass OpenUltron-style combo executor.
 * Each hop gets its OWN fresh abort controller so a hanging key never kills subsequent backup keys.
 */
export async function executeComboTurn(input: ComboExecuteInput): Promise<ComboExecuteResult> {
  const plan = buildComboPlan({
    userId: input.userId,
    preferredModelId: input.preferredModelId,
    nvidiaApiKeyOverride: input.nvidiaApiKeyOverride,
    omniRouteUrlOverride: input.omniRouteUrlOverride,
    omniRouteApiKeyOverride: input.omniRouteApiKeyOverride,
    omniRouteModelOverride: input.omniRouteModelOverride,
  });

  if (!plan.ok || plan.hops.length === 0) {
    throw new ProviderCallError({
      providerId: 'nvidia',
      modelId: input.preferredModelId,
      code: 'auth_failed',
      retryable: false,
      message: plan.error || 'No routing endpoint configured.',
    });
  }

  const openAiMessages = buildMessagesPayload(
    input.systemInstruction,
    input.messages,
    input.supportsVision
  );
  const temperature =
    input.agentConfig.reasoningDepth === 'fast'
      ? 0.2
      : input.agentConfig.reasoningDepth === 'deep'
      ? 0.4
      : 0.3;
  const maxTokens = resolveMaxTokens(input.agentConfig.reasoningDepth);

  let emittedAnyDelta = false;
  let lastError: ProviderCallError | null = null;
  let firstFailure: {
    providerId: AgentProviderId;
    modelId: string;
    code: ProviderErrorCode;
    reason: string;
  } | null = null;

  for (let i = 0; i < plan.hops.length; i += 1) {
    if (input.abortSignal?.aborted) {
      throw normalizeProviderError('nvidia', new DOMException('Aborted', 'AbortError'), '', null, plan.hops[i].modelId);
    }

    const hop = plan.hops[i];
    const providerId: AgentProviderId = hop.kind === 'omniroute' ? 'custom' : 'nvidia';
    const hopStart = Date.now();
    const isReasoning = isReasoningModelId(hop.modelId);

    const routeExplanation: RouteSelectionExplanation = {
      ...plan.explanation,
      selectedProviderId: providerId,
      selectedModelId: hop.modelId,
      fallbackUsed: i > 0,
      ...(firstFailure ? { fallbackFrom: firstFailure } : {}),
      reason:
        i > 0 && firstFailure
          ? `Failover from ${firstFailure.modelId} (${firstFailure.code}) → ${hop.label} · ${hop.modelId}`
          : `${hop.label} · ${hop.modelId}`,
    };
    input.onRoute?.(routeExplanation);
    input.onStatus?.(
      i > 0
        ? `Switching to ${hop.label} (${hop.modelId})...`
        : `Routing via ${hop.label} (${hop.modelId})...`
    );

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: input.streamMode ? 'text/event-stream' : 'application/json',
      Authorization: `Bearer ${hop.apiKey}`,
    };

    const bodyPayload: Record<string, unknown> = {
      model: hop.modelId,
      messages: openAiMessages,
      temperature,
      max_tokens: maxTokens,
      stream: input.streamMode,
    };
    if (input.supportsTools) {
      bodyPayload.tools = getOpenAIToolsSchema();
      bodyPayload.tool_choice = 'auto';
    }

    // Fresh per-attempt abort controller! Prevents one stalled key from aborting backup keys.
    const ttfbMs = isReasoning ? REASONING_TTFB_TIMEOUT_MS : FAST_TTFB_TIMEOUT_MS;
    const idleCtrl = input.streamMode
      ? createIdleAbortController(input.abortSignal, ttfbMs, STREAM_IDLE_TIMEOUT_MS)
      : null;
    const genAbort = !input.streamMode
      ? mergeAbortSignals(input.abortSignal, GENERATE_TIMEOUT_MS)
      : null;
    const activeSignal = idleCtrl ? idleCtrl.signal : genAbort!.signal;

    try {
      let res = await fetch(hop.targetUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(bodyPayload),
        signal: activeSignal,
      });

      if (!res.ok && (res.status === 400 || res.status === 422) && input.supportsTools) {
        const errText = await res.text().catch(() => '');
        if (/tool|function/i.test(errText)) {
          delete bodyPayload.tools;
          delete bodyPayload.tool_choice;
          res = await fetch(hop.targetUrl, {
            method: 'POST',
            headers,
            body: JSON.stringify(bodyPayload),
            signal: activeSignal,
          });
        } else {
          throw normalizeProviderError(
            providerId,
            res.status,
            errText,
            res.headers.get('retry-after'),
            hop.modelId
          );
        }
      }

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw normalizeProviderError(
          providerId,
          res.status,
          errText,
          res.headers.get('retry-after'),
          hop.modelId
        );
      }

      if (hop.kind === 'nvidia') markKeyHealthy(hop.apiKey);

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!input.streamMode || contentType.includes('application/json') || !res.body) {
        idleCtrl?.markActivity();
        const json = (await res.json()) as {
          usage?: { prompt_tokens?: number; completion_tokens?: number };
          choices?: {
            message?: {
              content?: string | null;
              reasoning_content?: string | null;
              reasoning?: string | null;
              tool_calls?: { id?: string; function?: { name?: string; arguments?: unknown } }[];
            };
          }[];
        };
        const msg = json.choices?.[0]?.message;
        const primaryText = typeof msg?.content === 'string' ? msg.content : '';
        const reasoningFallback =
          typeof msg?.reasoning_content === 'string'
            ? msg.reasoning_content
            : typeof msg?.reasoning === 'string'
            ? msg.reasoning
            : '';
        const replyText = primaryText.trim() ? primaryText : reasoningFallback.trim();
        const toolCalls = safeParseToolCalls(msg?.tool_calls ?? []);
        if (!replyText && toolCalls.length === 0) {
          throw new ProviderCallError({
            providerId,
            modelId: hop.modelId,
            code: 'unknown',
            retryable: true,
            message: `${hop.modelId} returned an empty response.`,
          });
        }
        if (input.streamMode && replyText) {
          emittedAnyDelta = true;
          input.onDelta?.(replyText);
        }
        const latencyMs = Date.now() - hopStart;
        recordModelSuccess(hop.modelId, latencyMs);
        return {
          replyText,
          toolCalls,
          inputTokens: json.usage?.prompt_tokens ?? Math.ceil(input.systemInstruction.length / 4),
          outputTokens: json.usage?.completion_tokens ?? Math.ceil(replyText.length / 4),
          estimatedCostUsd: 0,
          latencyMs,
          streamed: false,
          providerUsed: providerId,
          modelUsed: hop.modelId,
          routeKind: hop.kind,
          hopLabel: hop.label,
          fallbackUsed: i > 0,
          routing: routeExplanation,
        };
      }

      // SSE Streaming pass-through
      let replyText = '';
      let reasoningText = '';
      let inputTokens = Math.ceil(input.systemInstruction.length / 4);
      let outputTokens = 0;
      let emittedThinkingStatus = false;
      const toolAccum = new Map<number, { id: string; name: string; argChunks: string[] }>();

      await readSseLines(
        res.body,
        (payload) => {
          idleCtrl?.markActivity();
          if (!payload || payload === '[DONE]') return;
          try {
            const parsed = JSON.parse(payload) as {
              error?: { message?: string };
              usage?: { prompt_tokens?: number; completion_tokens?: number };
              choices?: {
                delta?: {
                  content?: string | null;
                  reasoning_content?: string | null;
                  reasoning?: string | null;
                  tool_calls?: {
                    index?: number;
                    id?: string;
                    function?: { name?: string; arguments?: string };
                  }[];
                };
              }[];
            };

            if (parsed.error?.message) {
              throw new ProviderCallError({
                providerId,
                modelId: hop.modelId,
                code: 'unknown',
                retryable: true,
                message: parsed.error.message,
              });
            }
            if (parsed.usage?.prompt_tokens) inputTokens = parsed.usage.prompt_tokens;
            if (parsed.usage?.completion_tokens) outputTokens = parsed.usage.completion_tokens;

            const delta = parsed.choices?.[0]?.delta;
            const reasoningChunk =
              typeof delta?.reasoning_content === 'string' && delta.reasoning_content.length > 0
                ? delta.reasoning_content
                : typeof delta?.reasoning === 'string' && delta.reasoning.length > 0
                ? delta.reasoning
                : '';
            if (reasoningChunk) {
              reasoningText += reasoningChunk;
              if (!emittedAnyDelta && !emittedThinkingStatus) {
                emittedThinkingStatus = true;
                input.onStatus?.(`${hop.modelId} is thinking...`);
              }
            }
            if (typeof delta?.content === 'string' && delta.content.length > 0) {
              emittedAnyDelta = true;
              replyText += delta.content;
              input.onDelta?.(delta.content);
            }
            if (Array.isArray(delta?.tool_calls)) {
              for (const tc of delta.tool_calls) {
                const idx = typeof tc.index === 'number' ? tc.index : 0;
                const entry = toolAccum.get(idx) ?? {
                  id: tc.id || `oa_${Date.now()}_${idx}`,
                  name: '',
                  argChunks: [],
                };
                if (tc.id) entry.id = tc.id;
                if (tc.function?.name) entry.name += tc.function.name;
                if (typeof tc.function?.arguments === 'string') {
                  entry.argChunks.push(tc.function.arguments);
                }
                toolAccum.set(idx, entry);
              }
            }
          } catch (inner) {
            if (inner instanceof ProviderCallError) throw inner;
          }
        },
        activeSignal
      );

      if (idleCtrl?.didTimeout()) {
        throw (
          idleCtrl.signal.reason ??
          new DOMException(
            `Timed out during ${idleCtrl.getPhase()} after ${Math.round(idleCtrl.getElapsedMs() / 1000)}s`,
            'TimeoutError'
          )
        );
      }

      const finalReplyText = replyText.trim() ? replyText : reasoningText.trim();
      if (!replyText.trim() && finalReplyText) {
        emittedAnyDelta = true;
        input.onDelta?.(finalReplyText);
      }
      if (outputTokens === 0) outputTokens = Math.ceil(finalReplyText.length / 4);

      const toolCalls: AgentToolCall[] = [];
      for (const [, item] of [...toolAccum.entries()].sort((a, b) => a[0] - b[0])) {
        if (!item.name) continue;
        let args: Record<string, unknown> = {};
        const raw = item.argChunks.join('').trim();
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') args = parsed as Record<string, unknown>;
          } catch {
            args = {};
          }
        }
        toolCalls.push({ id: item.id, name: item.name, args });
      }

      if (!finalReplyText && toolCalls.length === 0) {
        throw new ProviderCallError({
          providerId,
          modelId: hop.modelId,
          code: 'unknown',
          retryable: true,
          message: `${hop.modelId} returned an empty response.`,
        });
      }

      const latencyMs = Date.now() - hopStart;
      recordModelSuccess(hop.modelId, latencyMs);
      return {
        replyText: finalReplyText,
        toolCalls,
        inputTokens,
        outputTokens,
        estimatedCostUsd: 0,
        latencyMs,
        streamed: true,
        providerUsed: providerId,
        modelUsed: hop.modelId,
        routeKind: hop.kind,
        hopLabel: hop.label,
        fallbackUsed: i > 0,
        routing: routeExplanation,
      };
    } catch (err) {
      const normalized = normalizeProviderError(providerId, err, '', null, hop.modelId);
      lastError = normalized;

      if (hop.kind === 'nvidia') {
        const code = normalized.details.code;
        if (code === 'rate_limited' || code === 'quota_exhausted' || code === 'auth_failed' || code === 'timeout') {
          markKeyCooldown(hop.apiKey, code, normalized.details.retryAfterMs);
        }
      }
      if (normalized.details.code === 'timeout') {
        recordModelTimeout(hop.modelId);
      }

      if (!firstFailure) {
        firstFailure = {
          providerId,
          modelId: hop.modelId,
          code: normalized.details.code,
          reason: normalized.details.message,
        };
      }

      // Never failover mid-stream once deltas have already reached the client, or if user cancelled.
      if (
        emittedAnyDelta ||
        input.abortSignal?.aborted ||
        normalized.details.code === 'aborted' ||
        !shouldFailoverOnCode(normalized.details.code)
      ) {
        throw normalized;
      }
      // Continue straight to the next healthy key or fallback model with zero sleep delay!
    } finally {
      idleCtrl?.cleanup();
      genAbort?.cleanup();
    }
  }

  throw (
    lastError ??
    new ProviderCallError({
      providerId: 'nvidia',
      modelId: input.preferredModelId,
      code: 'quota_exhausted',
      retryable: false,
      message: 'All configured NVIDIA keys and OmniRoute hops failed.',
    })
  );
}

/**
 * Parallel connection probe across every backup NVIDIA key and optional OmniRoute gateway.
 */
export async function probeComboHealth(input: {
  userId?: string;
  modelId?: string;
  nvidiaApiKeyOverride?: string;
  omniRouteUrlOverride?: string;
  omniRouteApiKeyOverride?: string;
  omniRouteModelOverride?: string;
}): Promise<{
  ok: boolean;
  latencyMs: number;
  message: string;
  errorCode?: string;
  healthyKeys: number;
  totalKeys: number;
  results: KeyProbeResult[];
}> {
  const startedAt = Date.now();
  const tasks: Promise<KeyProbeResult>[] = [];
  const nvidiaKeys = collectNvidiaKeys(input.userId, input.nvidiaApiKeyOverride);
  const targetModel = input.modelId?.trim() || DEFAULT_NVIDIA_FAST_FALLBACK_CHAIN[0];

  const omniResolved = resolveOmniRouteConfig(input.userId, {
    url: input.omniRouteUrlOverride,
    apiKey: input.omniRouteApiKeyOverride,
    model: input.omniRouteModelOverride,
  });

  if (!omniResolved.ok) {
    tasks.push(
      Promise.resolve({
        kind: 'omniroute',
        label: 'OmniRoute Gateway',
        ok: false,
        latencyMs: 0,
        message: omniResolved.error,
        errorCode: 'invalid_request',
      })
    );
  } else if (omniResolved.config) {
    const cfg = omniResolved.config;
    tasks.push(
      (async (): Promise<KeyProbeResult> => {
        const t0 = Date.now();
        const { signal, cleanup } = mergeAbortSignals(undefined, HEALTH_PROBE_TIMEOUT_MS);
        try {
          const res = await fetch(cfg.url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${cfg.apiKey || 'omniroute-local'}`,
            },
            body: JSON.stringify({
              model: cfg.model,
              messages: [{ role: 'user', content: 'Reply OK.' }],
              max_tokens: 16,
            }),
            signal,
          });
          const latencyMs = Date.now() - t0;
          if (!res.ok) {
            const txt = await res.text().catch(() => '');
            const norm = normalizeProviderError('custom', res.status, txt, res.headers.get('retry-after'), cfg.model);
            return {
              kind: 'omniroute',
              label: `OmniRoute (${cfg.model})`,
              ok: false,
              latencyMs,
              message: norm.details.message,
              errorCode: norm.details.code,
            };
          }
          return {
            kind: 'omniroute',
            label: `OmniRoute (${cfg.model})`,
            ok: true,
            latencyMs,
            message: `Connected in ${latencyMs}ms.`,
          };
        } catch (err) {
          const norm = normalizeProviderError('custom', err, '', null, cfg.model);
          return {
            kind: 'omniroute',
            label: `OmniRoute (${cfg.model})`,
            ok: false,
            latencyMs: Date.now() - t0,
            message: norm.details.message,
            errorCode: norm.details.code,
          };
        } finally {
          cleanup();
        }
      })()
    );
  }

  const isReasoning = isReasoningModelId(targetModel);
  nvidiaKeys.forEach((apiKey, idx) => {
    const slot = idx + 1;
    tasks.push(
      (async (): Promise<KeyProbeResult> => {
        const t0 = Date.now();
        const { signal, cleanup } = mergeAbortSignals(undefined, HEALTH_PROBE_TIMEOUT_MS);
        try {
          const body: Record<string, unknown> = {
            model: targetModel,
            messages: [{ role: 'user', content: 'Reply strictly with OK.' }],
            max_tokens: isReasoning ? 64 : 16,
          };
          if (!isReasoning) body.temperature = 0;

          const res = await fetch(NVIDIA_CHAT_COMPLETIONS_URL, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify(body),
            signal,
          });
          const latencyMs = Date.now() - t0;
          if (!res.ok) {
            const txt = await res.text().catch(() => '');
            const norm = normalizeProviderError('nvidia', res.status, txt, res.headers.get('retry-after'), targetModel);
            const code = norm.details.code;
            if (code === 'rate_limited' || code === 'quota_exhausted' || code === 'auth_failed') {
              markKeyCooldown(apiKey, code, norm.details.retryAfterMs);
            }
            return {
              kind: 'nvidia',
              label: `NVIDIA Key ${slot}/${nvidiaKeys.length}`,
              ok: false,
              latencyMs,
              message: norm.details.message,
              errorCode: code,
            };
          }
          markKeyHealthy(apiKey);
          return {
            kind: 'nvidia',
            label: `NVIDIA Key ${slot}/${nvidiaKeys.length}`,
            ok: true,
            latencyMs,
            message: `OK (${latencyMs}ms)`,
          };
        } catch (err) {
          const norm = normalizeProviderError('nvidia', err, '', null, targetModel);
          if (norm.details.code === 'timeout') markKeyCooldown(apiKey, 'timeout');
          return {
            kind: 'nvidia',
            label: `NVIDIA Key ${slot}/${nvidiaKeys.length}`,
            ok: false,
            latencyMs: Date.now() - t0,
            message: norm.details.message,
            errorCode: norm.details.code,
          };
        } finally {
          cleanup();
        }
      })()
    );
  });

  if (tasks.length === 0) {
    return {
      ok: false,
      latencyMs: 0,
      message: 'No NVIDIA API keys or OmniRoute gateway configured.',
      errorCode: 'auth_failed',
      healthyKeys: 0,
      totalKeys: 0,
      results: [],
    };
  }

  const settled = await Promise.all(tasks);
  const nvidiaResults = settled.filter((r) => r.kind === 'nvidia');
  const healthyKeys = nvidiaResults.filter((r) => r.ok).length;
  const anyOk = settled.some((r) => r.ok);
  const totalLatencyMs = Date.now() - startedAt;
  const firstFail = settled.find((r) => !r.ok);

  if (!anyOk) {
    return {
      ok: false,
      latencyMs: totalLatencyMs,
      message: firstFail?.message || 'All configured routing targets failed health probe.',
      errorCode: firstFail?.errorCode || 'auth_failed',
      healthyKeys,
      totalKeys: nvidiaKeys.length,
      results: settled,
    };
  }

  const omniOk = settled.find((r) => r.kind === 'omniroute')?.ok;
  const summaryParts: string[] = [];
  if (omniOk) summaryParts.push('OmniRoute ready');
  if (nvidiaKeys.length > 0) {
    summaryParts.push(`${healthyKeys}/${nvidiaKeys.length} NVIDIA keys healthy`);
  }
  return {
    ok: true,
    latencyMs: totalLatencyMs,
    message: `${summaryParts.join(' · ')} (${totalLatencyMs}ms parallel check).`,
    healthyKeys,
    totalKeys: nvidiaKeys.length,
    results: settled,
  };
}

export function getComboStatus(userId?: string, now = Date.now()): {
  omniRouteConfigured: boolean;
  totalKeys: number;
  healthyKeys: number;
  coolingKeys: number;
  fallbackChain: readonly string[];
} {
  const pool = collectNvidiaKeys(userId);
  const healthyKeys = pool.filter((k) => !isKeyCoolingDown(k, now)).length;
  const omni = resolveOmniRouteConfig(userId);
  return {
    omniRouteConfigured: Boolean(omni.ok && omni.config),
    totalKeys: pool.length,
    healthyKeys,
    coolingKeys: pool.length - healthyKeys,
    fallbackChain: DEFAULT_NVIDIA_FAST_FALLBACK_CHAIN,
  };
}

export function resetComboRouterForTests(): void {
  keyHealthMap.clear();
  modelHealthMap.clear();
  keyRoundRobinCursor = 0;
}
