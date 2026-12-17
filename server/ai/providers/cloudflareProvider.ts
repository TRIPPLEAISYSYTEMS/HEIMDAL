import { normalizeProviderError, ProviderCallError } from '../providerErrors.ts';
import { getUserProviderCredential } from '../userProviderCredentials.ts';
import {
  buildTextWithAttachments,
  mergeAbortSignals,
  readSseLines,
  type AdapterGenerationResult,
  type ProviderAdapter,
  type ProviderInvokeContext,
} from './adapterTypes.ts';

const CLOUDFLARE_TIMEOUT_MS = 45_000;
const ACCOUNT_ID_REGEX = /^[a-zA-Z0-9_-]{8,80}$/;

function resolveCloudflareEndpoint(
  modelId: string,
  userId?: string,
  overrides?: { apiKeyOverride?: string; secondaryKeyOverride?: string }
): { url: string; token: string } {
  const hasOverride =
    overrides?.apiKeyOverride !== undefined || overrides?.secondaryKeyOverride !== undefined;
  const userCred = getUserProviderCredential(userId, 'cloudflare');
  const token = hasOverride
    ? overrides?.apiKeyOverride?.trim() || ''
    : userCred?.apiKey?.trim() || process.env.CLOUDFLARE_API_TOKEN?.trim() || '';
  const accountId = hasOverride
    ? overrides?.secondaryKeyOverride?.trim() || ''
    : userCred?.secondaryKey?.trim() || process.env.CLOUDFLARE_ACCOUNT_ID?.trim() || '';
  if (!token || !accountId) {
    throw new ProviderCallError({
      providerId: 'cloudflare',
      modelId,
      code: 'auth_failed',
      retryable: false,
      message: 'CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID must both be configured.',
    });
  }
  if (!ACCOUNT_ID_REGEX.test(accountId)) {
    throw new ProviderCallError({
      providerId: 'cloudflare',
      modelId,
      code: 'auth_failed',
      retryable: false,
      message: 'CLOUDFLARE_ACCOUNT_ID format is invalid.',
    });
  }
  return {
    url: `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${modelId}`,
    token,
  };
}

function buildCloudflareMessages(ctx: ProviderInvokeContext) {
  const out: { role: 'system' | 'user' | 'assistant'; content: string }[] = [
    { role: 'system', content: ctx.systemInstruction },
  ];
  for (const msg of ctx.messages) {
    if (msg.role === 'user') {
      out.push({ role: 'user', content: buildTextWithAttachments(msg) });
    } else if (msg.role === 'assistant' && msg.text?.trim()) {
      out.push({ role: 'assistant', content: msg.text.trim() });
    } else if (msg.role === 'tool' && msg.toolResults?.length) {
      out.push({
        role: 'user',
        content: `[Tool Results]: ${JSON.stringify(msg.toolResults).slice(0, 8000)}`,
      });
    }
  }
  return out;
}

