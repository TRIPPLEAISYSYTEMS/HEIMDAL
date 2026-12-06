import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { Content, Part } from '@google/genai';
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
import {
  AGENT_FUNCTION_DECLARATIONS,
  buildAgentSystemInstruction,
  getAnthropicToolsSchema,
  getOpenAIToolsSchema,
} from './agentTools.ts';
import type { AgentToolCall } from './agentTools.ts';
import {
  selectOrchestratedAgent,
  SPECIALIZED_AGENTS,
  validateExternalHttpUrl,
} from './orchestrator.ts';
import type { AgentId } from '../src/types/heimdalV2.ts';

export const GEMINI_LIVE_MODEL = 'gemini-4-live';
export const GEMINI_TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';
export const GEMINI_TTS_MODEL = 'gemini-3.8-flash-lite-tts';

const VALID_PROVIDER_IDS = new Set<AgentProviderId>(AGENT_PROVIDERS.map((p) => p.id));
const VALID_VOICE_NAMES = new Set<AgentVoiceName>(AGENT_VOICE_OPTIONS.map((v) => v.id));
const VALID_DEPTHS = new Set<AgentReasoningDepth>(['fast', 'balanced', 'deep']);
const ANTHROPIC_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const UPSTREAM_TIMEOUT_MS = 45_000;
const MODEL_ID_PATTERN = /^[a-zA-Z0-9._:/-]{1,160}$/;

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
  usage: {
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
    latencyMs: number;
  };
}

let cachedStandardKey = '';
let cachedStandardClient: GoogleGenAI | null = null;
let cachedLiveKey = '';
let cachedLiveClient: GoogleGenAI | null = null;

export function createGeminiClient(): GoogleGenAI | null {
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

export function getProvidersWithStatus(): AgentProviderStatus[] {
  return AGENT_PROVIDERS.map((provider) => {
    const configured =
      provider.id === 'custom'
        ? Boolean(process.env.CUSTOM_AI_BASE_URL?.trim() || process.env.OLLAMA_BASE_URL?.trim())
        : Boolean(process.env[provider.envVar]?.trim());
    return {
      ...provider,
      configured,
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

  const rawProvider = typeof body.provider === 'string' ? body.provider.trim() : '';
  const providerId: AgentProviderId = VALID_PROVIDER_IDS.has(rawProvider as AgentProviderId)
    ? (rawProvider as AgentProviderId)
    : DEFAULT_AGENT_SETTINGS.provider;
  if (rawProvider && !VALID_PROVIDER_IDS.has(rawProvider as AgentProviderId)) {
    return { ok: false, error: `Unsupported AI provider "${rawProvider}".` };
  }

  const providerDef = getProviderDefinition(providerId);
  const rawModel = typeof body.model === 'string' ? body.model.trim() : '';
  const model =
    rawModel && MODEL_ID_PATTERN.test(rawModel) ? rawModel : providerDef.models[0].id;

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

  const agentConfig: AgentSettings = {
    provider: providerId,
    model,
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
      agentId,
      agentConfig,
      workspaceContext: body.workspaceContext,
      messages,
    },
  };
}

function sanitizeUpstreamError(rawText: string): string {
  const cleaned = rawText
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 260);
}

function isTransientStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  maxAttempts = 3
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
      if (!isTransientStatus(response.status) || attempt === maxAttempts - 1) {
        return response;
      }
    } catch (err) {
      lastError = err;
      if (attempt === maxAttempts - 1) throw err;
    }
    await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt)));
  }
  throw lastError instanceof Error ? lastError : new Error('Upstream request failed.');
}

async function runGeminiWithRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const status =
        err && typeof err === 'object' && 'status' in err
          ? Number((err as { status?: unknown }).status)
          : 0;
      const transient =
        isTransientStatus(status) ||
        /\b(429|503|500|RESOURCE_EXHAUSTED|UNAVAILABLE|ETIMEDOUT|ECONNRESET)\b/i.test(msg);
      if (!transient || attempt === maxAttempts - 1) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt)));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Gemini request failed.');
}

