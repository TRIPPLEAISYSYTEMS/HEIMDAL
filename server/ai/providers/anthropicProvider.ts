import { getAnthropicToolsSchema, type AgentToolCall } from '../../agentTools.ts';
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

const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const TIMEOUT_MS = 45_000;

function resolveAnthropicApiKey(userId?: string, apiKeyOverride?: string): string {
  if (apiKeyOverride !== undefined) return apiKeyOverride.trim();
  const userKey = getUserProviderCredential(userId, 'anthropic')?.apiKey?.trim();
  if (userKey) return userKey;
  return process.env.ANTHROPIC_API_KEY?.trim() || '';
}

type AnthropicMessage = {
  role: 'user' | 'assistant';
  content: Record<string, unknown>[];
};

function pushMergedAnthropicMessage(
  target: AnthropicMessage[],
  role: 'user' | 'assistant',
  blocks: Record<string, unknown>[]
) {
  if (blocks.length === 0) return;
  const prev = target[target.length - 1];
  if (prev && prev.role === role) {
    prev.content.push(...blocks);
  } else {
    target.push({ role, content: [...blocks] });
  }
}

function buildAnthropicMessages(ctx: ProviderInvokeContext): AnthropicMessage[] {
  const out: AnthropicMessage[] = [];
  for (const msg of ctx.messages) {
    if (msg.role === 'user') {
      const blocks: Record<string, unknown>[] = [];
      for (const att of msg.attachments ?? []) {
        if (att.base64Data && ANTHROPIC_IMAGE_MIMES.has(att.mimeType)) {
          blocks.push({
            type: 'image',
            source: {
              type: 'base64',
              media_type: att.mimeType,
              data: att.base64Data,
            },
          });
        }
      }
      blocks.push({ type: 'text', text: buildTextWithAttachments(msg) });
      pushMergedAnthropicMessage(out, 'user', blocks);
    } else if (msg.role === 'assistant') {
      const blocks: Record<string, unknown>[] = [];
      if (msg.text?.trim()) {
        blocks.push({ type: 'text', text: msg.text });
      }
      for (const tc of msg.toolCalls ?? []) {
        blocks.push({
          type: 'tool_use',
          id: tc.id,
          name: tc.name,
          input: tc.args ?? {},
        });
      }
      if (blocks.length > 0) {
        pushMergedAnthropicMessage(out, 'assistant', blocks);
      }
    } else if (msg.role === 'tool' && msg.toolResults && msg.toolResults.length > 0) {
      pushMergedAnthropicMessage(
        out,
        'user',
        msg.toolResults.map((tr) => ({
          type: 'tool_result',
          tool_use_id: tr.id,
          content: JSON.stringify(tr.result ?? {}),
        }))
      );
    }
  }
  while (out.length > 0 && out[0].role !== 'user') {
    out.shift();
  }
  if (out.length === 0) {
    out.push({ role: 'user', content: [{ type: 'text', text: 'Continue.' }] });
  }
  return out;
}

