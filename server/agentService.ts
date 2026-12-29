import {
  AGENT_PROVIDERS,
  AGENT_VOICE_OPTIONS,
  DEFAULT_AGENT_SETTINGS,
  getProviderDefinition,
} from '../src/lib/agentProviders.ts';
import type {
  AgentProviderId,
  AgentProviderStatus,
  AgentReasoningDepth,
  AgentSettings,
  AgentVoiceName,
} from '../src/lib/agentProviders.ts';
import type {
  CompareModelResult,
  RouteSelectionExplanation,
  RoutingMode,
  TaskProfile,
} from '../src/lib/ai/aiTypes.ts';
import type { AgentId } from '../src/types/heimdalV2.ts';
import { buildAgentSystemInstruction } from './agentTools.ts';
import type { AgentToolCall } from './agentTools.ts';
import { selectOrchestratedAgent, SPECIALIZED_AGENTS } from './orchestrator.ts';
import { shouldAttemptRetrySameModel, shouldFallbackToAnotherCandidate } from './ai/fallbackPolicy.ts';
import { selectRoutePlan } from './ai/modelRouter.ts';
import { normalizeProviderError, ProviderCallError } from './ai/providerErrors.ts';
import { sharedProviderRegistry } from './ai/providerRegistry.ts';
import { sharedQuotaManager } from './ai/quotaManager.ts';
import type { AdapterGenerationResult, ProviderAdapter } from './ai/providers/adapterTypes.ts';
import { messageHasImageAttachment } from './ai/providers/adapterTypes.ts';
import { anthropicProviderAdapter } from './ai/providers/anthropicProvider.ts';
import { cloudflareProviderAdapter } from './ai/providers/cloudflareProvider.ts';
import {
  createGeminiAudioClient,
  createGeminiClient,
  createGeminiLiveClient,
  GEMINI_LIVE_MODEL,
  GEMINI_TRANSCRIBE_MODEL,
  GEMINI_TTS_MODEL,
  geminiProviderAdapter,
} from './ai/providers/geminiProvider.ts';
import { ollamaProviderAdapter } from './ai/providers/ollamaProvider.ts';
import { openAiCompatibleProviderAdapter } from './ai/providers/openAiCompatibleProvider.ts';

export {
  createGeminiAudioClient,
  createGeminiClient,
  createGeminiLiveClient,
  GEMINI_LIVE_MODEL,
  GEMINI_TRANSCRIBE_MODEL,
  GEMINI_TTS_MODEL,
};

const VALID_PROVIDER_IDS = new Set<AgentProviderId>(AGENT_PROVIDERS.map((p) => p.id));
const VALID_VOICE_NAMES = new Set<AgentVoiceName>(AGENT_VOICE_OPTIONS.map((v) => v.id));
const VALID_DEPTHS = new Set<AgentReasoningDepth>(['fast', 'balanced', 'deep']);
const VALID_ROUTING_MODES = new Set<RoutingMode>(['manual', 'auto_free', 'auto_best']);
const VALID_TASK_PROFILES = new Set<TaskProfile>([
  'general',
  'reasoning',
  'coding',
  'vision',
  'long_context',
  'fast',
]);
const MODEL_ID_PATTERN = /^[a-zA-Z0-9._:/@-]{1,160}$/;

export interface AgentAttachmentInput {
  name: string;
  mimeType: string;
  textContent?: string;
  base64Data?: string;
}

export interface AgentChatMessageInput {
  id: string;
  role: 'user' | 'assistant' | 'tool';
  text: string;
  attachments?: AgentAttachmentInput[];
  geminiModelContent?: unknown;
  toolCalls?: AgentToolCall[];
  toolResults?: { id: string; name: string; result: unknown }[];
}

export interface AgentChatRequest {
  provider: AgentProviderId;
  model: string;
  routingMode: RoutingMode;
  taskProfile: TaskProfile;
  allowPaidFallback?: boolean;
  userId?: string;
  agentId?: AgentId;
  agentConfig: AgentSettings;
  workspaceContext: unknown;
  messages: AgentChatMessageInput[];
}

