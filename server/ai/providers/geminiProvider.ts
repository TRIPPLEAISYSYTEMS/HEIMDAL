import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { Content, Part } from '@google/genai';
import { AGENT_FUNCTION_DECLARATIONS } from '../../agentTools.ts';
import type { AgentToolCall } from '../../agentTools.ts';
import type { AgentChatMessageInput } from '../../agentService.ts';
import { normalizeProviderError, ProviderCallError } from '../providerErrors.ts';
import { getUserProviderCredential } from '../userProviderCredentials.ts';
import {
  buildTextWithAttachments,
  type AdapterGenerationResult,
  type ProviderAdapter,
  type ProviderInvokeContext,
} from './adapterTypes.ts';

export const GEMINI_LIVE_MODEL = 'gemini-4-live';
export const GEMINI_TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';
export const GEMINI_TTS_MODEL = 'gemini-3.8-flash-lite-tts';

const PAID_OR_RESTRICTED_GEMINI_MODELS = new Set([
  'gemini-4-carbon',
  'gemini-4-neon',
  'gemini-4-argon',
]);

let cachedStandardKey = '';
let cachedStandardClient: GoogleGenAI | null = null;
let cachedLiveKey = '';
let cachedLiveClient: GoogleGenAI | null = null;
let cachedAudioKey = '';
let cachedAudioClient: GoogleGenAI | null = null;

