import type { ModelDescriptor } from '../../../src/lib/ai/aiTypes.ts';
import { getOpenAIToolsSchema, type AgentToolCall } from '../../agentTools.ts';
import { normalizeProviderError, ProviderCallError } from '../providerErrors.ts';
import {
  buildTextWithAttachments,
  mergeAbortSignals,
  readNdjsonLines,
  type AdapterGenerationResult,
  type ProviderAdapter,
  type ProviderInvokeContext,
} from './adapterTypes.ts';

const OLLAMA_TIMEOUT_MS = 60_000;
const userOllamaEndpoints = new Map<string, string>();

const METADATA_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata',
  '100.100.100.200',
]);

function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (isLoopbackHostname(host)) return true;
  if (host.endsWith('.local') || host.endsWith('.ts.net')) return true;
  if (/^10\./.test(host)) return true;
  if (/^192\.168\./.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return true;
  return false;
}

export function validateOllamaEndpointUrl(
  rawUrl: string
): { ok: true; url: string; isLocalOrPrivate: boolean } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'Ollama base URL cannot be empty.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Invalid Ollama URL syntax.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only HTTP or HTTPS URLs are permitted for Ollama.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Embedded URL credentials are not allowed.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (METADATA_HOSTS.has(host) || host.startsWith('169.254.') || host === '0.0.0.0') {
    return { ok: false, error: 'Cloud metadata and unspecified bind hosts are blocked.' };
  }

  const isLoopback = isLoopbackHostname(host);
  const isLocalOrPrivate = isPrivateOrLocalHostname(host);
  const allowLanHttp = process.env.ALLOW_LOCAL_AI === 'true';

  if (parsed.protocol !== 'https:') {
    if (!isLocalOrPrivate) {
      return {
        ok: false,
        error:
          'Remote Ollama tunnel URLs must use HTTPS. Plain HTTP is allowed only for localhost or private LAN endpoints with ALLOW_LOCAL_AI=true.',
      };
    }
    if (!isLoopback && !allowLanHttp) {
      return {
        ok: false,
        error:
          'Private LAN HTTP Ollama endpoints require ALLOW_LOCAL_AI=true on the server (or use HTTPS tunnel).',
      };
    }
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  return {
    ok: true,
    url: `${parsed.origin}${cleanPath}`,
    isLocalOrPrivate,
  };
}

export function setOllamaEndpointForUser(
  userId: string,
  rawUrl: string
): { ok: true; url: string } | { ok: false; error: string } {
  if (!rawUrl.trim()) {
    userOllamaEndpoints.delete(userId);
    return { ok: true, url: '' };
  }
  const check = validateOllamaEndpointUrl(rawUrl);
  if (!check.ok) return check;
  userOllamaEndpoints.set(userId, check.url);
  return { ok: true, url: check.url };
}

export function resolveOllamaEndpoint(userId?: string, baseUrlOverride?: string): string {
  if (baseUrlOverride !== undefined) {
    const trimmed = baseUrlOverride.trim();
    if (!trimmed) return '';
    const check = validateOllamaEndpointUrl(trimmed);
    return check.ok ? check.url : '';
  }
  if (userId && userOllamaEndpoints.has(userId)) {
    return userOllamaEndpoints.get(userId) || '';
  }
  const envUrl = process.env.OLLAMA_BASE_URL?.trim() || '';
  if (!envUrl) return '';
  const check = validateOllamaEndpointUrl(envUrl);
  return check.ok ? check.url : '';
}

function buildOllamaMessages(ctx: ProviderInvokeContext): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [
    { role: 'system', content: ctx.systemInstruction },
  ];
  for (const msg of ctx.messages) {
    if (msg.role === 'user') {
      const images = (msg.attachments ?? [])
        .filter((a) => a.base64Data && a.mimeType.startsWith('image/') && ctx.supportsVision)
        .map((a) => a.base64Data as string);
      out.push({
        role: 'user',
        content: buildTextWithAttachments(msg),
        ...(images.length > 0 ? { images } : {}),
      });
    } else if (msg.role === 'assistant' && msg.text?.trim()) {
      out.push({ role: 'assistant', content: msg.text });
    } else if (msg.role === 'tool' && msg.toolResults?.length) {
      out.push({
        role: 'tool',
        content: JSON.stringify(msg.toolResults),
      });
    }
  }
  return out;
}