function buildTextWithAttachments(msg: AgentChatMessageInput): string {
  const chunks: string[] = [];
  if (msg.text?.trim()) {
    chunks.push(msg.text.trim());
  }
  for (const att of msg.attachments ?? []) {
    if (att.textContent?.trim()) {
      chunks.push(
        `\n--- Uploaded Document: ${att.name} (${att.mimeType}) ---\n${att.textContent.slice(0, 32000)}\n--- End Document ---`
      );
    } else if (!att.base64Data) {
      chunks.push(`[Attached file: ${att.name} (${att.mimeType})]`);
    }
  }
  return chunks.join('\n').trim() || '(empty message)';
}

function hasFunctionCallPart(content: Content | undefined): boolean {
  if (!content || content.role !== 'model' || !Array.isArray(content.parts)) return false;
  return content.parts.some((p) => Boolean(p && typeof p === 'object' && 'functionCall' in p));
}

function buildGeminiContents(messages: AgentChatMessageInput[]): Content[] {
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
        // Orphan tool result after thread truncation or provider switch: serialize as plain context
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

async function runGeminiTurn(
  req: AgentChatRequest,
  agentUsed: AgentId,
  specializationNote: string,
  handoffReason?: string
): Promise<AgentChatResponse> {
  const startedAt = Date.now();
  const ai = createGeminiClient();
  if (!ai) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to enable Gemini.'
    );
  }

  const requestedModel = req.model || 'gemini-4-hydrogen';
  const model =
    requestedModel === 'gemini-4-carbon' ||
    requestedModel === 'gemini-4-neon' ||
    requestedModel === 'gemini-4-argon'
      ? 'gemini-4-hydrogen'
      : requestedModel;
  const systemInstruction = buildAgentSystemInstruction(
    req.agentConfig,
    req.workspaceContext,
    false,
    specializationNote
  );
  const contents = buildGeminiContents(req.messages);

  const depth = req.agentConfig.reasoningDepth;
  const thinkingLevel =
    depth === 'fast'
      ? ThinkingLevel.LOW
      : depth === 'deep'
      ? ThinkingLevel.HIGH
      : ThinkingLevel.MEDIUM;

  const isGeminiSeries = model.startsWith('gemini-4') || model.startsWith('gemini-3');

  const config: Record<string, unknown> = {
    systemInstruction,
    tools: [{ functionDeclarations: AGENT_FUNCTION_DECLARATIONS }],
  };

  if (isGeminiSeries && model !== 'gemini-3.1-flash-lite') {
    config.thinkingConfig = { thinkingLevel };
  }

  const response = await runGeminiWithRetry(() =>
    ai.models.generateContent({
      model,
      contents,
      config,
    })
  );

  const modelContent = response.candidates?.[0]?.content;
  const functionCalls = response.functionCalls ?? [];
  const toolCalls: AgentToolCall[] = functionCalls.map((fc, idx) => ({
    id: fc.id || `call_${Date.now()}_${idx}`,
    name: fc.name || 'unknown_tool',
    args: (fc.args && typeof fc.args === 'object' ? fc.args : {}) as Record<string, unknown>,
  }));

  const usageMeta = (response as { usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number } }).usageMetadata;
  const inputTokens = usageMeta?.promptTokenCount ?? Math.ceil(systemInstruction.length / 4);
  const outputTokens = usageMeta?.candidatesTokenCount ?? Math.ceil((response.text ?? '').length / 4);

  return {
    replyText: response.text ?? '',
    toolCalls,
    geminiModelContent: modelContent,
    providerUsed: 'gemini',
    modelUsed: model,
    agentUsed,
    handoffReason,
    usage: {
      inputTokens,
      outputTokens,
      estimatedCostUsd: Number(((inputTokens * 0.00000125) + (outputTokens * 0.000005)).toFixed(6)),
      latencyMs: Date.now() - startedAt,
    },
  };
}