export function createGeminiClient(
  userId?: string,
  apiKeyOverride?: string
): GoogleGenAI | null {
  const override = apiKeyOverride?.trim();
  if (override) {
    return new GoogleGenAI({
      apiKey: override,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  const userKey = getUserProviderCredential(userId, 'gemini')?.apiKey?.trim();
  if (userKey) {
    return new GoogleGenAI({
      apiKey: userKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) return null;
  if (cachedStandardClient && cachedStandardKey === apiKey) {
    return cachedStandardClient;
  }
  cachedStandardKey = apiKey;
  cachedStandardClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return cachedStandardClient;
}

export function createGeminiAudioClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) return null;
  if (cachedAudioClient && cachedAudioKey === apiKey) {
    return cachedAudioClient;
  }
  cachedAudioKey = apiKey;
  cachedAudioClient = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return cachedAudioClient;
}

export function createGeminiLiveClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) return null;
  if (cachedLiveClient && cachedLiveKey === apiKey) {
    return cachedLiveClient;
  }
  cachedLiveKey = apiKey;
  cachedLiveClient = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return cachedLiveClient;
}

function hasFunctionCallPart(content: Content | undefined): boolean {
  if (!content || content.role !== 'model' || !Array.isArray(content.parts)) return false;
  return content.parts.some((p) => Boolean(p && typeof p === 'object' && 'functionCall' in p));
}

export function buildGeminiContents(messages: AgentChatMessageInput[]): Content[] {
  const contents: Content[] = [];
  for (const msg of messages) {
    if (msg.role === 'user') {
      const parts: Part[] = [];
      for (const att of msg.attachments ?? []) {
        if (att.base64Data && att.mimeType) {
          parts.push({
            inlineData: {
              mimeType: att.mimeType,
              data: att.base64Data,
            },
          });
        }
      }
      parts.push({ text: buildTextWithAttachments(msg) });
      contents.push({ role: 'user', parts });
    } else if (msg.role === 'assistant') {
      if (msg.geminiModelContent && typeof msg.geminiModelContent === 'object') {
        const candidate = msg.geminiModelContent as Content;
        if (Array.isArray(candidate.parts) && candidate.parts.length > 0) {
          contents.push(candidate);
          continue;
        }
      }
      const parts: Part[] = [];
      if (msg.text?.trim()) {
        parts.push({ text: msg.text });
      }
      if (msg.toolCalls && msg.toolCalls.length > 0) {
        for (const tc of msg.toolCalls) {
          parts.push({
            functionCall: {
              id: tc.id,
              name: tc.name,
              args: tc.args ?? {},
            },
          });
        }
      }
      if (parts.length === 0) {
        parts.push({ text: 'Done.' });
      }
      contents.push({ role: 'model', parts });
    } else if (msg.role === 'tool' && msg.toolResults && msg.toolResults.length > 0) {
      const prev = contents[contents.length - 1];
      if (hasFunctionCallPart(prev)) {
        contents.push({
          role: 'user',
          parts: msg.toolResults.map((res) => ({
            functionResponse: {
              id: res.id,
              name: res.name,
              response: { result: res.result },
            },
          })),
        });
      } else {
        contents.push({
          role: 'user',
          parts: [
            {
              text: `[Prior Tool Execution Results]: ${JSON.stringify(msg.toolResults).slice(0, 12000)}`,
            },
          ],
        });
      }
    }
  }
  return contents;
}

function resolveSafeGeminiModel(requestedModel: string): string {
  const clean = requestedModel?.trim() || 'gemini-4-hydrogen';
  if (clean === 'gemini-3.1-flash-lite') {
    return 'gemini-3.5-flash-lite';
  }
  if (PAID_OR_RESTRICTED_GEMINI_MODELS.has(clean)) {
    return 'gemini-4-hydrogen';
  }
  return clean;
}

function buildGeminiConfig(ctx: ProviderInvokeContext, model: string): Record<string, unknown> {
  const depth = ctx.agentConfig.reasoningDepth;
  const thinkingLevel =
    depth === 'fast'
      ? ThinkingLevel.LOW
      : depth === 'deep'
      ? ThinkingLevel.HIGH
      : ThinkingLevel.MEDIUM;

  const isGeminiSeries = model.startsWith('gemini-4') || model.startsWith('gemini-3');
  const config: Record<string, unknown> = {
    systemInstruction: ctx.systemInstruction,
  };
  if (ctx.supportsTools) {
    config.tools = [{ functionDeclarations: AGENT_FUNCTION_DECLARATIONS }];
  }
  if (isGeminiSeries && model !== 'gemini-3.5-flash-lite' && model !== 'gemini-3.1-flash-lite') {
    config.thinkingConfig = { thinkingLevel };
  }
  return config;
}

export const geminiProviderAdapter: ProviderAdapter = {
  async generate(ctx: ProviderInvokeContext): Promise<AdapterGenerationResult> {
    const startedAt = Date.now();
    const ai = createGeminiClient(ctx.userId, ctx.apiKeyOverride);
    if (!ai) {
      throw new ProviderCallError({
        providerId: 'gemini',
        modelId: ctx.modelId,
        code: 'auth_failed',
        retryable: false,
        message: 'GEMINI_API_KEY is not configured. Plug in your Gemini API key in Model Library & API Keys.',
      });
    }

    const model = resolveSafeGeminiModel(ctx.modelId);
    const contents = buildGeminiContents(ctx.messages);
    const config = buildGeminiConfig(ctx, model);

    try {
      if (ctx.abortSignal?.aborted) {
        throw normalizeProviderError('gemini', new DOMException('Aborted', 'AbortError'), '', null, model);
      }
      const response = await ai.models.generateContent({
        model,
        contents,
        config,
      });

      const modelContent = response.candidates?.[0]?.content;
      const functionCalls = response.functionCalls ?? [];
      const toolCalls: AgentToolCall[] = functionCalls.map((fc, idx) => ({
        id: fc.id || `call_${Date.now()}_${idx}`,
        name: fc.name || 'unknown_tool',
        args: (fc.args && typeof fc.args === 'object' ? fc.args : {}) as Record<string, unknown>,
      }));

      const usageMeta = (
        response as { usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number } }
      ).usageMetadata;
      const inputTokens =
        usageMeta?.promptTokenCount ?? Math.ceil(ctx.systemInstruction.length / 4);
      const outputTokens =
        usageMeta?.candidatesTokenCount ?? Math.ceil((response.text ?? '').length / 4);

      return {
        replyText: response.text ?? '',
        toolCalls,
        geminiModelContent: modelContent,
        inputTokens,
        outputTokens,
        estimatedCostUsd: 0,
        latencyMs: Date.now() - startedAt,
        streamed: false,
      };
    } catch (err) {
      throw normalizeProviderError('gemini', err, '', null, model);
    }
  },

  async stream(
    ctx: ProviderInvokeContext,
    onDelta: (text: string) => void
  ): Promise<AdapterGenerationResult> {
    const startedAt = Date.now();
    const ai = createGeminiClient(ctx.userId, ctx.apiKeyOverride);
    if (!ai) {
      throw new ProviderCallError({
        providerId: 'gemini',
        modelId: ctx.modelId,
        code: 'auth_failed',
        retryable: false,
        message: 'GEMINI_API_KEY is not configured. Plug in your Gemini API key in Model Library & API Keys.',
      });
    }

    const model = resolveSafeGeminiModel(ctx.modelId);
    const contents = buildGeminiContents(ctx.messages);
    const config = buildGeminiConfig(ctx, model);

    try {
      const streamIter = await ai.models.generateContentStream({
        model,
        contents,
        config,
      });

      let fullText = '';
      const collectedParts: Part[] = [];
      const collectedToolCalls: AgentToolCall[] = [];
      let inputTokens = Math.ceil(ctx.systemInstruction.length / 4);
      let outputTokens = 0;

      for await (const chunk of streamIter) {
        if (ctx.abortSignal?.aborted) {
          throw normalizeProviderError('gemini', new DOMException('Aborted', 'AbortError'), '', null, model);
        }
        const chunkText = chunk.text ?? '';
        if (chunkText) {
          fullText += chunkText;
          onDelta(chunkText);
        }
        const candParts = chunk.candidates?.[0]?.content?.parts;
        if (Array.isArray(candParts)) {
          for (const p of candParts) {
            collectedParts.push(p);
          }
        }
        if (chunk.functionCalls && chunk.functionCalls.length > 0) {
          for (const fc of chunk.functionCalls) {
            collectedToolCalls.push({
              id: fc.id || `call_${Date.now()}_${collectedToolCalls.length}`,
              name: fc.name || 'unknown_tool',
              args: (fc.args && typeof fc.args === 'object' ? fc.args : {}) as Record<
                string,
                unknown
              >,
            });
          }
        }
        const usageMeta = (
          chunk as { usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number } }
        ).usageMetadata;
        if (usageMeta?.promptTokenCount) inputTokens = usageMeta.promptTokenCount;
        if (usageMeta?.candidatesTokenCount) outputTokens = usageMeta.candidatesTokenCount;
      }

      if (outputTokens === 0) {
        outputTokens = Math.ceil(fullText.length / 4);
      }

      const geminiModelContent: Content | undefined =
        collectedParts.length > 0 ? { role: 'model', parts: collectedParts } : undefined;

      return {
        replyText: fullText,
        toolCalls: collectedToolCalls,
        geminiModelContent,
        inputTokens,
        outputTokens,
        estimatedCostUsd: 0,
        latencyMs: Date.now() - startedAt,
        streamed: true,
      };
    } catch (err) {
      throw normalizeProviderError('gemini', err, '', null, model);
    }
  },

  async healthCheck(ctx: { modelId: string; userId?: string; apiKeyOverride?: string }) {
    const startedAt = Date.now();
    const ai = createGeminiClient(ctx.userId, ctx.apiKeyOverride);
    if (!ai) {
      return {
        ok: false,
        latencyMs: 0,
        message: 'GEMINI_API_KEY is not configured.',
        error: {
          providerId: 'gemini',
          code: 'auth_failed' as const,
          retryable: false,
          message: 'GEMINI_API_KEY is not configured.',
        },
      };
    }
    const model = resolveSafeGeminiModel(ctx.modelId);
    try {
      await ai.models.generateContent({
        model,
        contents: 'Reply strictly with OK.',
        config: { maxOutputTokens: 16 },
      });
      const latencyMs = Date.now() - startedAt;
      return {
        ok: true,
        latencyMs,
        message: `Google Gemini API (${model}) responded cleanly in ${latencyMs}ms.`,
      };
    } catch (err) {
      const normalized = normalizeProviderError('gemini', err, '', null, model);
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        message: normalized.details.message,
        error: normalized.details,
      };
    }
  },
};