export async function discoverOllamaModels(
  baseUrl: string
): Promise<ModelDescriptor[]> {
  const check = validateOllamaEndpointUrl(baseUrl);
  if (!check.ok) {
    throw new ProviderCallError({
      providerId: 'ollama',
      code: 'invalid_request',
      retryable: false,
      message: check.error,
    });
  }
  const { signal, cleanup } = mergeAbortSignals(undefined, 6_000);
  try {
    const res = await fetch(`${check.url}/api/tags`, { signal });
    if (!res.ok) {
      throw normalizeProviderError('ollama', res.status, await res.text().catch(() => ''));
    }
    const json = (await res.json()) as {
      models?: {
        name?: string;
        model?: string;
        details?: { family?: string; parameter_size?: string };
      }[];
    };
    const nowIso = new Date().toISOString();
    return (json.models ?? [])
      .map((m) => m.name || m.model || '')
      .filter(Boolean)
      .map((name) => {
        const lower = name.toLowerCase();
        const supportsVision = /llava|vision|gemma3|qwen2\.5vl|minicpm-v/.test(lower);
        const supportsCoding = /coder|codellama|deepseek-coder|qwen/.test(lower);
        const supportsReasoning = /r1|qwq|reason/.test(lower);
        return {
          providerId: 'ollama' as const,
          modelId: name,
          displayName: `${name} (Local Ollama)`,
          freeTierStatus: 'verified_free' as const,
          supportsStreaming: true,
          supportsTools: !supportsReasoning,
          supportsVision,
          supportsCoding,
          supportsReasoning,
          inputPricePerMillion: 0,
          outputPricePerMillion: 0,
          lastVerifiedAt: nowIso,
          sourceUrl: 'https://github.com/ollama/ollama/blob/main/docs/api.md',
          discoverySource: 'local_ollama' as const,
          isAvailable: true,
          tierHint: 'Local $0',
        };
      });
  } catch (err) {
    throw normalizeProviderError('ollama', err, 'Failed to query Ollama /api/tags.');
  } finally {
    cleanup();
  }
}