async function runOpenAICompatibleTurn(
  req: AgentChatRequest,
  agentUsed: AgentId,
  specializationNote: string,
  handoffReason?: string
): Promise<AgentChatResponse> {
  const startedAt = Date.now();
  const provider = getProviderDefinition(req.provider);
  let targetUrl = provider.baseUrl ?? '';
  let apiKey = process.env[provider.envVar]?.trim() ?? '';

  if (provider.id === 'custom') {
    const rawBase =
      process.env.CUSTOM_AI_BASE_URL?.trim() || process.env.OLLAMA_BASE_URL?.trim() || '';
    if (!rawBase) {
      throw new Error(
        'CUSTOM_AI_BASE_URL or OLLAMA_BASE_URL is not configured on the server.'
      );
    }
    const allowLocal = process.env.ALLOW_LOCAL_AI === 'true' || Boolean(process.env.OLLAMA_BASE_URL?.trim());
    const urlCheck = validateExternalHttpUrl(rawBase, allowLocal);
    if (!urlCheck.ok || !urlCheck.url) {
      throw new Error(urlCheck.error || 'Custom AI base URL failed security validation.');
    }
    targetUrl = urlCheck.url.endsWith('/chat/completions')
      ? urlCheck.url
      : `${urlCheck.url.replace(/\/+$/, '')}/v1/chat/completions`;
    apiKey = process.env.CUSTOM_AI_API_KEY?.trim() || 'ollama';
  } else {
    if (!apiKey) {
      throw new Error(
        `${provider.envVar} is not configured on the server. Add it in Settings > Secrets to use ${provider.name}.`
      );
    }
    if (!targetUrl || !targetUrl.startsWith('https://')) {
      throw new Error(`Provider ${provider.name} does not have a valid HTTPS endpoint configured.`);
    }
  }

  const systemInstruction = buildAgentSystemInstruction(
    req.agentConfig,
    req.workspaceContext,
    false,
    specializationNote
  );

  const openAiMessages: Record<string, unknown>[] = [
    { role: 'system', content: systemInstruction },
  ];

  for (const msg of req.messages) {
    if (msg.role === 'user') {
      const imageAtts = (msg.attachments ?? []).filter(
        (a) => a.base64Data && a.mimeType.startsWith('image/') && provider.supportsFiles === 'vision'
      );
      const textBody = buildTextWithAttachments(msg);
      if (imageAtts.length > 0) {
        openAiMessages.push({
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
        openAiMessages.push({ role: 'user', content: textBody });
      }
    } else if (msg.role === 'assistant') {
      if (msg.toolCalls && msg.toolCalls.length > 0) {
        openAiMessages.push({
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
        openAiMessages.push({ role: 'assistant', content: msg.text });
      }
    } else if (msg.role === 'tool' && msg.toolResults) {
      for (const tr of msg.toolResults) {
        openAiMessages.push({
          role: 'tool',
          tool_call_id: tr.id,
          content: JSON.stringify(tr.result ?? {}),
        });
      }
    }
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };
  if (provider.id === 'openrouter') {
    headers['HTTP-Referer'] = 'https://heimdal.local';
    headers['X-Title'] = 'Heimdal Command Center';
  }

  const resolvedModel = req.model || provider.models[0].id;
  const temperature =
    req.agentConfig.reasoningDepth === 'fast'
      ? 0.2
      : req.agentConfig.reasoningDepth === 'deep'
      ? 0.4
      : 0.3;

  const bodyWithTools = {
    model: resolvedModel,
    messages: openAiMessages,
    tools: getOpenAIToolsSchema(),
    tool_choice: 'auto',
    temperature,
    max_tokens: 4096,
  };

  let res = await fetchWithRetry(targetUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(bodyWithTools),
  });

  // Some reasoning models (e.g. deepseek-r1) reject `tools`; retry cleanly without `tools` if needed
  if (!res.ok && res.status === 400) {
    const errText = await res.text().catch(() => '');
    if (/tool|function/i.test(errText)) {
      res = await fetchWithRetry(targetUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: resolvedModel,
          messages: openAiMessages,
          temperature,
          max_tokens: 4096,
        }),
      });
    } else {
      throw new Error(`${provider.name} API error (400): ${sanitizeUpstreamError(errText)}`);
    }
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `${provider.name} API error (${res.status}): ${sanitizeUpstreamError(errText) || res.statusText}`
    );
  }

  const json = (await res.json()) as {
    usage?: { prompt_tokens?: number; completion_tokens?: number };
    choices?: {
      message?: {
        content?: string | null;
        tool_calls?: {
          id?: string;
          function?: { name?: string; arguments?: unknown };
        }[];
      };
    }[];
  };

  const choiceMsg = json.choices?.[0]?.message;
  const rawCalls = choiceMsg?.tool_calls ?? [];
  const toolCalls: AgentToolCall[] = rawCalls.map((tc, idx) => {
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

  const replyText = typeof choiceMsg?.content === 'string' ? choiceMsg.content : '';
  const inputTokens = json.usage?.prompt_tokens ?? Math.ceil(systemInstruction.length / 4);
  const outputTokens = json.usage?.completion_tokens ?? Math.ceil(replyText.length / 4);

  return {
    replyText,
    toolCalls,
    providerUsed: provider.id,
    modelUsed: resolvedModel,
    agentUsed,
    handoffReason,
    usage: {
      inputTokens,
      outputTokens,
      estimatedCostUsd: Number(((inputTokens * 0.000001) + (outputTokens * 0.000003)).toFixed(6)),
      latencyMs: Date.now() - startedAt,
    },
  };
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

async function runAnthropicTurn(
  req: AgentChatRequest,
  agentUsed: AgentId,
  specializationNote: string,
  handoffReason?: string
): Promise<AgentChatResponse> {
  const startedAt = Date.now();
  const provider = getProviderDefinition('anthropic');
  const apiKey = process.env[provider.envVar]?.trim();
  if (!apiKey) {
    throw new Error(
      'ANTHROPIC_API_KEY is not configured on the server. Add it in Settings > Secrets to use Anthropic Claude.'
    );
  }
  if (!provider.baseUrl || !provider.baseUrl.startsWith('https://')) {
    throw new Error('Anthropic API URL is missing or insecure.');
  }

  const systemInstruction = buildAgentSystemInstruction(
    req.agentConfig,
    req.workspaceContext,
    false,
    specializationNote
  );

  const anthropicMessages: AnthropicMessage[] = [];
  for (const msg of req.messages) {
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
      pushMergedAnthropicMessage(anthropicMessages, 'user', blocks);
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
        pushMergedAnthropicMessage(anthropicMessages, 'assistant', blocks);
      }
    } else if (msg.role === 'tool' && msg.toolResults && msg.toolResults.length > 0) {
      pushMergedAnthropicMessage(
        anthropicMessages,
        'user',
        msg.toolResults.map((tr) => ({
          type: 'tool_result',
          tool_use_id: tr.id,
          content: JSON.stringify(tr.result ?? {}),
        }))
      );
    }
  }

  while (anthropicMessages.length > 0 && anthropicMessages[0].role !== 'user') {
    anthropicMessages.shift();
  }
  if (anthropicMessages.length === 0) {
    anthropicMessages.push({
      role: 'user',
      content: [{ type: 'text', text: 'Continue.' }],
    });
  }

  const model = req.model || provider.models[0].id;
  const temperature =
    req.agentConfig.reasoningDepth === 'fast'
      ? 0.2
      : req.agentConfig.reasoningDepth === 'deep'
      ? 0.4
      : 0.3;

  const res = await fetchWithRetry(provider.baseUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 4096,
      temperature,
      system: systemInstruction,
      messages: anthropicMessages,
      tools: getAnthropicToolsSchema(),
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Anthropic API error (${res.status}): ${sanitizeUpstreamError(errText)}`);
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
  const inputTokens = json.usage?.input_tokens ?? Math.ceil(systemInstruction.length / 4);
  const outputTokens = json.usage?.output_tokens ?? Math.ceil(replyText.length / 4);

  return {
    replyText,
    toolCalls,
    providerUsed: 'anthropic',
    modelUsed: model,
    agentUsed,
    handoffReason,
    usage: {
      inputTokens,
      outputTokens,
      estimatedCostUsd: Number(((inputTokens * 0.000003) + (outputTokens * 0.000015)).toFixed(6)),
      latencyMs: Date.now() - startedAt,
    },
  };
}

export async function runAgentTurn(req: AgentChatRequest): Promise<AgentChatResponse> {
  const lastUserMsg = [...req.messages].reverse().find((m) => m.role === 'user')?.text ?? '';
  const requestedAgent: AgentId = req.agentId ?? 'executive';
  const { routedAgentId, handoffReason } = selectOrchestratedAgent(requestedAgent, lastUserMsg);
  const spec = SPECIALIZED_AGENTS[routedAgentId];
  const specializationNote = `${spec.name}: ${spec.instructions}`;

  const provider = getProviderDefinition(req.provider);
  if (provider.protocol === 'gemini') {
    return runGeminiTurn(req, routedAgentId, specializationNote, handoffReason);
  }
  if (provider.protocol === 'anthropic') {
    return runAnthropicTurn(req, routedAgentId, specializationNote, handoffReason);
  }
  return runOpenAICompatibleTurn(req, routedAgentId, specializationNote, handoffReason);
}

export async function testProviderConnection(
  providerId: AgentProviderId,
  model?: string
): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  const start = Date.now();
  const status = getProvidersWithStatus().find((p) => p.id === providerId);
  if (!status?.configured) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      message: `${status?.envVar ?? 'API key'} is not configured on the server.`,
    };
  }
  try {
    const res = await runAgentTurn({
      provider: providerId,
      model: model || status.models[0].id,
      agentId: 'executive',
      agentConfig: { ...DEFAULT_AGENT_SETTINGS, provider: providerId, reasoningDepth: 'fast' },
      workspaceContext: { probe: true },
      messages: [{ id: 'probe', role: 'user', text: 'Reply strictly with OK.' }],
    });
    return {
      ok: true,
      latencyMs: res.usage.latencyMs,
      message: `${status.name} (${res.modelUsed}) responded cleanly in ${res.usage.latencyMs}ms.`,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      message: err instanceof Error ? err.message : 'Connection verification failed.',
    };
  }
}

export async function transcribeAudioWithGemini(
  base64Data: string,
  mimeType: string
): Promise<{ text: string }> {
  const ai = createGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured for transcription.');
  }
  const response = await ai.models.generateContent({
    model: GEMINI_TRANSCRIBE_MODEL,
    contents: [
      {
        role: 'user',
        parts: [
          { inlineData: { data: base64Data, mimeType } },
          { text: 'Transcribe this audio accurately. Return only the spoken text.' },
        ],
      },
    ],
  });
  return { text: (response.text ?? '').trim() };
}

export async function synthesizeSpeechWithGemini(
  text: string,
  voiceName: AgentVoiceName = 'Zephyr'
): Promise<{ audioBase64: string; mimeType: string }> {
  const ai = createGeminiLiveClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured for speech synthesis.');
  }
  const response = await ai.models.generateContent({
    model: GEMINI_TTS_MODEL,
    contents: text.slice(0, 1800),
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName },
        },
      },
    },
  });
  const part = response.candidates?.[0]?.content?.parts?.[0] as
    | { inlineData?: { data?: string; mimeType?: string } }
    | undefined;
  const audioBase64 = part?.inlineData?.data ?? '';
  if (!audioBase64) {
    throw new Error('TTS model returned no audio data.');
  }
  return {
    audioBase64,
    mimeType: part?.inlineData?.mimeType || 'audio/pcm;rate=24000',
  };
}