export interface AgentChatResponse {
  replyText: string;
  toolCalls: AgentToolCall[];
  geminiModelContent?: unknown;
  providerUsed: AgentProviderId;
  modelUsed: string;
  agentUsed: AgentId;
  handoffReason?: string;
  routing?: RouteSelectionExplanation;
  toolsDisabledReason?: string;
  streamed?: boolean;
  usage: {
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
    latencyMs: number;
  };
}

function getAdapterForProvider(providerId: AgentProviderId): ProviderAdapter {
  const def = getProviderDefinition(providerId);
  if (def.protocol === 'gemini') return geminiProviderAdapter;
  if (def.protocol === 'anthropic') return anthropicProviderAdapter;
  if (def.protocol === 'cloudflare') return cloudflareProviderAdapter;
  if (def.protocol === 'ollama') return ollamaProviderAdapter;
  return openAiCompatibleProviderAdapter;
}

export function getProvidersWithStatus(userId?: string): AgentProviderStatus[] {
  const entries = sharedProviderRegistry.getCatalogEntries(userId);
  return AGENT_PROVIDERS.map((provider) => {
    const entry = entries.find((e) => e.id === provider.id);
    return {
      ...provider,
      configured: entry?.configured ?? false,
      enabled: entry?.enabled ?? true,
      credentialStatus: entry?.credentialStatus ?? 'not_configured',
      lastTestedAt: entry?.lastTestedAt,
      lastLatencyMs: entry?.lastLatencyMs,
      lastError: entry?.lastError,
    };
  });
}

