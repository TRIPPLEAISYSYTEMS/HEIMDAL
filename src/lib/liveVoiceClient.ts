export interface LiveVoiceController {
  startMic: (onPcmBase64: (b64: string) => void) => Promise<void>;
  stopMic: () => void;
  enqueuePcm24kBase64: (b64: string) => void;
  interruptPlayback: () => void;
  dispose: () => void;
}

function downsampleTo16k(input: Float32Array, sourceRate: number): Int16Array {
  if (sourceRate === 16000) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = sourceRate / 16000;
  const newLength = Math.max(1, Math.round(input.length / ratio));
  const out = new Int16Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < newLength) {
    const nextOffsetBuffer = Math.min(input.length, Math.round((offsetResult + 1) * ratio));
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer; i++) {
      accum += input[i];
      count += 1;
    }
    const sample = count > 0 ? accum / count : input[Math.min(offsetBuffer, input.length - 1)] || 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[offsetResult] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }
  return out;
}

function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToInt16(b64: string): Int16Array {
  const binary = atob(b64);
  const evenLen = binary.length & ~1;
  const bytes = new Uint8Array(evenLen);
  for (let i = 0; i < evenLen; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer);
}

function createAudioContextSafe(preferredSampleRate: number): AudioContext {
  try {
    return new AudioContext({ sampleRate: preferredSampleRate });
  } catch {
    return new AudioContext();
  }
}

export function createLiveVoiceController(
  onSpeakingChange?: (speaking: boolean) => void
): LiveVoiceController {
  let captureCtx: AudioContext | null = null;
  let micStream: MediaStream | null = null;
  let sourceNode: MediaStreamAudioSourceNode | null = null;
  let processorNode: ScriptProcessorNode | null = null;
  let sinkGain: GainNode | null = null;

  let playCtx: AudioContext | null = null;
  let nextStartTime = 0;
  const activeNodes = new Set<AudioBufferSourceNode>();

  const notifySpeaking = () => {
    onSpeakingChange?.(activeNodes.size > 0);
  };

  const ensurePlaybackContext = () => {
    if (!playCtx) {
      playCtx = createAudioContextSafe(24000);
      nextStartTime = playCtx.currentTime;
    }
    if (playCtx.state === 'suspended') {
      void playCtx.resume();
    }
    return playCtx;
  };

  const startMic = async (onPcmBase64: (b64: string) => void) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone access is not supported in this browser.');
    }

    ensurePlaybackContext();

    micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        sampleRate: 16000,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    captureCtx = createAudioContextSafe(16000);
    if (captureCtx.state === 'suspended') {
      await captureCtx.resume();
    }

    sourceNode = captureCtx.createMediaStreamSource(micStream);
    processorNode = captureCtx.createScriptProcessor(4096, 1, 1);
    sinkGain = captureCtx.createGain();
    sinkGain.gain.value = 0;

    const inputRate = captureCtx.sampleRate;
    processorNode.onaudioprocess = (event) => {
      const floatData = event.inputBuffer.getChannelData(0);
      const pcm16 = downsampleTo16k(floatData, inputRate);
      onPcmBase64(int16ToBase64(pcm16));
    };

    sourceNode.connect(processorNode);
    processorNode.connect(sinkGain);
    sinkGain.connect(captureCtx.destination);
  };

  const stopMic = () => {
    if (processorNode) {
      processorNode.onaudioprocess = null;
      try {
        processorNode.disconnect();
      } catch {
        // Ignore disconnect error
      }
      processorNode = null;
    }
    if (sourceNode) {
      try {
        sourceNode.disconnect();
      } catch {
        // Ignore
      }
      sourceNode = null;
    }
    if (sinkGain) {
      try {
        sinkGain.disconnect();
      } catch {
        // Ignore
      }
      sinkGain = null;
    }
    if (micStream) {
      for (const track of micStream.getTracks()) {
        track.stop();
      }
      micStream = null;
    }
    if (captureCtx) {
      void captureCtx.close().catch(() => {});
      captureCtx = null;
    }
  };

  const enqueuePcm24kBase64 = (b64: string) => {
    if (!b64) return;
    const ctx = ensurePlaybackContext();
    const int16 = base64ToInt16(b64);
    if (int16.length === 0) return;

    const float32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) {
      float32[i] = int16[i] / 0x8000;
    }

    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.015, nextStartTime);
    nextStartTime = startAt + buffer.duration;

    activeNodes.add(node);
    notifySpeaking();

    node.onended = () => {
      activeNodes.delete(node);
      notifySpeaking();
    };

    node.start(startAt);
  };

  const interruptPlayback = () => {
    for (const node of activeNodes) {
      try {
        node.stop();
      } catch {
        // Ignore already stopped
      }
    }
    activeNodes.clear();
    if (playCtx) {
      nextStartTime = playCtx.currentTime;
    }
    notifySpeaking();
  };

  const dispose = () => {
    stopMic();
    interruptPlayback();
    if (playCtx) {
      void playCtx.close().catch(() => {});
      playCtx = null;
    }
  };

  return {
    startMic,
    stopMic,
    enqueuePcm24kBase64,
    interruptPlayback,
    dispose,
  };
}