export const ollamaProviderAdapter: ProviderAdapter = {
  async generate(ctx: ProviderInvokeContext): Promise<AdapterGenerationResult> {
    const startedAt = Date.now();
    const baseUrl = resolveOllamaEndpoint(ctx.userId, ctx.baseUrlOverride);
    if (!baseUrl) {
      throw new ProviderCallError({
        providerId: 'ollama',
        modelId: ctx.modelId,
        code: 'auth_failed',
        retryable: false,
        message:
          'OLLAMA_BASE_URL is not configured. Note that a remotely hosted HEIMDAL server cannot reach 127.0.0.1 directly without a private tunnel.',
      });
    }

    const { signal, cleanup } = mergeAbortSignals(ctx.abortSignal, OLLAMA_TIMEOUT_MS);
    try {
      const payload: Record<string, unknown> = {
        model: ctx.modelId,
        messages: buildOllamaMessages(ctx),
        stream: false,
      };
      if (ctx.supportsTools) {
        payload.tools = getOpenAIToolsSchema();
      }
      const res = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw normalizeProviderError('ollama', res.status, errText, null, ctx.modelId);
      }

      const json = (await res.json()) as {
        message?: {
          content?: string;
          tool_calls?: { function?: { name?: string; arguments?: Record<string, unknown> } }[];
        };
        prompt_eval_count?: number;
        eval_count?: number;
      };

      const replyText = json.message?.content ?? '';
      const toolCalls: AgentToolCall[] = (json.message?.tool_calls ?? []).map((tc, idx) => ({
        id: `ollama_${Date.now()}_${idx}`,
        name: tc.function?.name || 'unknown_tool',
        args: tc.function?.arguments ?? {},
      }));

      return {
        replyText,
        toolCalls,
        inputTokens: json.prompt_eval_count ?? Math.ceil(ctx.systemInstruction.length / 4),
        outputTokens: json.eval_count ?? Math.ceil(replyText.length / 4),
        estimatedCostUsd: 0,
        latencyMs: Date.now() - startedAt,
        streamed: false,
      };
    } catch (err) {
      throw normalizeProviderError('ollama', err, '', null, ctx.modelId);
    } finally {
      cleanup();
    }
  },

  async stream(
    ctx: ProviderInvokeContext,
    onDelta: (text: string) => void
  ): Promise<AdapterGenerationResult> {
    const startedAt = Date.now();
    const baseUrl = resolveOllamaEndpoint(ctx.userId, ctx.baseUrlOverride);
    if (!baseUrl) {
      throw new ProviderCallError({
        providerId: 'ollama',
        modelId: ctx.modelId,
        code: 'auth_failed',
        retryable: false,
        message:
          'OLLAMA_BASE_URL is not configured. Configure a local/private Ollama URL or HTTPS tunnel.',
      });
    }

    const { signal, cleanup } = mergeAbortSignals(ctx.abortSignal, OLLAMA_TIMEOUT_MS);
    try {
      const payload: Record<string, unknown> = {
        model: ctx.modelId,
        messages: buildOllamaMessages(ctx),
        stream: true,
      };
      if (ctx.supportsTools) {
        payload.tools = getOpenAIToolsSchema();
      }
      const res = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw normalizeProviderError('ollama', res.status, errText, null, ctx.modelId);
      }

      if (!res.body) {
        return await this.generate(ctx);
      }

      let replyText = '';
      let inputTokens = Math.ceil(ctx.systemInstruction.length / 4);
      let outputTokens = 0;
      const toolCalls: AgentToolCall[] = [];

      await readNdjsonLines(
        res.body,
        (line) => {
          try {
            const chunk = JSON.parse(line) as {
              error?: string;
              message?: {
                content?: string;
                tool_calls?: { function?: { name?: string; arguments?: Record<string, unknown> } }[];
              };
              done?: boolean;
              prompt_eval_count?: number;
              eval_count?: number;
            };
            if (chunk.error) {
              throw new ProviderCallError({
                providerId: 'ollama',
                modelId: ctx.modelId,
                code: 'model_unavailable',
                retryable: true,
                message: chunk.error,
              });
            }
            if (chunk.message?.content) {
              replyText += chunk.message.content;
              onDelta(chunk.message.content);
            }
            if (chunk.message?.tool_calls?.length) {
              for (const tc of chunk.message.tool_calls) {
                if (tc.function?.name) {
                  toolCalls.push({
                    id: `ollama_${Date.now()}_${toolCalls.length}`,
                    name: tc.function.name,
                    args: tc.function.arguments ?? {},
                  });
                }
              }
            }
            if (chunk.prompt_eval_count) inputTokens = chunk.prompt_eval_count;
            if (chunk.eval_count) outputTokens = chunk.eval_count;
          } catch (inner) {
            if (inner instanceof ProviderCallError) throw inner;
          }
        },
        signal
      );

      if (outputTokens === 0) {
        outputTokens = Math.ceil(replyText.length / 4);
      }

      return {
        replyText,
        toolCalls,
        inputTokens,
        outputTokens,
        estimatedCostUsd: 0,
        latencyMs: Date.now() - startedAt,
        streamed: true,
      };
    } catch (err) {
      throw normalizeProviderError('ollama', err, '', null, ctx.modelId);
    } finally {
      cleanup();
    }
  },

  async healthCheck(ctx: { userId?: string; baseUrlOverride?: string }) {
    const startedAt = Date.now();
    const baseUrl = resolveOllamaEndpoint(ctx.userId, ctx.baseUrlOverride);
    if (!baseUrl) {
      return {
        ok: false,
        latencyMs: 0,
        message: 'OLLAMA_BASE_URL is not configured.',
        error: {
          providerId: 'ollama' as const,
          code: 'auth_failed' as const,
          retryable: false,
          message: 'OLLAMA_BASE_URL is not configured.',
        },
      };
    }
    try {
      const models = await discoverOllamaModels(baseUrl);
      const latencyMs = Date.now() - startedAt;
      return {
        ok: true,
        latencyMs,
        message:
          models.length > 0
            ? `Ollama reachable (${models.length} local model${models.length === 1 ? '' : 's'} discovered in ${latencyMs}ms).`
            : `Ollama reachable in ${latencyMs}ms (no local models pulled yet).`,
      };
    } catch (err) {
      const normalized = normalizeProviderError('ollama', err);
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        message: normalized.details.message,
        error: normalized.details,
      };
    }
  },
};