export function validateChatRequest(
  rawBody: unknown
): { ok: true; data: AgentChatRequest } | { ok: false; error: string } {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { ok: false, error: 'Invalid request body: JSON object is required.' };
  }
  const body = rawBody as Record<string, unknown>;
  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return { ok: false, error: 'Invalid request body: non-empty messages array is required.' };
  }

  const rawProvider = typeof body.provider === 'string' ? body.provider.trim().toLowerCase() : '';
  if (rawProvider === 'openai') {
    return {
      ok: false,
      error:
        'OpenAI API provider is disabled in HEIMDAL. Use Gemini, OpenRouter, Groq, Cloudflare Workers AI, Cerebras, or open ChatGPT via External Account Access.',
    };
  }
  if (rawProvider && !VALID_PROVIDER_IDS.has(rawProvider as AgentProviderId)) {
    return { ok: false, error: `Unsupported AI provider "${rawProvider}".` };
  }
  const providerId: AgentProviderId = VALID_PROVIDER_IDS.has(rawProvider as AgentProviderId)
    ? (rawProvider as AgentProviderId)
    : DEFAULT_AGENT_SETTINGS.provider;

  const providerDef = getProviderDefinition(providerId);
  const rawModel = typeof body.model === 'string' ? body.model.trim() : '';
  if (rawModel && !MODEL_ID_PATTERN.test(rawModel)) {
    return { ok: false, error: 'Invalid model identifier format.' };
  }
  const model = rawModel || providerDef.models[0].id;

  const rawCfg =
    body.agentConfig && typeof body.agentConfig === 'object'
      ? (body.agentConfig as Record<string, unknown>)
      : {};
  const voiceCandidate =
    typeof rawCfg.voiceName === 'string' ? (rawCfg.voiceName as AgentVoiceName) : 'Zephyr';
  const depthCandidate =
    typeof rawCfg.reasoningDepth === 'string'
      ? (rawCfg.reasoningDepth as AgentReasoningDepth)
      : 'balanced';

  const rawRouting =
    typeof body.routingMode === 'string'
      ? body.routingMode
      : typeof rawCfg.routingMode === 'string'
      ? rawCfg.routingMode
      : rawProvider
      ? 'manual'
      : 'auto_free';
  const routingMode: RoutingMode = VALID_ROUTING_MODES.has(rawRouting as RoutingMode)
    ? (rawRouting as RoutingMode)
    : 'auto_free';

  const rawProfile =
    typeof body.taskProfile === 'string'
      ? body.taskProfile
      : typeof rawCfg.taskProfile === 'string'
      ? rawCfg.taskProfile
      : 'general';
  const taskProfile: TaskProfile = VALID_TASK_PROFILES.has(rawProfile as TaskProfile)
    ? (rawProfile as TaskProfile)
    : 'general';

  const allowPaidFallback = Boolean(body.allowPaidFallback ?? rawCfg.allowPaidFallback ?? false);

  const agentConfig: AgentSettings = {
    provider: providerId,
    model,
    routingMode,
    taskProfile,
    allowPaidFallback,
    agentName:
      typeof rawCfg.agentName === 'string' && rawCfg.agentName.trim()
        ? rawCfg.agentName.trim().slice(0, 80)
        : DEFAULT_AGENT_SETTINGS.agentName,
    customContext: typeof rawCfg.customContext === 'string' ? rawCfg.customContext.slice(0, 4000) : '',
    standingInstructions:
      typeof rawCfg.standingInstructions === 'string' && rawCfg.standingInstructions.trim()
        ? rawCfg.standingInstructions.slice(0, 4000)
        : DEFAULT_AGENT_SETTINGS.standingInstructions,
    voiceName: VALID_VOICE_NAMES.has(voiceCandidate) ? voiceCandidate : 'Zephyr',
    reasoningDepth: VALID_DEPTHS.has(depthCandidate) ? depthCandidate : 'balanced',
  };

  const messages: AgentChatMessageInput[] = [];
  for (let i = 0; i < Math.min(body.messages.length, 40); i += 1) {
    const rawMsg = body.messages[i];
    if (!rawMsg || typeof rawMsg !== 'object') continue;
    const rec = rawMsg as Record<string, unknown>;
    const role = rec.role;
    if (role !== 'user' && role !== 'assistant' && role !== 'tool') continue;

    const attachments: AgentAttachmentInput[] = [];
    if (Array.isArray(rec.attachments)) {
      for (const att of rec.attachments.slice(0, 8)) {
        if (!att || typeof att !== 'object') continue;
        const attRec = att as Record<string, unknown>;
        const name = typeof attRec.name === 'string' ? attRec.name.slice(0, 200) : 'attachment';
        const mimeType =
          typeof attRec.mimeType === 'string'
            ? attRec.mimeType.slice(0, 120)
            : 'application/octet-stream';
        const item: AgentAttachmentInput = { name, mimeType };
        if (typeof attRec.textContent === 'string') {
          item.textContent = attRec.textContent.slice(0, 64_000);
        }
        if (typeof attRec.base64Data === 'string' && attRec.base64Data.length <= 20 * 1024 * 1024) {
          item.base64Data = attRec.base64Data;
        }
        attachments.push(item);
      }
    }

    const toolCalls = Array.isArray(rec.toolCalls)
      ? (rec.toolCalls.slice(0, 20) as AgentToolCall[])
      : undefined;
    const toolResults = Array.isArray(rec.toolResults)
      ? (rec.toolResults.slice(0, 20) as { id: string; name: string; result: unknown }[])
      : undefined;

    messages.push({
      id: typeof rec.id === 'string' ? rec.id.slice(0, 128) : `msg_${i}`,
      role,
      text: typeof rec.text === 'string' ? rec.text.slice(0, 100_000) : '',
      ...(attachments.length > 0 ? { attachments } : {}),
      ...(rec.geminiModelContent && typeof rec.geminiModelContent === 'object'
        ? { geminiModelContent: rec.geminiModelContent }
        : {}),
      ...(toolCalls && toolCalls.length > 0 ? { toolCalls } : {}),
      ...(toolResults && toolResults.length > 0 ? { toolResults } : {}),
    });
  }

  if (messages.length === 0) {
    return { ok: false, error: 'Invalid request body: no valid chat messages provided.' };
  }

  const validAgentIds = new Set<AgentId>([
    'executive',
    'business-intelligence',
    'research',
    'academic',
    'finance',
    'wellness',
    'crm-client',
  ]);
  const rawAgent = typeof body.agentId === 'string' ? (body.agentId as AgentId) : 'executive';
  const agentId: AgentId = validAgentIds.has(rawAgent) ? rawAgent : 'executive';

  return {
    ok: true,
    data: {
      provider: providerId,
      model,
      routingMode,
      taskProfile,
      allowPaidFallback,
      agentId,
      agentConfig,
      workspaceContext: body.workspaceContext,
      messages,
    },
  };
}

export interface StreamEventCallbacks {
  onStep?: (step: { agentId: AgentId; action: string; status: 'running' | 'completed' }) => void;
  onRoute?: (routing: RouteSelectionExplanation) => void;
  onDelta?: (text: string) => void;
  onStatus?: (status: string) => void;
  abortSignal?: AbortSignal;
}