import { resolveAgentWsUrl, type AgentSettings } from './agentProviders';
import { requestLiveVoiceTicket } from './ai/aiApiClient';

export interface GeminiLiveVoiceOptions {
  apiBaseUrl?: string;
  onStatusChange?: (status: 'idle' | 'connecting' | 'connected' | 'error') => void;
  onTranscript?: (role: 'user' | 'assistant', text: string) => void;
  onError?: (message: string) => void;
  onToolCalls?: (
    calls: { id: string; name: string; args: Record<string, unknown> }[]
  ) => Promise<{ id: string; name: string; result: unknown }[]>;
}

export class GeminiLiveVoiceClient {
  private readonly opts: GeminiLiveVoiceOptions;
  private ws: WebSocket | null = null;
  private controller: LiveVoiceController | null = null;

  constructor(options: GeminiLiveVoiceOptions) {
    this.opts = options;
  }

  async connect(agentConfig: AgentSettings, workspaceContext: unknown): Promise<void> {
    this.disconnect();
    this.opts.onStatusChange?.('connecting');

    const controller = createLiveVoiceController();
    this.controller = controller;

    const baseApi = this.opts.apiBaseUrl ?? agentConfig.apiBaseUrl;
    let ticket = '';
    try {
      const issued = await requestLiveVoiceTicket(baseApi);
      ticket = issued.ticket;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Sign in with a verified HEIMDAL account to start Gemini Live Voice.';
      this.opts.onStatusChange?.('error');
      this.opts.onError?.(msg);
      return;
    }

    const wsUrl = resolveAgentWsUrl(
      `/api/agent/live?ticket=${encodeURIComponent(ticket)}`,
      baseApi
    );
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = async () => {
      ws.send(
        JSON.stringify({
          type: 'init',
          agentConfig,
          workspaceContext,
        })
      );
      try {
        await controller.startMic((b64) => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'audio', data: b64 }));
          }
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to start microphone';
        this.opts.onError?.(msg);
      }
    };

    ws.onmessage = async (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'ready') {
        this.opts.onStatusChange?.('connected');
      } else if (msg.type === 'audio' && typeof msg.data === 'string') {
        controller.enqueuePcm24kBase64(msg.data);
      } else if (msg.type === 'interrupted') {
        controller.interruptPlayback();
      } else if (msg.type === 'inputTranscript' && typeof msg.text === 'string') {
        this.opts.onTranscript?.('user', msg.text);
      } else if (msg.type === 'outputTranscript' && typeof msg.text === 'string') {
        this.opts.onTranscript?.('assistant', msg.text);
      } else if (msg.type === 'toolCalls' && Array.isArray(msg.calls) && this.opts.onToolCalls) {
        const responses = await this.opts.onToolCalls(
          msg.calls as { id: string; name: string; args: Record<string, unknown> }[]
        );
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'toolResponses', responses }));
        }
      } else if (msg.type === 'error' && typeof msg.message === 'string') {
        this.opts.onError?.(msg.message);
        this.opts.onStatusChange?.('error');
      } else if (msg.type === 'closed') {
        this.disconnect();
      }
    };

    ws.onerror = () => {
      this.opts.onError?.('Live voice connection error');
      this.opts.onStatusChange?.('error');
    };

    ws.onclose = () => {
      controller.dispose();
      this.opts.onStatusChange?.('idle');
    };
  }

  disconnect(): void {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
    if (this.controller) {
      this.controller.dispose();
      this.controller = null;
    }
    this.opts.onStatusChange?.('idle');
  }
}
