import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { Content, Part } from '@google/genai';
import {
  AGENT_PROVIDERS,
  getProviderDefinition,
} from '../src/lib/agentProviders.ts';
import type {
  AgentProviderId,
  AgentProviderStatus,
  AgentSettings,
} from '../src/lib/agentProviders.ts';
import {
  AGENT_FUNCTION_DECLARATIONS,
  buildAgentSystemInstruction,
  getAnthropicToolsSchema,
  getOpenAIToolsSchema,
} from './agentTools.ts';
import type { AgentToolCall } from './agentTools.ts';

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
}

export function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function getProvidersWithStatus(): AgentProviderStatus[] {
  return AGENT_PROVIDERS.map((provider) => ({
    ...provider,
    configured: Boolean(process.env[provider.envVar]?.trim()),
  }));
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
        contents.push(msg.geminiModelContent as Content);
      } else {
        contents.push({
          role: 'model',
          parts: [{ text: msg.text || '' }],
        });
      }
    } else if (msg.role === 'tool' && msg.toolResults && msg.toolResults.length > 0) {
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
    }
  }
  return contents;
}

async function runGeminiTurn(req: AgentChatRequest): Promise<AgentChatResponse> {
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
    false
  );
  const contents = buildGeminiContents(req.messages);

  const depth = req.agentConfig.reasoningDepth;
  const thinkingLevel =
    depth === 'fast'
      ? ThinkingLevel.LOW
      : depth === 'deep'
      ? ThinkingLevel.HIGH
      : ThinkingLevel.MEDIUM;

  const isGeminiSeries =
    model.startsWith('gemini-4') || model.startsWith('gemini-3');

  const config: Record<string, unknown> = {
    systemInstruction,
    tools: [{ functionDeclarations: AGENT_FUNCTION_DECLARATIONS }],
  };

  if (isGeminiSeries && model !== 'gemini-3.1-flash-lite') {
    config.thinkingConfig = { thinkingLevel };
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

  return {
    replyText: response.text ?? '',
    toolCalls,
    geminiModelContent: modelContent,
    providerUsed: 'gemini',
    modelUsed: model,
  };
}

async function runOpenAICompatibleTurn(req: AgentChatRequest): Promise<AgentChatResponse> {
  const provider = getProviderDefinition(req.provider);
  const apiKey = process.env[provider.envVar]?.trim();
  if (!apiKey) {
    throw new Error(
      `${provider.envVar} is not configured on the server. Add it in Settings > Secrets to use ${provider.name}.`
    );
  }
  if (!provider.baseUrl) {
    throw new Error(`Provider ${provider.name} is missing an endpoint URL.`);
  }

  const systemInstruction = buildAgentSystemInstruction(
    req.agentConfig,
    req.workspaceContext,
    false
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
          content: msg.text || '',
          tool_calls: msg.toolCalls.map((tc) => ({
            id: tc.id,
            type: 'function',
            function: {
              name: tc.name,
              arguments: JSON.stringify(tc.args ?? {}),
            },
          })),
        });
      } else {
        openAiMessages.push({ role: 'assistant', content: msg.text || '' });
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

  let res = await fetch(provider.baseUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(bodyWithTools),
  });

  // Some models (e.g. deepseek-r1 reasoning variants) reject `tools`; retry cleanly without `tools` if needed
  if (!res.ok && res.status === 400) {
    const errText = await res.text().catch(() => '');
    if (/tool|function/i.test(errText)) {
      res = await fetch(provider.baseUrl, {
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
      throw new Error(`${provider.name} API error (400): ${errText.slice(0, 300)}`);
    }
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `${provider.name} API error (${res.status}): ${errText.slice(0, 300) || res.statusText}`
    );
  }

  const json = (await res.json()) as {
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

  return {
    replyText: choiceMsg?.content ?? '',
    toolCalls,
    providerUsed: provider.id,
    modelUsed: resolvedModel,
  };
}

async function runAnthropicTurn(req: AgentChatRequest): Promise<AgentChatResponse> {
  const provider = getProviderDefinition('anthropic');
  const apiKey = process.env[provider.envVar]?.trim();
  if (!apiKey) {
    throw new Error(
      'ANTHROPIC_API_KEY is not configured on the server. Add it in Settings > Secrets to use Anthropic Claude.'
    );
  }

  const systemInstruction = buildAgentSystemInstruction(
    req.agentConfig,
    req.workspaceContext,
    false
  );

  const anthropicMessages: Record<string, unknown>[] = [];
  for (const msg of req.messages) {
    if (msg.role === 'user') {
      anthropicMessages.push({ role: 'user', content: buildTextWithAttachments(msg) });
    } else if (msg.role === 'assistant') {
      const blocks: Record<string, unknown>[] = [];
      if (msg.text) blocks.push({ type: 'text', text: msg.text });
      for (const tc of msg.toolCalls ?? []) {
        blocks.push({
          type: 'tool_use',
          id: tc.id,
          name: tc.name,
          input: tc.args ?? {},
        });
      }
      anthropicMessages.push({
        role: 'assistant',
        content: blocks.length > 0 ? blocks : [{ type: 'text', text: '' }],
      });
    } else if (msg.role === 'tool' && msg.toolResults) {
      anthropicMessages.push({
        role: 'user',
        content: msg.toolResults.map((tr) => ({
          type: 'tool_result',
          tool_use_id: tr.id,
          content: JSON.stringify(tr.result ?? {}),
        })),
      });
    }
  }

  const model = req.model || provider.models[0].id;
  const res = await fetch(provider.baseUrl!, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 4096,
      system: systemInstruction,
      messages: anthropicMessages,
      tools: getAnthropicToolsSchema(),
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Anthropic API error (${res.status}): ${errText.slice(0, 300)}`);
  }

  const json = (await res.json()) as {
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

  return {
    replyText: textParts.join('\n'),
    toolCalls,
    providerUsed: 'anthropic',
    modelUsed: model,
  };
}

export async function runAgentTurn(req: AgentChatRequest): Promise<AgentChatResponse> {
  const provider = getProviderDefinition(req.provider);
  if (provider.protocol === 'gemini') {
    return runGeminiTurn(req);
  }
  if (provider.protocol === 'anthropic') {
    return runAnthropicTurn(req);
  }
  return runOpenAICompatibleTurn(req);
}