export function getSuggestedFastModel(
  providerId: AgentProviderId,
  failedModelId: string
): string | undefined {
  if (providerId === 'nvidia') {
    const candidates = [
      'nvidia/nemotron-3.5-lightning-30b-a3b',
      'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
      'google/gemma-3-12b-it',
    ];
    return candidates.find((id) => id !== failedModelId);
  }
  return undefined;
}

async function executeWithRouting(
  req: AgentChatRequest,
  streamMode: boolean,
  callbacks: StreamEventCallbacks = {}
): Promise<AgentChatResponse> {
  const lastUserMsg = [...req.messages].reverse().find((m) => m.role === 'user')?.text ?? '';
  const requestedAgent: AgentId = req.agentId ?? 'executive';
  const { routedAgentId, handoffReason } = selectOrchestratedAgent(requestedAgent, lastUserMsg);
  const spec = SPECIALIZED_AGENTS[routedAgentId];
  const specializationNote = `${spec.name}: ${spec.instructions}`;
  const userId = req.userId || 'server-user';

  if (handoffReason) {
    callbacks.onStep?.({
      agentId: routedAgentId,
      action: handoffReason,
      status: 'completed',
    });
  }

  const requiresVision = messageHasImageAttachment(req.messages);
  const catalog = sharedProviderRegistry.getCatalogEntries(userId);
  const plan = selectRoutePlan({
    mode: req.routingMode,
    taskProfile: req.taskProfile,
    preferredProviderId: req.provider,
    preferredModelId: req.model,
    allowPaidFallback: req.allowPaidFallback,
    costCeilingUsd: req.allowPaidFallback ? 10 : 0,
    requiresVision,
    requiresStreaming: false,
    catalog,
    quotaManager: sharedQuotaManager,
    userId,
  });

  if (!plan.ok) {
    throw new ProviderCallError({
      providerId: req.provider,
      modelId: req.model,
      code:
        plan.code === 'unsupported_capability'
          ? 'unsupported_capability'
          : plan.code === 'no_free_model_available'
          ? 'quota_exhausted'
          : 'model_unavailable',
      retryable: false,
      message: plan.message,
    });
  }

  let hasEmittedDelta = false;
  let lastError: ProviderCallError | null = null;
  let firstFailure: {
    providerId: AgentProviderId;
    modelId: string;
    code: ProviderCallError['details']['code'];
    reason: string;
  } | null = null;

  for (let i = 0; i < plan.candidates.length; i += 1) {
    const candidate = plan.candidates[i];
    const adapter = getAdapterForProvider(candidate.providerId);
    const supportsTools = candidate.model.supportsTools;
    const toolsDisabledReason = !supportsTools
      ? `${candidate.model.displayName} does not support structured tool calling; running in safe text-only mode.`
      : undefined;

    const systemInstruction = buildAgentSystemInstruction(
      req.agentConfig,
      req.workspaceContext,
      false,
      toolsDisabledReason ? `${specializationNote} ${toolsDisabledReason}` : specializationNote,
      { supportsTools, userQuery: lastUserMsg }
    );

    const routeExplanation: RouteSelectionExplanation = {
      ...plan.explanation,
      selectedProviderId: candidate.providerId,
      selectedModelId: candidate.model.modelId,
      fallbackUsed: i > 0,
      ...(firstFailure
        ? {
            fallbackFrom: {
              providerId: firstFailure.providerId,
              modelId: firstFailure.modelId,
              errorCode: firstFailure.code,
              reason: firstFailure.reason,
            },
          }
        : {}),
      reason:
        i > 0 && firstFailure
          ? `Switched from ${firstFailure.providerId} (${firstFailure.code}) to ${candidate.providerId} · ${candidate.model.displayName}.`
          : plan.explanation.reason,
    };

    callbacks.onRoute?.(routeExplanation);

    let attempt = 0;
    while (attempt < 2) {
      if (callbacks.abortSignal?.aborted) {
        throw normalizeProviderError(
          candidate.providerId,
          new DOMException('Aborted', 'AbortError'),
          '',
          null,
          candidate.model.modelId
        );
      }
      const invokeStart = Date.now();
      try {
        const invokeCtx = {
          providerId: candidate.providerId,
          modelId: candidate.model.modelId,
          systemInstruction,
          messages: req.messages,
          agentConfig: req.agentConfig,
          supportsTools,
          supportsVision: candidate.model.supportsVision,
          abortSignal: callbacks.abortSignal,
          userId,
          onStatus: callbacks.onStatus,
        };

        let result: AdapterGenerationResult;
        if (streamMode && candidate.model.supportsStreaming) {
          result = await adapter.stream(invokeCtx, (delta) => {
            if (delta) {
              hasEmittedDelta = true;
              callbacks.onDelta?.(delta);
            }
          });
        } else {
          result = await adapter.generate(invokeCtx);
          if (streamMode && result.replyText) {
            hasEmittedDelta = true;
            callbacks.onDelta?.(result.replyText);
          }
        }

        sharedQuotaManager.recordSuccess({
          userId,
          providerId: candidate.providerId,
          modelId: candidate.model.modelId,
          agentId: routedAgentId,
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          estimatedCostUsd: result.estimatedCostUsd,
          latencyMs: result.latencyMs,
          routingMode: req.routingMode,
          fallbackUsed: i > 0,
        });

        return {
          replyText: result.replyText,
          toolCalls: result.toolCalls,
          geminiModelContent: result.geminiModelContent,
          providerUsed: candidate.providerId,
          modelUsed: candidate.model.modelId,
          agentUsed: routedAgentId,
          handoffReason,
          routing: routeExplanation,
          toolsDisabledReason,
          streamed: result.streamed,
          usage: {
            inputTokens: result.inputTokens,
            outputTokens: result.outputTokens,
            estimatedCostUsd: result.estimatedCostUsd,
            latencyMs: result.latencyMs,
          },
        };
      } catch (err) {
        const normalized = normalizeProviderError(
          candidate.providerId,
          err,
          '',
          null,
          candidate.model.modelId
        );
        lastError = normalized;

        if (normalized.details.code === 'model_unavailable') {
          sharedProviderRegistry.markModelUnavailable(
            candidate.providerId,
            candidate.model.modelId
          );
        }

        sharedQuotaManager.recordFailure({
          userId,
          providerId: candidate.providerId,
          modelId: candidate.model.modelId,
          agentId: routedAgentId,
          latencyMs: Date.now() - invokeStart,
          error: normalized.details,
          routingMode: req.routingMode,
          fallbackUsed: i > 0,
        });

        if (!hasEmittedDelta && shouldAttemptRetrySameModel(normalized.details, attempt)) {
          attempt += 1;
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }

        if (!firstFailure) {
          firstFailure = {
            providerId: candidate.providerId,
            modelId: candidate.model.modelId,
            code: normalized.details.code,
            reason: normalized.details.message,
          };
        }

        if (shouldFallbackToAnotherCandidate(req.routingMode, normalized.details, hasEmittedDelta)) {
          break;
        }
        throw normalized;
      }
    }
  }

  throw (
    lastError ??
    new ProviderCallError({
      providerId: req.provider,
      modelId: req.model,
      code: 'quota_exhausted',
      retryable: false,
      message: 'All eligible AI providers failed or are currently exhausted.',
    })
  );
}

