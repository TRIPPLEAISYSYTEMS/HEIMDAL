import type { AgentSettings } from '../../../src/lib/agentProviders.ts';
import type { AgentProviderId, ProviderError } from '../../../src/lib/ai/aiTypes.ts';
import type { AgentAttachmentInput, AgentChatMessageInput } from '../../agentService.ts';
import type { AgentToolCall } from '../../agentTools.ts';

export interface ProviderInvokeContext {
  providerId: AgentProviderId;
  modelId: string;
  systemInstruction: string;
  messages: AgentChatMessageInput[];
  agentConfig: AgentSettings;
  supportsTools: boolean;
  supportsVision: boolean;
  abortSignal?: AbortSignal;
  userId?: string;
  apiKeyOverride?: string;
  secondaryKeyOverride?: string;
  baseUrlOverride?: string;
  onStatus?: (status: string) => void;
}

export interface AdapterGenerationResult {
  replyText: string;
  toolCalls: AgentToolCall[];
  geminiModelContent?: unknown;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
  streamed: boolean;
}

export interface ProviderAdapter {
  generate(ctx: ProviderInvokeContext): Promise<AdapterGenerationResult>;
  stream(
    ctx: ProviderInvokeContext,
    onDelta: (text: string) => void
  ): Promise<AdapterGenerationResult>;
  healthCheck(ctx: {
    providerId: AgentProviderId;
    modelId: string;
    userId?: string;
    apiKeyOverride?: string;
    secondaryKeyOverride?: string;
    baseUrlOverride?: string;
  }): Promise<{ ok: boolean; latencyMs: number; message: string; error?: ProviderError }>;
}

export function buildTextWithAttachments(msg: AgentChatMessageInput): string {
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

export function messageHasImageAttachment(messages: AgentChatMessageInput[]): boolean {
  return messages.some((m) =>
    (m.attachments ?? []).some(
      (att: AgentAttachmentInput) =>
        Boolean(att.base64Data) && att.mimeType.toLowerCase().startsWith('image/')
    )
  );
}

export function mergeAbortSignals(
  externalSignal: AbortSignal | undefined,
  timeoutMs: number
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new DOMException('Request timed out', 'TimeoutError'));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason ?? new DOMException('Aborted', 'AbortError'));
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      onExternalAbort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    },
  };
}

export function createIdleAbortController(
  externalSignal: AbortSignal | undefined,
  initialTimeoutMs: number,
  idleTimeoutMs: number
): {
  signal: AbortSignal;
  markActivity: () => void;
  cleanup: () => void;
  didTimeout: () => boolean;
  getPhase: () => 'ttfb' | 'stream';
  getElapsedMs: () => number;
} {
  const controller = new AbortController();
  const startedAt = Date.now();
  let phase: 'ttfb' | 'stream' = 'ttfb';
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const schedule = (ms: number) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timedOut = true;
      const reasonMsg =
        phase === 'ttfb'
          ? `Timed out waiting for first token after ${Math.round(ms / 1000)}s`
          : `Stream stalled with no data for ${Math.round(ms / 1000)}s`;
      controller.abort(new DOMException(reasonMsg, 'TimeoutError'));
    }, ms);
  };

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason ?? new DOMException('Aborted', 'AbortError'));
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      onExternalAbort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  schedule(initialTimeoutMs);

  return {
    signal: controller.signal,
    markActivity: () => {
      if (controller.signal.aborted) return;
      phase = 'stream';
      schedule(idleTimeoutMs);
    },
    cleanup: () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      externalSignal?.removeEventListener('abort', onExternalAbort);
    },
    didTimeout: () => timedOut,
    getPhase: () => phase,
    getElapsedMs: () => Date.now() - startedAt,
  };
}

export async function readSseLines(
  body: ReadableStream<Uint8Array>,
  onEvent: (dataLine: string, eventName?: string) => void,
  abortSignal?: AbortSignal
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let currentEvent: string | undefined;

  try {
    while (true) {
      if (abortSignal?.aborted) {
        await reader.cancel().catch(() => {});
        break;
      }
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (!line.trim()) {
          currentEvent = undefined;
          continue;
        }
        if (line.startsWith('event:')) {
          currentEvent = line.slice(6).trim();
          continue;
        }
        if (line.startsWith('data:')) {
          const payload = line.slice(5).trim();
          onEvent(payload, currentEvent);
        }
      }
    }

    if (buffer.trim()) {
      for (const tail of buffer.split(/\r?\n/)) {
        if (tail.startsWith('data:')) {
          onEvent(tail.slice(5).trim(), currentEvent);
        }
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore already released lock
    }
  }
}

export async function readNdjsonLines(
  body: ReadableStream<Uint8Array>,
  onLine: (jsonText: string) => void,
  abortSignal?: AbortSignal
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      if (abortSignal?.aborted) {
        await reader.cancel().catch(() => {});
        break;
      }
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed) onLine(trimmed);
      }
    }
    if (buffer.trim()) {
      onLine(buffer.trim());
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore already released lock
    }
  }
}