export const cloudflareProviderAdapter: ProviderAdapter = {
  async generate(ctx: ProviderInvokeContext): Promise<AdapterGenerationResult> {
    const startedAt = Date.now();
    const { url, token } = resolveCloudflareEndpoint(ctx.modelId, ctx.userId, {
      apiKeyOverride: ctx.apiKeyOverride,
      secondaryKeyOverride: ctx.secondaryKeyOverride,
    });
    const messages = buildCloudflareMessages(ctx);
    const { signal, cleanup } = mergeAbortSignals(ctx.abortSignal, CLOUDFLARE_TIMEOUT_MS);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          messages,
          stream: false,
          max_tokens: 2048,
        }),
        signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw normalizeProviderError(
          'cloudflare',
          res.status,
          errText,
          res.headers.get('retry-after'),
          ctx.modelId
        );
      }

      const json = (await res.json()) as {
        result?: {
          response?: string;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
          choices?: { message?: { content?: string } }[];
        };
      };

      const replyText =
        json.result?.response ??
        json.result?.choices?.[0]?.message?.content ??
        '';
      const inputTokens =
        json.result?.usage?.prompt_tokens ?? Math.ceil(ctx.systemInstruction.length / 4);
      const outputTokens =
        json.result?.usage?.completion_tokens ?? Math.ceil(replyText.length / 4);

      return {
        replyText,
        toolCalls: [],
        inputTokens,
        outputTokens,
        estimatedCostUsd: 0,
        latencyMs: Date.now() - startedAt,
        streamed: false,
      };
    } catch (err) {
      throw normalizeProviderError('cloudflare', err, '', null, ctx.modelId);
    } finally {
      cleanup();
    }
  },

  async stream(
    ctx: ProviderInvokeContext,
    onDelta: (text: string) => void
  ): Promise<AdapterGenerationResult> {
    const startedAt = Date.now();
    const { url, token } = resolveCloudflareEndpoint(ctx.modelId, ctx.userId, {
      apiKeyOverride: ctx.apiKeyOverride,
      secondaryKeyOverride: ctx.secondaryKeyOverride,
    });
    const messages = buildCloudflareMessages(ctx);
    const { signal, cleanup } = mergeAbortSignals(ctx.abortSignal, CLOUDFLARE_TIMEOUT_MS);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          messages,
          stream: true,
          max_tokens: 2048,
        }),
        signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw normalizeProviderError(
          'cloudflare',
          res.status,
          errText,
          res.headers.get('retry-after'),
          ctx.modelId
        );
      }

      const contentType = res.headers.get('content-type') || '';
      if (!res.body || !contentType.includes('text/event-stream')) {
        const json = (await res.json()) as {
          result?: { response?: string };
        };
        const text = json.result?.response ?? '';
        if (text) onDelta(text);
        return {
          replyText: text,
          toolCalls: [],
          inputTokens: Math.ceil(ctx.systemInstruction.length / 4),
          outputTokens: Math.ceil(text.length / 4),
          estimatedCostUsd: 0,
          latencyMs: Date.now() - startedAt,
          streamed: false,
        };
      }

      let replyText = '';
      let inputTokens = Math.ceil(ctx.systemInstruction.length / 4);
      let outputTokens = 0;

      await readSseLines(
        res.body,
        (payload) => {
          if (!payload || payload === '[DONE]') return;
          try {
            const parsed = JSON.parse(payload) as {
              response?: string;
              usage?: { prompt_tokens?: number; completion_tokens?: number };
              choices?: { delta?: { content?: string } }[];
            };
            const chunk = parsed.response ?? parsed.choices?.[0]?.delta?.content ?? '';
            if (chunk) {
              replyText += chunk;
              onDelta(chunk);
            }
            if (parsed.usage?.prompt_tokens) inputTokens = parsed.usage.prompt_tokens;
            if (parsed.usage?.completion_tokens) outputTokens = parsed.usage.completion_tokens;
          } catch {
            // Ignore malformed SSE lines
          }
        },
        signal
      );

      if (outputTokens === 0) {
        outputTokens = Math.ceil(replyText.length / 4);
      }

      return {
        replyText,
        toolCalls: [],
        inputTokens,
        outputTokens,
        estimatedCostUsd: 0,
        latencyMs: Date.now() - startedAt,
        streamed: true,
      };
    } catch (err) {
      throw normalizeProviderError('cloudflare', err, '', null, ctx.modelId);
    } finally {
      cleanup();
    }
  },

  async healthCheck(ctx: {
    modelId: string;
    userId?: string;
    apiKeyOverride?: string;
    secondaryKeyOverride?: string;
  }) {
    const startedAt = Date.now();
    try {
      const { url, token } = resolveCloudflareEndpoint(ctx.modelId, ctx.userId, {
        apiKeyOverride: ctx.apiKeyOverride,
        secondaryKeyOverride: ctx.secondaryKeyOverride,
      });
      const { signal, cleanup } = mergeAbortSignals(undefined, 15_000);
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            messages: [{ role: 'user', content: 'Reply strictly with OK.' }],
            stream: false,
            max_tokens: 16,
          }),
          signal,
        });
        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          const normalized = normalizeProviderError(
            'cloudflare',
            res.status,
            errText,
            res.headers.get('retry-after'),
            ctx.modelId
          );
          return {
            ok: false,
            latencyMs: Date.now() - startedAt,
            message: normalized.details.message,
            error: normalized.details,
          };
        }
        const latencyMs = Date.now() - startedAt;
        return {
          ok: true,
          latencyMs,
          message: `Cloudflare Workers AI (${ctx.modelId}) responded cleanly in ${latencyMs}ms.`,
        };
      } finally {
        cleanup();
      }
    } catch (err) {
      const normalized = normalizeProviderError('cloudflare', err, '', null, ctx.modelId);
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        message: normalized.details.message,
        error: normalized.details,
      };
    }
  },
};