export async function runAgentTurn(req: AgentChatRequest): Promise<AgentChatResponse> {
  return executeWithRouting(req, false);
}

export async function runAgentTurnStream(
  req: AgentChatRequest,
  callbacks: StreamEventCallbacks
): Promise<AgentChatResponse> {
  return executeWithRouting(req, true, callbacks);
}

export async function runCompareTurns(params: {
  userId: string;
  targets: { providerId: AgentProviderId; modelId: string }[];
  agentId: AgentId;
  agentConfig: AgentSettings;
  workspaceContext: unknown;
  messages: AgentChatMessageInput[];
  abortSignal?: AbortSignal;
}): Promise<CompareModelResult[]> {
  const requiresVision = messageHasImageAttachment(params.messages);
  const catalog = sharedProviderRegistry.getCatalogEntries(params.userId);
  const systemInstruction = buildAgentSystemInstruction(
    params.agentConfig,
    params.workspaceContext,
    false,
    `${SPECIALIZED_AGENTS[params.agentId].name}: ${SPECIALIZED_AGENTS[params.agentId].instructions} (Comparison mode: respond cleanly in text without executing workspace mutations.)`
  );

  const settled = await Promise.allSettled(
    params.targets.map(async (target): Promise<CompareModelResult> => {
      const providerEntry = catalog.find((p) => p.id === target.providerId);
      const modelDesc = sharedProviderRegistry.findModelDescriptor(
        target.providerId,
        target.modelId
      );
      const displayName = modelDesc?.displayName ?? target.modelId;
      const freeTierStatus = modelDesc?.freeTierStatus ?? providerEntry?.freeTierSummary ?? 'unknown';
      const isLocal = providerEntry?.isLocal ?? false;

      if (!providerEntry?.configured) {
        return {
          providerId: target.providerId,
          modelId: target.modelId,
          displayName,
          ok: false,
          error: `${providerEntry?.name ?? target.providerId} is not configured on the server.`,
          errorCode: 'auth_failed',
          freeTierStatus,
          isLocal,
        };
      }
      if (!providerEntry.enabled) {
        return {
          providerId: target.providerId,
          modelId: target.modelId,
          displayName,
          ok: false,
          error: `${providerEntry.name} is currently disabled.`,
          errorCode: 'invalid_request',
          freeTierStatus,
          isLocal,
        };
      }
      if (requiresVision && modelDesc && !modelDesc.supportsVision) {
        return {
          providerId: target.providerId,
          modelId: target.modelId,
          displayName,
          ok: false,
          error: 'Model does not support image attachments.',
          errorCode: 'unsupported_capability',
          freeTierStatus,
          isLocal,
        };
      }

      const adapter = getAdapterForProvider(target.providerId);
      const startedAt = Date.now();
      try {
        const res = await adapter.generate({
          providerId: target.providerId,
          modelId: target.modelId,
          systemInstruction,
          messages: params.messages,
          agentConfig: params.agentConfig,
          supportsTools: false,
          supportsVision: modelDesc?.supportsVision ?? false,
          abortSignal: params.abortSignal,
          userId: params.userId,
        });
        sharedQuotaManager.recordSuccess({
          userId: params.userId,
          providerId: target.providerId,
          modelId: target.modelId,
          agentId: params.agentId,
          inputTokens: res.inputTokens,
          outputTokens: res.outputTokens,
          estimatedCostUsd: res.estimatedCostUsd,
          latencyMs: res.latencyMs,
          routingMode: 'compare',
          fallbackUsed: false,
        });
        return {
          providerId: target.providerId,
          modelId: target.modelId,
          displayName,
          ok: true,
          replyText: res.replyText,
          freeTierStatus,
          isLocal,
          usage: {
            inputTokens: res.inputTokens,
            outputTokens: res.outputTokens,
            estimatedCostUsd: res.estimatedCostUsd,
            latencyMs: res.latencyMs,
          },
        };
      } catch (err) {
        const normalized = normalizeProviderError(
          target.providerId,
          err,
          '',
          null,
          target.modelId
        );
        sharedQuotaManager.recordFailure({
          userId: params.userId,
          providerId: target.providerId,
          modelId: target.modelId,
          agentId: params.agentId,
          latencyMs: Date.now() - startedAt,
          error: normalized.details,
          routingMode: 'compare',
          fallbackUsed: false,
        });
        return {
          providerId: target.providerId,
          modelId: target.modelId,
          displayName,
          ok: false,
          error: normalized.details.message,
          errorCode: normalized.details.code,
          freeTierStatus,
          isLocal,
        };
      }
    })
  );

  return settled.map((item, idx) =>
    item.status === 'fulfilled'
      ? item.value
      : {
          providerId: params.targets[idx].providerId,
          modelId: params.targets[idx].modelId,
          displayName: params.targets[idx].modelId,
          ok: false,
          error: item.reason instanceof Error ? item.reason.message : 'Comparison failed.',
          errorCode: 'unknown' as const,
          freeTierStatus: 'unknown' as const,
          isLocal: false,
        }
  );
}

