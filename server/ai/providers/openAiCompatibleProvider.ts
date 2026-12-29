import { getProviderDefinition } from '../../../src/lib/agentProviders.ts';
import type { AgentProviderId } from '../../../src/lib/ai/aiTypes.ts';
import { getOpenAIToolsSchema, type AgentToolCall } from '../../agentTools.ts';
import { validateExternalHttpUrl } from '../../orchestrator.ts';
import {
  getNvidiaApiKeyPool,
  getOrderedNvidiaKeys,
  markNvidiaKeyCooldown,
  markNvidiaKeyHealthy,
  shouldRotateNvidiaKey,
} from '../nvidiaKeyPool.ts';
import { normalizeProviderError, ProviderCallError } from '../providerErrors.ts';
import { sharedQuotaManager } from '../quotaManager.ts';
import { getUserProviderCredential } from '../userProviderCredentials.ts';
import {
  buildTextWithAttachments,
  createIdleAbortController,
  mergeAbortSignals,
  readSseLines,
  type AdapterGenerationResult,
  type ProviderAdapter,
  type ProviderInvokeContext,
} from './adapterTypes.ts';

const UPSTREAM_TIMEOUT_MS = 45_000;
const STREAM_TTFB_TIMEOUT_MS = 25_000;
const STREAM_TTFB_REASONING_TIMEOUT_MS = 35_000;
const STREAM_IDLE_TIMEOUT_MS = 25_000;

function isReasoningModelId(modelId: string): boolean {
  return /r1|reason|thinking|qwq|kimi-k3|minimax-m3|nemotron-3.*ultra/i.test(modelId);
}

function resolveMaxTokens(reasoningDepth: string | undefined): number {
  if (reasoningDepth === 'fast') return 1024;
  if (reasoningDepth === 'deep') return 4096;
  return 2048;
}

function resolveOpenAiCompatibleTarget(
  providerId: AgentProviderId,
  userId?: string,
  overrides?: { apiKeyOverride?: string; baseUrlOverride?: string }
): {
  targetUrl: string;
  apiKeys: string[];
  providerName: string;
} {
  const provider = getProviderDefinition(providerId);
  const userCred = getUserProviderCredential(userId, providerId);
  const hasExplicitOverride = Boolean(overrides?.apiKeyOverride || overrides?.baseUrlOverride);

  if (providerId === 'custom') {
    const rawBase = hasExplicitOverride
      ? overrides?.baseUrlOverride?.trim() || ''
      : userCred?.baseUrl?.trim() || process.env.CUSTOM_AI_BASE_URL?.trim() || '';
    if (!rawBase) {
      throw new ProviderCallError({
        providerId,
        code: 'auth_failed',
        retryable: false,
        message: 'Custom endpoint URL is not configured.',
      });
    }
    const allowLocal = process.env.ALLOW_LOCAL_AI === 'true';
    const check = validateExternalHttpUrl(rawBase, allowLocal);
    if (!check.ok || !check.url) {
      throw new ProviderCallError({
        providerId,
        code: 'invalid_request',
        retryable: false,
        message: check.error || 'Custom endpoint URL failed SSRF validation.',
      });
    }
    const normalizedUrl = check.url.replace(/\/+$/, '');
    const targetUrl = normalizedUrl.endsWith('/chat/completions')
      ? normalizedUrl
      : normalizedUrl.endsWith('/v1')
      ? `${normalizedUrl}/chat/completions`
      : `${normalizedUrl}/v1/chat/completions`;
    const apiKey = hasExplicitOverride
      ? overrides?.apiKeyOverride?.trim() || 'custom-key'
      : userCred?.apiKey?.trim() || process.env.CUSTOM_AI_API_KEY?.trim() || 'custom-key';
    return {
      targetUrl,
      apiKeys: [apiKey],
      providerName: provider.name,
    };
  }

  const targetUrl = provider.baseUrl || '';
  if (!targetUrl.startsWith('https://')) {
    throw new ProviderCallError({
      providerId,
      code: 'invalid_request',
      retryable: false,
      message: `Provider ${provider.name} lacks a valid HTTPS endpoint.`,
    });
  }

  if (providerId === 'nvidia') {
    const { keys } = getOrderedNvidiaKeys(userId, overrides?.apiKeyOverride);
    if (keys.length === 0) {
      throw new ProviderCallError({
        providerId,
        code: 'auth_failed',
        retryable: false,
        message: `${provider.envVar} is not configured. Add up to 3 backup keys (NVIDIA_API_KEY, NVIDIA_API_KEY_2, NVIDIA_API_KEY_3) or comma-separated keys.`,
      });
    }
    return { targetUrl, apiKeys: keys, providerName: provider.name };
  }

  const apiKey = hasExplicitOverride
    ? overrides?.apiKeyOverride?.trim() || ''
    : userCred?.apiKey?.trim() || process.env[provider.envVar]?.trim() || '';
  if (!apiKey) {
    throw new ProviderCallError({
      providerId,
      code: 'auth_failed',
      retryable: false,
      message: `${provider.envVar} is not configured. Plug in your API key in Model Library & API Keys.`,
    });
  }
  return { targetUrl, apiKeys: [apiKey], providerName: provider.name };
}