export const anthropicProviderAdapter: ProviderAdapter = {
  async generate(ctx: ProviderInvokeContext): Promise<AdapterGenerationResult> {
    const startedAt = Date.now();
    const apiKey = resolveAnthropicApiKey(ctx.userId, ctx.apiKeyOverride);
    if (!apiKey) {
      throw new ProviderCallError({
        providerId: 'anthropic',
        modelId: ctx.modelId,
        code: 'auth_failed',
        retryable: false,
        message: 'ANTHROPIC_API_KEY is not configured on the server.',
      });
    }

    const messages = buildAnthropicMessages(ctx);
    const temperature =
      ctx.agentConfig.reasoningDepth === 'fast'
        ? 0.2
        : ctx.agentConfig.reasoningDepth === 'deep'
        ? 0.4
        : 0.3;

    const { signal, cleanup } = mergeAbortSignals(ctx.abortSignal, TIMEOUT_MS);
    try {
      const res = await fetch(ANTHROPIC_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: ctx.modelId,
          max_tokens: 4096,
          temperature,
          system: ctx.systemInstruction,
          messages,
          ...(ctx.supportsTools ? { tools: getAnthropicToolsSchema() } : {}),
        }),
        signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw normalizeProviderError(
          'anthropic',
          res.status,
          errText,
          res.headers.get('retry-after'),
          ctx.modelId
        );
      }

      const json = (await res.json()) as {
        usage?: { input_tokens?: number; output_tokens?: number };
        content?: {
          type: string;
          text?: string;
          id?: string;
          name?: string;
          input?: Record<string, unknown>;
        }[];
      };

      const textParts: string[] = [];
      const toolCalls: AgentToolCall[] = [];
      for (const block of json.content ?? []) {
        if (block.type === 'text' && block.text) textParts.push(block.text);
        if (block.type === 'tool_use' && block.name) {
          toolCalls.push({
            id: block.id || `ant_${Date.now()}_${toolCalls.length}`,
            name: block.name,
            args: block.input ?? {},
          });
        }
      }

      const replyText = textParts.join('\n');
      const inputTokens =
        json.usage?.input_tokens ?? Math.ceil(ctx.systemInstruction.length / 4);
      const outputTokens = json.usage?.output_tokens ?? Math.ceil(replyText.length / 4);

      return {
        replyText,
        toolCalls,
        inputTokens,
        outputTokens,
        estimatedCostUsd: Number((inputTokens * 0.000003 + outputTokens * 0.000015).toFixed(6)),
        latencyMs: Date.now() - startedAt,
        streamed: false,
      };
    } catch (err) {
      throw normalizeProviderError('anthropic', err, '', null, ctx.modelId);
    } finally {
      cleanup();
    }
  },

  async stream(
    ctx: ProviderInvokeContext,
    onDelta: (text: string) => void
  ): Promise<AdapterGenerationResult> {
    const startedAt = Date.now();
    const apiKey = resolveAnthropicApiKey(ctx.userId, ctx.apiKeyOverride);
    if (!apiKey) {
      throw new ProviderCallError({
        providerId: 'anthropic',
        modelId: ctx.modelId,
        code: 'auth_failed',
        retryable: false,
        message: 'ANTHROPIC_API_KEY is not configured on the server.',
      });
    }

    const messages = buildAnthropicMessages(ctx);
    const temperature =
      ctx.agentConfig.reasoningDepth === 'fast'
        ? 0.2
        : ctx.agentConfig.reasoningDepth === 'deep'
        ? 0.4
        : 0.3;

    const { signal, cleanup } = mergeAbortSignals(ctx.abortSignal, TIMEOUT_MS);
    try {
      const res = await fetch(ANTHROPIC_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: ctx.modelId,
          max_tokens: 4096,
          temperature,
          system: ctx.systemInstruction,
          messages,
          stream: true,
          ...(ctx.supportsTools ? { tools: getAnthropicToolsSchema() } : {}),
        }),
        signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw normalizeProviderError(
          'anthropic',
          res.status,
          errText,
          res.headers.get('retry-after'),
          ctx.modelId
        );
      }

      if (!res.body) {
        return await this.generate(ctx);
      }

      let replyText = '';
      let inputTokens = Math.ceil(ctx.systemInstruction.length / 4);
      let outputTokens = 0;
      const toolBlocks = new Map<number, { id: string; name: string; rawJson: string[] }>();

      await readSseLines(
        res.body,
        (payload) => {
          if (!payload) return;
          try {
            const ev = JSON.parse(payload) as {
              type?: string;
              index?: number;
              message?: { usage?: { input_tokens?: number } };
              usage?: { output_tokens?: number };
              content_block?: { type?: string; id?: string; name?: string };
              delta?: { type?: string; text?: string; partial_json?: string };
            };
            if (ev.type === 'message_start' && ev.message?.usage?.input_tokens) {
              inputTokens = ev.message.usage.input_tokens;
            } else if (ev.type === 'content_block_start' && ev.content_block?.type === 'tool_use') {
              const idx = typeof ev.index === 'number' ? ev.index : 0;
              toolBlocks.set(idx, {
                id: ev.content_block.id || `ant_${Date.now()}_${idx}`,
                name: ev.content_block.name || 'tool',
                rawJson: [],
              });
            } else if (ev.type === 'content_block_delta') {
              if (ev.delta?.type === 'text_delta' && ev.delta.text) {
                replyText += ev.delta.text;
                onDelta(ev.delta.text);
              } else if (ev.delta?.type === 'input_json_delta' && ev.delta.partial_json) {
                const idx = typeof ev.index === 'number' ? ev.index : 0;
                const block = toolBlocks.get(idx);
                if (block) block.rawJson.push(ev.delta.partial_json);
              }
            } else if (ev.type === 'message_delta' && ev.usage?.output_tokens) {
              outputTokens = ev.usage.output_tokens;
            }
          } catch {
            // Ignore non-JSON lines
          }
        },
        signal
      );

      if (outputTokens === 0) {
        outputTokens = Math.ceil(replyText.length / 4);
      }

      const toolCalls: AgentToolCall[] = [];
      for (const [, tb] of [...toolBlocks.entries()].sort((a, b) => a[0] - b[0])) {
        let args: Record<string, unknown> = {};
        const raw = tb.rawJson.join('').trim();
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') args = parsed as Record<string, unknown>;
          } catch {
            args = {};
          }
        }
        toolCalls.push({ id: tb.id, name: tb.name, args });
      }

      return {
        replyText,
        toolCalls,
        inputTokens,
        outputTokens,
        estimatedCostUsd: Number((inputTokens * 0.000003 + outputTokens * 0.000015).toFixed(6)),
        latencyMs: Date.now() - startedAt,
        streamed: true,
      };
    } catch (err) {
      throw normalizeProviderError('anthropic', err, '', null, ctx.modelId);
    } finally {
      cleanup();
    }
  },

  async healthCheck(ctx: { modelId: string; userId?: string; apiKeyOverride?: string }) {
    const startedAt = Date.now();
    const apiKey = resolveAnthropicApiKey(ctx.userId, ctx.apiKeyOverride);
    if (!apiKey) {
      return {
        ok: false,
        latencyMs: 0,
        message: 'ANTHROPIC_API_KEY is not configured on the server.',
        error: {
          providerId: 'anthropic' as const,
          code: 'auth_failed' as const,
          retryable: false,
          message: 'ANTHROPIC_API_KEY is not configured on the server.',
        },
      };
    }
    const { signal, cleanup } = mergeAbortSignals(undefined, 15_000);
    try {
      const res = await fetch(ANTHROPIC_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: ctx.modelId,
          max_tokens: 16,
          messages: [{ role: 'user', content: 'Reply strictly with OK.' }],
        }),
        signal,
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const normalized = normalizeProviderError(
          'anthropic',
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
        message: `Anthropic Claude (${ctx.modelId}) responded cleanly in ${latencyMs}ms.`,
      };
    } catch (err) {
      const normalized = normalizeProviderError('anthropic', err, '', null, ctx.modelId);
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        message: normalized.details.message,
        error: normalized.details,
      };
    } finally {
      cleanup();
    }
  },
};