export async function testProviderConnection(
  providerId: AgentProviderId,
  model?: string,
  userId?: string
): Promise<{ ok: boolean; latencyMs: number; message: string; errorCode?: string }> {
  const configured = sharedProviderRegistry.isProviderConfigured(providerId, userId);
  const def = getProviderDefinition(providerId);
  if (!configured) {
    const result = {
      ok: false,
      latencyMs: 0,
      message: `${def.envVar}${def.secondaryEnvVar ? ` / ${def.secondaryEnvVar}` : ''} is not configured on the server.`,
      errorCode: 'auth_failed',
    };
    sharedQuotaManager.recordHealthTest(providerId, {
      ok: false,
      latencyMs: 0,
      message: result.message,
      error: {
        providerId,
        code: 'auth_failed',
        retryable: false,
        message: result.message,
      },
    });
    return result;
  }

  const targetModel = model || sharedProviderRegistry.getModelsForProvider(providerId)[0]?.modelId || def.models[0].id;
  const adapter = getAdapterForProvider(providerId);
  const outcome = await adapter.healthCheck({
    providerId,
    modelId: targetModel,
    userId,
  });
  sharedQuotaManager.recordHealthTest(providerId, outcome);
  return {
    ok: outcome.ok,
    latencyMs: outcome.latencyMs,
    message: outcome.message,
    errorCode: outcome.error?.code,
  };
}