function buildOpenAiMessages(ctx: ProviderInvokeContext): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [
    { role: 'system', content: ctx.systemInstruction },
  ];
  for (const msg of ctx.messages) {
    if (msg.role === 'user') {
      const imageAtts = (msg.attachments ?? []).filter(
        (a) => a.base64Data && a.mimeType.startsWith('image/') && ctx.supportsVision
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

function buildHeaders(
  providerId: AgentProviderId,
  apiKey: string,
  accept: 'application/json' | 'text/event-stream' = 'application/json'
): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: accept,
    Authorization: `Bearer ${apiKey}`,
  };
  if (providerId === 'openrouter') {
    headers['HTTP-Referer'] = 'https://heimdal.local';
    headers['X-Title'] = 'Heimdal Command Center';
  }
  return headers;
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

export const openAiCompatibleProviderAdapter: ProviderAdapter = {
  async generate(ctx: ProviderInvokeContext): Promise<AdapterGenerationResult> {
    const startedAt = Date.now();
    const { targetUrl, apiKeys } = resolveOpenAiCompatibleTarget(ctx.providerId, ctx.userId, {
      apiKeyOverride: ctx.apiKeyOverride,
      baseUrlOverride: ctx.baseUrlOverride,
    });
    const openAiMessages = buildOpenAiMessages(ctx);
    const temperature =
      ctx.agentConfig.reasoningDepth === 'fast'
        ? 0.2
        : ctx.agentConfig.reasoningDepth === 'deep'
        ? 0.4
        : 0.3;

    const { signal, cleanup } = mergeAbortSignals(ctx.abortSignal, UPSTREAM_TIMEOUT_MS);
    let lastError: ProviderCallError | null = null;
    try {
      for (let i = 0; i < apiKeys.length; i++) {
        const apiKey = apiKeys[i];
        const isLastKey = i === apiKeys.length - 1;
        const headers = buildHeaders(ctx.providerId, apiKey, 'application/json');
        const payload: Record<string, unknown> = {
          model: ctx.modelId,
          messages: openAiMessages,
          temperature,
          max_tokens: resolveMaxTokens(ctx.agentConfig.reasoningDepth),
        };
        if (ctx.supportsTools) {
          payload.tools = getOpenAIToolsSchema();
          payload.tool_choice = 'auto';
        }

        let res = await fetch(targetUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
          signal,
        });

        if (!res.ok && (res.status === 400 || res.status === 422) && ctx.supportsTools) {
          const errText = await res.text().catch(() => '');
          if (/tool|function/i.test(errText)) {
            delete payload.tools;
            delete payload.tool_choice;
            res = await fetch(targetUrl, {
              method: 'POST',
              headers,
              body: JSON.stringify(payload),
              signal,
            });
          } else {
            sharedQuotaManager.applyResponseHeaders(ctx.providerId, res.headers);
            throw normalizeProviderError(
              ctx.providerId,
              res.status,
              errText,
              res.headers.get('retry-after'),
              ctx.modelId
            );
          }
        }

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          const normalized = normalizeProviderError(
            ctx.providerId,
            res.status,
            errText,
            res.headers.get('retry-after'),
            ctx.modelId
          );
          if (ctx.providerId === 'nvidia' && shouldRotateNvidiaKey(normalized.details.code)) {
            markNvidiaKeyCooldown(
              apiKey,
              normalized.details.code as 'rate_limited' | 'quota_exhausted' | 'auth_failed',
              normalized.details.retryAfterMs
            );
            lastError = normalized;
            if (!isLastKey) continue;
          }
          sharedQuotaManager.applyResponseHeaders(ctx.providerId, res.headers);
          throw normalized;
        }

        if (ctx.providerId === 'nvidia') markNvidiaKeyHealthy(apiKey);
        sharedQuotaManager.applyResponseHeaders(ctx.providerId, res.headers);

        const json = (await res.json()) as {
          usage?: { prompt_tokens?: number; completion_tokens?: number };
          choices?: {
            message?: {
              content?: string | null;
              reasoning_content?: string | null;
              tool_calls?: { id?: string; function?: { name?: string; arguments?: unknown } }[];
            };
          }[];
        };

        const msg = json.choices?.[0]?.message;
        const primaryText = typeof msg?.content === 'string' ? msg.content : '';
        const reasoningFallback =
          typeof msg?.reasoning_content === 'string' ? msg.reasoning_content : '';
        const replyText = primaryText.trim() ? primaryText : reasoningFallback.trim();
        const toolCalls = safeParseToolCalls(msg?.tool_calls ?? []);
        const inputTokens = json.usage?.prompt_tokens ?? Math.ceil(ctx.systemInstruction.length / 4);
        const outputTokens = json.usage?.completion_tokens ?? Math.ceil(replyText.length / 4);

        return {
          replyText,
          toolCalls,
          inputTokens,
          outputTokens,
          estimatedCostUsd: 0,
          latencyMs: Date.now() - startedAt,
          streamed: false,
        };
      }
      throw (
        lastError ??
        normalizeProviderError(ctx.providerId, 429, 'All configured API keys failed.', null, ctx.modelId)
      );
    } catch (err) {
      throw normalizeProviderError(ctx.providerId, err, '', null, ctx.modelId);
    } finally {
      cleanup();
    }
  },

  async stream(
    ctx: ProviderInvokeContext,
    onDelta: (text: string) => void
  ): Promise<AdapterGenerationResult> {
    const startedAt = Date.now();
    const { targetUrl, apiKeys } = resolveOpenAiCompatibleTarget(ctx.providerId, ctx.userId, {
      apiKeyOverride: ctx.apiKeyOverride,
      baseUrlOverride: ctx.baseUrlOverride,
    });
    const openAiMessages = buildOpenAiMessages(ctx);
    const temperature =
      ctx.agentConfig.reasoningDepth === 'fast'
        ? 0.2
        : ctx.agentConfig.reasoningDepth === 'deep'
        ? 0.4
        : 0.3;

    const maxTokens = resolveMaxTokens(ctx.agentConfig.reasoningDepth);
    // NVIDIA NIM endpoints can stall or misparse stream_options; rely on token estimation fallback instead.
    const defaultIncludeStreamOptions = ctx.providerId !== 'nvidia';

    const buildBody = (includeTools: boolean, includeStreamOptions: boolean) => {
      const b: Record<string, unknown> = {
        model: ctx.modelId,
        messages: openAiMessages,
        temperature,
        max_tokens: maxTokens,
        stream: true,
      };
      if (includeStreamOptions) {
        b.stream_options = { include_usage: true };
      }
      if (includeTools) {
        b.tools = getOpenAIToolsSchema();
        b.tool_choice = 'auto';
      }
      return b;
    };

    const ttfbTimeoutMs = isReasoningModelId(ctx.modelId)
      ? STREAM_TTFB_REASONING_TIMEOUT_MS
      : STREAM_TTFB_TIMEOUT_MS;
    const idleControl = createIdleAbortController(
      ctx.abortSignal,
      ttfbTimeoutMs,
      STREAM_IDLE_TIMEOUT_MS
    );
    const { signal, cleanup, markActivity } = idleControl;
    let lastError: ProviderCallError | null = null;
    let emittedAnyDelta = false;
    let emittedThinkingStatus = false;
    try {
      for (let i = 0; i < apiKeys.length; i++) {
        const apiKey = apiKeys[i];
        const isLastKey = i === apiKeys.length - 1;
        const headers = buildHeaders(ctx.providerId, apiKey, 'text/event-stream');

        ctx.onStatus?.(`Connecting to ${ctx.modelId}...`);

        let res = await fetch(targetUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify(buildBody(ctx.supportsTools, defaultIncludeStreamOptions)),
          signal,
        });

        if (!res.ok && (res.status === 400 || res.status === 422)) {
          const errText = await res.text().catch(() => '');
          const dropStreamOpts = /stream_options|include_usage|extra.?field|unexpected/i.test(errText);
          const dropTools = ctx.supportsTools && /tool|function/i.test(errText);
          if (dropStreamOpts || dropTools) {
            res = await fetch(targetUrl, {
              method: 'POST',
              headers,
              body: JSON.stringify(
                buildBody(
                  ctx.supportsTools && !dropTools,
                  defaultIncludeStreamOptions && !dropStreamOpts
                )
              ),
              signal,
            });
          } else {
            sharedQuotaManager.applyResponseHeaders(ctx.providerId, res.headers);
            throw normalizeProviderError(
              ctx.providerId,
              res.status,
              errText,
              res.headers.get('retry-after'),
              ctx.modelId
            );
          }
        }

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          const normalized = normalizeProviderError(
            ctx.providerId,
            res.status,
            errText,
            res.headers.get('retry-after'),
            ctx.modelId
          );
          if (
            ctx.providerId === 'nvidia' &&
            !emittedAnyDelta &&
            shouldRotateNvidiaKey(normalized.details.code)
          ) {
            markNvidiaKeyCooldown(
              apiKey,
              normalized.details.code as 'rate_limited' | 'quota_exhausted' | 'auth_failed',
              normalized.details.retryAfterMs
            );
            lastError = normalized;
            if (!isLastKey) continue;
          }
          sharedQuotaManager.applyResponseHeaders(ctx.providerId, res.headers);
          throw normalized;
        }

        if (ctx.providerId === 'nvidia') markNvidiaKeyHealthy(apiKey);
        sharedQuotaManager.applyResponseHeaders(ctx.providerId, res.headers);

        // Some OpenAI-compatible gateways respond 200 with JSON instead of SSE even when stream: true.
        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        if (contentType.includes('application/json')) {
          markActivity();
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
          const finalText = primaryText.trim() ? primaryText : reasoningFallback.trim();
          const parsedTools = safeParseToolCalls(msg?.tool_calls ?? []);
          if (!finalText && parsedTools.length === 0) {
            throw new ProviderCallError({
              providerId: ctx.providerId,
              modelId: ctx.modelId,
              code: 'unknown',
              retryable: true,
              message: `${ctx.modelId} returned an empty response. Try retrying or choosing another model.`,
            });
          }
          if (finalText) {
            emittedAnyDelta = true;
            onDelta(finalText);
          }
          return {
            replyText: finalText,
            toolCalls: parsedTools,
            inputTokens: json.usage?.prompt_tokens ?? Math.ceil(ctx.systemInstruction.length / 4),
            outputTokens: json.usage?.completion_tokens ?? Math.ceil(finalText.length / 4),
            estimatedCostUsd: 0,
            latencyMs: Date.now() - startedAt,
            streamed: false,
          };
        }

        if (!res.body) {
          return await this.generate({ ...ctx, apiKeyOverride: apiKey });
        }

        let replyText = '';
        let reasoningText = '';
        let inputTokens = Math.ceil(ctx.systemInstruction.length / 4);
        let outputTokens = 0;
        const toolAccum = new Map<
          number,
          { id: string; name: string; argChunks: string[] }
        >();

        await readSseLines(
          res.body,
          (payload) => {
            markActivity();
            if (!payload || payload === '[DONE]') return;
            try {
              const parsed = JSON.parse(payload) as {
                error?: { message?: string; code?: unknown };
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
                  providerId: ctx.providerId,
                  modelId: ctx.modelId,
                  code: 'unknown',
                  retryable: false,
                  message: parsed.error.message,
                });
              }

              if (parsed.usage?.prompt_tokens) {
                inputTokens = parsed.usage.prompt_tokens;
              }
              if (parsed.usage?.completion_tokens) {
                outputTokens = parsed.usage.completion_tokens;
              }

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
                  ctx.onStatus?.(`${ctx.modelId} is thinking...`);
                }
              }
              if (typeof delta?.content === 'string' && delta.content.length > 0) {
                emittedAnyDelta = true;
                replyText += delta.content;
                onDelta(delta.content);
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
          signal
        );

        if (idleControl.didTimeout()) {
          throw (
            idleControl.signal.reason ??
            new DOMException(
              `Timed out during ${idleControl.getPhase()} after ${Math.round(idleControl.getElapsedMs() / 1000)}s`,
              'TimeoutError'
            )
          );
        }

        const finalReplyText = replyText.trim() ? replyText : reasoningText.trim();
        if (!replyText.trim() && finalReplyText) {
          emittedAnyDelta = true;
          onDelta(finalReplyText);
        }

        if (outputTokens === 0) {
          outputTokens = Math.ceil(finalReplyText.length / 4);
        }

        const toolCalls: AgentToolCall[] = [];
        for (const [, item] of [...toolAccum.entries()].sort((a, b) => a[0] - b[0])) {
          if (!item.name) continue;
          let args: Record<string, unknown> = {};
          const raw = item.argChunks.join('').trim();
          if (raw) {
            try {
              const parsed = JSON.parse(raw);
              if (parsed && typeof parsed === 'object') {
                args = parsed as Record<string, unknown>;
              }
            } catch {
              args = {};
            }
          }
          toolCalls.push({ id: item.id, name: item.name, args });
        }

        if (!finalReplyText && toolCalls.length === 0) {
          throw new ProviderCallError({
            providerId: ctx.providerId,
            modelId: ctx.modelId,
            code: 'unknown',
            retryable: true,
            message: `${ctx.modelId} returned an empty response. Try retrying or choosing another NVIDIA NIM model.`,
          });
        }

        return {
          replyText: finalReplyText,
          toolCalls,
          inputTokens,
          outputTokens,
          estimatedCostUsd: 0,
          latencyMs: Date.now() - startedAt,
          streamed: true,
        };
      }
      throw (
        lastError ??
        normalizeProviderError(ctx.providerId, 429, 'All configured API keys failed.', null, ctx.modelId)
      );
    } catch (err) {
      throw normalizeProviderError(ctx.providerId, err, '', null, ctx.modelId);
    } finally {
      cleanup();
    }
  },

  async healthCheck(ctx: {
    providerId: AgentProviderId;
    modelId: string;
    userId?: string;
    apiKeyOverride?: string;
    baseUrlOverride?: string;
  }) {
    const startedAt = Date.now();
    try {
      const { targetUrl, apiKeys, providerName } = resolveOpenAiCompatibleTarget(
        ctx.providerId,
        ctx.userId,
        { apiKeyOverride: ctx.apiKeyOverride, baseUrlOverride: ctx.baseUrlOverride }
      );
      const keysToTest =
        ctx.providerId === 'nvidia'
          ? getNvidiaApiKeyPool(ctx.userId, ctx.apiKeyOverride)
          : apiKeys;
      const timeoutMs = ctx.providerId === 'nvidia' ? 30_000 : 15_000;
      const isReasoningModel = /r1|reason|thinking|qwq/i.test(ctx.modelId);
      const { signal, cleanup } = mergeAbortSignals(undefined, timeoutMs);
      try {
        const body: Record<string, unknown> = {
          model: ctx.modelId,
          messages: [{ role: 'user', content: 'Reply strictly with OK.' }],
          max_tokens: isReasoningModel ? 128 : 16,
        };
        if (!isReasoningModel) {
          body.temperature = 0;
        }

        let healthyCount = 0;
        let lastFailure: ProviderCallError | null = null;
        let lastHint = '';
        for (const apiKey of keysToTest) {
          const res = await fetch(targetUrl, {
            method: 'POST',
            headers: buildHeaders(ctx.providerId, apiKey),
            body: JSON.stringify(body),
            signal,
          });
          if (!res.ok) {
            const errText = await res.text().catch(() => '');
            const normalized = normalizeProviderError(
              ctx.providerId,
              res.status,
              errText,
              res.headers.get('retry-after'),
              ctx.modelId
            );
            lastFailure = normalized;
            lastHint =
              ctx.providerId === 'nvidia' && (res.status === 404 || res.status === 410)
                ? ' Refresh the NVIDIA model list or verify "Public API Endpoints" is enabled for your key at build.nvidia.com.'
                : '';
            if (ctx.providerId === 'nvidia' && shouldRotateNvidiaKey(normalized.details.code)) {
              markNvidiaKeyCooldown(
                apiKey,
                normalized.details.code as 'rate_limited' | 'quota_exhausted' | 'auth_failed',
                normalized.details.retryAfterMs
              );
            }
            if (ctx.providerId !== 'nvidia') {
              sharedQuotaManager.applyResponseHeaders(ctx.providerId, res.headers);
              return {
                ok: false,
                latencyMs: Date.now() - startedAt,
                message: normalized.details.message,
                error: normalized.details,
              };
            }
            continue;
          }
          if (ctx.providerId === 'nvidia') markNvidiaKeyHealthy(apiKey);
          sharedQuotaManager.applyResponseHeaders(ctx.providerId, res.headers);
          healthyCount++;
        }

        const latencyMs = Date.now() - startedAt;
        if (healthyCount === 0) {
          const err =
            lastFailure ??
            normalizeProviderError(ctx.providerId, 429, 'All NVIDIA API keys failed.', null, ctx.modelId);
          return {
            ok: false,
            latencyMs,
            message: `${err.details.message}${lastHint}`,
            error: err.details,
          };
        }

        const poolNote =
          ctx.providerId === 'nvidia' && keysToTest.length > 1
            ? ` (${healthyCount}/${keysToTest.length} backup keys healthy)`
            : '';
        return {
          ok: true,
          latencyMs,
          message: `${providerName} (${ctx.modelId}) responded cleanly in ${latencyMs}ms${poolNote}.`,
        };
      } finally {
        cleanup();
      }
    } catch (err) {
      const normalized = normalizeProviderError(ctx.providerId, err, '', null, ctx.modelId);
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        message: normalized.details.message,
        error: normalized.details,
      };
    }
  },
};