export async function testByokProviderConnection(params: {
  providerId: AgentProviderId;
  model?: string;
  apiKey?: string;
  secondaryKey?: string;
  baseUrl?: string;
}): Promise<{ ok: boolean; latencyMs: number; message: string; errorCode?: string }> {
  const def = getProviderDefinition(params.providerId);
  if (params.providerId === 'ollama' || params.providerId === 'custom') {
    if (!params.baseUrl?.trim()) {
      return {
        ok: false,
        latencyMs: 0,
        message: 'Endpoint URL is required.',
        errorCode: 'auth_failed',
      };
    }
  } else if (!params.apiKey?.trim()) {
    return {
      ok: false,
      latencyMs: 0,
      message: `${def.envVar} is required.`,
      errorCode: 'auth_failed',
    };
  }
  if (params.providerId === 'cloudflare' && !params.secondaryKey?.trim()) {
    return {
      ok: false,
      latencyMs: 0,
      message: 'Cloudflare Account ID is required.',
      errorCode: 'auth_failed',
    };
  }

  const targetModel =
    params.model ||
    sharedProviderRegistry.getModelsForProvider(params.providerId)[0]?.modelId ||
    def.models[0].id;
  const adapter = getAdapterForProvider(params.providerId);
  const outcome = await adapter.healthCheck({
    providerId: params.providerId,
    modelId: targetModel,
    apiKeyOverride: params.apiKey?.trim(),
    secondaryKeyOverride: params.secondaryKey?.trim(),
    baseUrlOverride: params.baseUrl?.trim(),
  });
  return {
    ok: outcome.ok,
    latencyMs: outcome.latencyMs,
    message: outcome.message,
    errorCode: outcome.error?.code,
  };
}

export async function runByokTurnStream(
  req: AgentChatRequest,
  byok: { apiKey?: string; secondaryKey?: string; baseUrl?: string },
  callbacks: StreamEventCallbacks = {}
): Promise<AgentChatResponse> {
  if (req.provider === 'ollama' || req.provider === 'custom') {
    if (!byok.baseUrl?.trim()) {
      throw new ProviderCallError({
        providerId: req.provider,
        modelId: req.model,
        code: 'auth_failed',
        retryable: false,
        message: 'Plug in an endpoint URL before starting chat.',
      });
    }
  } else if (!byok.apiKey?.trim()) {
    throw new ProviderCallError({
      providerId: req.provider,
      modelId: req.model,
      code: 'auth_failed',
      retryable: false,
      message: 'Plug in a provider API key before starting chat.',
    });
  }

  const adapter = getAdapterForProvider(req.provider);
  const modelDesc = sharedProviderRegistry.findModelDescriptor(req.provider, req.model);
  const trimmedMessages = req.messages.slice(-16);
  const lastUserMsg = [...trimmedMessages].reverse().find((m) => m.role === 'user')?.text ?? '';
  const systemInstruction = buildAgentSystemInstruction(
    req.agentConfig,
    req.workspaceContext,
    false,
    'Respond directly using the user-provided context and AI Agent Memories.',
    { supportsTools: false, userQuery: lastUserMsg }
  );

  const invokeCtx = {
    providerId: req.provider,
    modelId: req.model,
    systemInstruction,
    messages: trimmedMessages,
    agentConfig: req.agentConfig,
    supportsTools: false,
    supportsVision: modelDesc?.supportsVision ?? false,
    abortSignal: callbacks.abortSignal,
    apiKeyOverride: byok.apiKey?.trim(),
    secondaryKeyOverride: byok.secondaryKey?.trim(),
    baseUrlOverride: byok.baseUrl?.trim(),
    onStatus: callbacks.onStatus,
  };

  let result: AdapterGenerationResult;
  try {
    if (modelDesc?.supportsStreaming !== false) {
      result = await adapter.stream(invokeCtx, (delta) => {
        if (delta) callbacks.onDelta?.(delta);
      });
    } else {
      result = await adapter.generate(invokeCtx);
      if (result.replyText) callbacks.onDelta?.(result.replyText);
    }
    sharedQuotaManager.recordModelSuccess(req.provider, req.model, result.latencyMs);
  } catch (err) {
    const normalized = normalizeProviderError(req.provider, err, '', null, req.model);
    if (normalized.details.code === 'timeout') {
      sharedQuotaManager.recordModelTimeout(req.provider, req.model);
    }
    throw normalized;
  }

  return {
    replyText: result.replyText,
    toolCalls: [],
    providerUsed: req.provider,
    modelUsed: req.model,
    agentUsed: req.agentId ?? 'executive',
    streamed: result.streamed,
    usage: {
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      estimatedCostUsd: result.estimatedCostUsd,
      latencyMs: result.latencyMs,
    },
  };
}

export async function transcribeAudioWithGemini(
  base64Data: string,
  mimeType: string
): Promise<{ text: string }> {
  const audioAi = createGeminiAudioClient();
  if (!audioAi) {
    throw new ProviderCallError({
      providerId: 'gemini',
      modelId: GEMINI_TRANSCRIBE_MODEL,
      code: 'auth_failed',
      retryable: false,
      message: 'GEMINI_API_KEY is not configured for transcription.',
    });
  }

  const cleanBase64 = base64Data.replace(/^data:[^;]+;base64,/i, '').trim();
  try {
    const interaction = await audioAi.interactions.create({
      model: GEMINI_TRANSCRIBE_MODEL,
      input: [
        {
          type: 'audio',
          data: cleanBase64,
          mime_type: mimeType,
        },
        {
          type: 'text',
          text: 'Transcribe this audio accurately. Return only the spoken text.',
        },
      ],
      store: false,
    });
    return { text: (interaction.output_text ?? '').trim() };
  } catch (err) {
    throw normalizeProviderError('gemini', err, '', null, GEMINI_TRANSCRIBE_MODEL);
  }
}

export async function synthesizeSpeechWithGemini(
  text: string,
  voiceName: AgentVoiceName = 'Zephyr'
): Promise<{ audioBase64: string; mimeType: string }> {
  const audioAi = createGeminiAudioClient();
  if (!audioAi) {
    throw new ProviderCallError({
      providerId: 'gemini',
      modelId: GEMINI_TTS_MODEL,
      code: 'auth_failed',
      retryable: false,
      message: 'GEMINI_API_KEY is not configured for speech synthesis.',
    });
  }

  try {
    const interaction = await audioAi.interactions.create({
      model: GEMINI_TTS_MODEL,
      input: [
        {
          type: 'text',
          text: text.slice(0, 1800),
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: 'en-US',
            voice: voiceName,
          },
        ],
      },
      store: false,
    });
    const audio = interaction.output_audio;
    const audioBase64 = audio?.data ?? '';
    if (!audioBase64) {
      throw new ProviderCallError({
        providerId: 'gemini',
        modelId: GEMINI_TTS_MODEL,
        code: 'model_unavailable',
        retryable: true,
        message: 'TTS model returned no audio data.',
      });
    }
    return {
      audioBase64,
      mimeType: audio?.mime_type || 'audio/wav',
    };
  } catch (err) {
    throw normalizeProviderError('gemini', err, '', null, GEMINI_TTS_MODEL);
  }
}
