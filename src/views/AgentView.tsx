import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Bot,
  CheckCircle2,
  FileText,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  Send,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
  AlertCircle,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useAuth } from '../context/AuthContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  DEFAULT_AGENT_SETTINGS,
  getProviderDefinition,
  resolveAgentApiUrl,
  resolveAgentWsUrl,
  type AgentProviderId,
  type AgentProviderStatus,
  type AgentReasoningDepth,
} from '../lib/agentProviders';
import {
  buildWorkspaceSnapshot,
  executeAgentToolCalls,
  type ExecutedAgentAction,
  type ToolCallPayload,
} from '../lib/agentExecutor';
import {
  type AgentUiMessage,
  fetchSupabaseAgentMessages,
  hasPendingAgentMessages,
  loadLocalAgentMessages,
  saveLocalAgentMessages,
  subscribeSupabaseAgentMessages,
  upsertSupabaseAgentMessages,
} from '../lib/agentChatSync';
import { createLiveVoiceController, type LiveVoiceController } from '../lib/liveVoiceClient';
import { createId } from '../lib/id';
import type { DomainRoute } from '../types/neuralTrack';

interface ClientAttachmentPayload {
  name: string;
  mimeType: string;
  textContent?: string;
  base64Data?: string;
}

interface PendingUpload {
  id: string;
  file: File;
  name: string;
  mimeType: string;
  sizeBytes: number;
  textContent?: string;
  base64Data?: string;
}

interface AgentApiMessage {
  id: string;
  role: 'user' | 'assistant' | 'tool';
  text: string;
  attachments?: ClientAttachmentPayload[];
  geminiModelContent?: unknown;
  toolCalls?: ToolCallPayload[];
  toolResults?: { id: string; name: string; result: unknown }[];
}

interface LiveTranscriptEntry {
  id: string;
  speaker: 'you' | 'agent' | 'system';
  text: string;
  actions?: ExecutedAgentAction[];
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string };
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

const ROUTE_LABELS: Record<DomainRoute, string> = {
  'command-center': 'Command Center',
  school: 'Academic Units',
  ventures: 'Ventures',
  clients: 'Clients Pipeline',
  wellness: 'Personal Wellness',
  waitlist: 'Idea/Project Waitlist',
  history: 'Work & Trophies',
  'calendar-tasks': 'Calendar & Tasks',
  agent: 'AI Agent',
};

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'json',
  'log',
  'eml',
  'yaml',
  'yml',
  'xml',
  'html',
  'ts',
  'tsx',
  'js',
  'jsx',
  'py',
]);

function isTextLikeFile(file: File): boolean {
  if (file.type.startsWith('text/') || file.type === 'application/json') return true;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return TEXT_EXTENSIONS.has(ext);
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function buildApiHistoryFromUi(messages: AgentUiMessage[]): AgentApiMessage[] {
  return messages
    .filter((m) => !m.isError && m.text.trim().length > 0)
    .slice(-14)
    .map((m) => ({
      id: m.id,
      role: m.role,
      text: m.text,
    }));
}

export const AgentView: React.FC = () => {
  const workspace = useWorkspace();
  const { state, setActiveRoute, setSettingsOpen, updateSettings, pushToast } = workspace;
  const { user, emailVerified, authReady } = useAuth();
  const isOnline = useOnlineStatus();
  const userUid = user?.uid ?? null;

  const agentSettings = state.settings.agent ?? DEFAULT_AGENT_SETTINGS;
  const activeProviderDef = getProviderDefinition(agentSettings.provider);

  const [providersStatus, setProvidersStatus] = useState<AgentProviderStatus[]>([]);
  const [statusLoading, setStatusLoading] = useState(true);
  const [serverReachable, setServerReachable] = useState<'unknown' | 'ready' | 'unreachable'>('unknown');

  const [uiMessages, setUiMessages] = useState<AgentUiMessage[]>(() =>
    loadLocalAgentMessages(userUid)
  );
  const apiHistoryRef = useRef<AgentApiMessage[]>(buildApiHistoryFromUi(uiMessages));
  const uiMessagesRef = useRef(uiMessages);
  uiMessagesRef.current = uiMessages;
  const applyingRemoteChatRef = useRef(false);
  const cloudChatHydratedRef = useRef(false);
  const lastSyncedChatJsonRef = useRef<string>('');
  const syncChatUidRef = useRef<string | null | undefined>(undefined);
  const chatSyncTimerRef = useRef<number | null>(null);

  const [inputText, setInputText] = useState('');
  const [pendingUploads, setPendingUploads] = useState<PendingUpload[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [runStatusText, setRunStatusText] = useState('');

  // Live Voice & Speech Command State
  const [voiceState, setVoiceState] = useState<'idle' | 'connecting' | 'live' | 'listening' | 'error'>('idle');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [agentSpeaking, setAgentSpeaking] = useState(false);
  const [voiceSpeakBack, setVoiceSpeakBack] = useState(true);
  const [speechInterim, setSpeechInterim] = useState('');
  const [liveTranscripts, setLiveTranscripts] = useState<LiveTranscriptEntry[]>([]);
  const [liveSidePrompt, setLiveSidePrompt] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const voiceControllerRef = useRef<LiveVoiceController | null>(null);
  const speechRecRef = useRef<SpeechRecognitionLike | null>(null);
  const voiceSpeakBackRef = useRef(voiceSpeakBack);
  voiceSpeakBackRef.current = voiceSpeakBack;
  const autoSwitchedRef = useRef(false);
  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;
  const agentSettingsRef = useRef(agentSettings);
  agentSettingsRef.current = agentSettings;

  const fileInputRef = useRef<HTMLInputElement>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);

  const refreshProviders = useCallback(async () => {
    try {
      setStatusLoading(true);
      const url = resolveAgentApiUrl('/api/agent/providers', agentSettingsRef.current.apiBaseUrl);
      const res = await fetch(url);
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = (await res.json()) as { providers?: AgentProviderStatus[] };
        if (Array.isArray(data.providers)) {
          setProvidersStatus(data.providers);
          setServerReachable('ready');

          if (!autoSwitchedRef.current) {
            autoSwitchedRef.current = true;
            const current = agentSettingsRef.current;
            const curStatus = data.providers.find((p) => p.id === current.provider);
            const nvidiaStatus = data.providers.find((p) => p.id === 'nvidia');
            if (!curStatus?.configured && nvidiaStatus?.configured && current.provider !== 'nvidia') {
              workspaceRef.current.updateSettings({
                agent: {
                  ...current,
                  provider: 'nvidia',
                  model: nvidiaStatus.models[0]?.id || 'meta/llama-3.3-70b-instruct',
                },
              });
            }
          }
          return;
        }
      }
      setServerReachable('unreachable');
    } catch {
      setServerReachable('unreachable');
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshProviders();
  }, [refreshProviders, state.settingsOpen, agentSettings.apiBaseUrl]);

  // Hydrate & realtime-sync agent conversation thread from Supabase per user
  useEffect(() => {
    if (!authReady) return;

    if (!userUid || !emailVerified) {
      cloudChatHydratedRef.current = false;
      lastSyncedChatJsonRef.current = '';
      const localMsgs = loadLocalAgentMessages(userUid);
      applyingRemoteChatRef.current = true;
      setUiMessages(localMsgs);
      apiHistoryRef.current = buildApiHistoryFromUi(localMsgs);
      return;
    }

    let cancelled = false;
    cloudChatHydratedRef.current = false;
    const localMsgs = loadLocalAgentMessages(userUid);
    if (localMsgs.length > 0) {
      applyingRemoteChatRef.current = true;
      setUiMessages(localMsgs);
      apiHistoryRef.current = buildApiHistoryFromUi(localMsgs);
    }

    const userProfile = {
      email: user?.email,
      displayName: user?.displayName,
      photoURL: user?.photoURL,
    };

    const hydrate = async () => {
      if (hasPendingAgentMessages(userUid)) {
        const synced = await upsertSupabaseAgentMessages(userUid, localMsgs, userProfile);
        if (!cancelled) {
          cloudChatHydratedRef.current = true;
          if (synced) {
            lastSyncedChatJsonRef.current = JSON.stringify(localMsgs);
            saveLocalAgentMessages(userUid, localMsgs, false);
          }
        }
        return;
      }

      const remote = await fetchSupabaseAgentMessages(userUid);
      if (cancelled) return;

      if (remote.ok && remote.messages !== null) {
        const serializedRemote = JSON.stringify(remote.messages);
        lastSyncedChatJsonRef.current = serializedRemote;
        saveLocalAgentMessages(userUid, remote.messages, false);
        if (serializedRemote !== JSON.stringify(uiMessagesRef.current)) {
          applyingRemoteChatRef.current = true;
          setUiMessages(remote.messages);
        }
        apiHistoryRef.current = buildApiHistoryFromUi(remote.messages);
        cloudChatHydratedRef.current = true;
      } else if (remote.ok && remote.messages === null) {
        if (localMsgs.length > 0) {
          const seeded = await upsertSupabaseAgentMessages(userUid, localMsgs, userProfile);
          if (!cancelled && seeded) {
            lastSyncedChatJsonRef.current = JSON.stringify(localMsgs);
            saveLocalAgentMessages(userUid, localMsgs, false);
          }
        } else {
          lastSyncedChatJsonRef.current = '[]';
        }
        if (!cancelled) {
          cloudChatHydratedRef.current = true;
        }
      }
    };

    void hydrate();

    const unsubscribe = subscribeSupabaseAgentMessages(userUid, (remoteMsgs) => {
      if (cancelled) return;
      const serialized = JSON.stringify(remoteMsgs);
      if (serialized === lastSyncedChatJsonRef.current) return;
      lastSyncedChatJsonRef.current = serialized;
      saveLocalAgentMessages(userUid, remoteMsgs, false);
      applyingRemoteChatRef.current = true;
      setUiMessages(remoteMsgs);
      apiHistoryRef.current = buildApiHistoryFromUi(remoteMsgs);
      cloudChatHydratedRef.current = true;
    });

    return () => {
      cancelled = true;
      unsubscribe();
      if (chatSyncTimerRef.current !== null) {
        window.clearTimeout(chatSyncTimerRef.current);
        chatSyncTimerRef.current = null;
      }
    };
  }, [authReady, emailVerified, user?.displayName, user?.email, user?.photoURL, userUid]);

  // Persist agent messages locally and debounce upsert to Supabase
  useEffect(() => {
    if (!authReady) return;

    if (applyingRemoteChatRef.current) {
      applyingRemoteChatRef.current = false;
      return;
    }

    if (syncChatUidRef.current !== userUid) {
      syncChatUidRef.current = userUid;
      return;
    }

    const serialized = JSON.stringify(uiMessages);
    if (!userUid || !emailVerified) {
      saveLocalAgentMessages(userUid, uiMessages, uiMessages.length > 0);
      return;
    }

    if (serialized === lastSyncedChatJsonRef.current && !hasPendingAgentMessages(userUid)) {
      return;
    }

    saveLocalAgentMessages(userUid, uiMessages, true);

    if (!isOnline || !cloudChatHydratedRef.current) {
      return;
    }

    if (chatSyncTimerRef.current !== null) {
      window.clearTimeout(chatSyncTimerRef.current);
    }

    const uid = userUid;
    const snapshot = uiMessages;
    const userProfile = {
      email: user?.email,
      displayName: user?.displayName,
      photoURL: user?.photoURL,
    };

    chatSyncTimerRef.current = window.setTimeout(async () => {
      chatSyncTimerRef.current = null;
      const synced = await upsertSupabaseAgentMessages(uid, snapshot, userProfile);
      if (synced) {
        lastSyncedChatJsonRef.current = JSON.stringify(snapshot);
        saveLocalAgentMessages(uid, snapshot, false);
      }
    }, 450);

    return () => {
      if (chatSyncTimerRef.current !== null) {
        window.clearTimeout(chatSyncTimerRef.current);
        chatSyncTimerRef.current = null;
      }
    };
  }, [authReady, emailVerified, isOnline, uiMessages, user?.displayName, user?.email, user?.photoURL, userUid]);

  // Flush any pending agent messages when browser reconnects
  useEffect(() => {
    if (!authReady || !userUid || !emailVerified || !isOnline) return;
    if (!hasPendingAgentMessages(userUid)) return;
    const snapshot = uiMessagesRef.current;
    void upsertSupabaseAgentMessages(userUid, snapshot, {
      email: user?.email,
      displayName: user?.displayName,
      photoURL: user?.photoURL,
    }).then((synced) => {
      if (synced) {
        lastSyncedChatJsonRef.current = JSON.stringify(snapshot);
        saveLocalAgentMessages(userUid, snapshot, false);
      }
    });
  }, [authReady, emailVerified, isOnline, user?.displayName, user?.email, user?.photoURL, userUid]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [uiMessages, isRunning, liveTranscripts.length]);

  const activeProviderStatus = useMemo(
    () => providersStatus.find((p) => p.id === agentSettings.provider),
    [providersStatus, agentSettings.provider]
  );

  const geminiStatus = useMemo(
    () => providersStatus.find((p) => p.id === 'gemini'),
    [providersStatus]
  );

  const stopLiveVoice = useCallback(() => {
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // Ignore speech recognition stop errors
      }
      speechRecRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore TTS cancel errors
      }
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore close errors
      }
      wsRef.current = null;
    }
    if (voiceControllerRef.current) {
      voiceControllerRef.current.dispose();
      voiceControllerRef.current = null;
    }
    setSpeechInterim('');
    setAgentSpeaking(false);
    setVoiceState('idle');
  }, []);

  useEffect(() => {
    return () => {
      stopLiveVoice();
    };
  }, [stopLiveVoice]);

  const speakResponse = useCallback((text: string) => {
    if (!voiceSpeakBackRef.current || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    const cleaned = text.replace(/[*_`#]/g, '').trim();
    if (!cleaned) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(cleaned.slice(0, 600));
      utterance.rate = 1.04;
      utterance.onstart = () => setAgentSpeaking(true);
      utterance.onend = () => setAgentSpeaking(false);
      utterance.onerror = () => setAgentSpeaking(false);
      window.speechSynthesis.speak(utterance);
    } catch {
      setAgentSpeaking(false);
    }
  }, []);

  const appendLiveTranscript = useCallback(
    (speaker: LiveTranscriptEntry['speaker'], chunk: string, actions?: ExecutedAgentAction[]) => {
      const trimmed = chunk;
      if (!trimmed && (!actions || actions.length === 0)) return;
      setLiveTranscripts((prev) => {
        if (
          !actions &&
          prev.length > 0 &&
          prev[prev.length - 1].speaker === speaker &&
          !prev[prev.length - 1].actions
        ) {
          const updated = [...prev];
          updated[updated.length - 1] = {
            ...updated[updated.length - 1],
            text: `${updated[updated.length - 1].text}${trimmed}`,
          };
          return updated.slice(-24);
        }
        return [
          ...prev,
          {
            id: createId('vt'),
            speaker,
            text: trimmed.trim(),
            actions,
          },
        ].slice(-24);
      });
    },
    []
  );

  const startLiveVoice = async () => {
    if (voiceState === 'connecting' || voiceState === 'live' || voiceState === 'listening') {
      stopLiveVoice();
      return;
    }

    setVoiceError(null);

    // Use Web Speech Voice Commands -> Active Provider (NVIDIA NIM / etc.) whenever not on configured Gemini Live
    const useGeminiLive =
      agentSettingsRef.current.provider === 'gemini' && Boolean(geminiStatus?.configured);

    if (!useGeminiLive) {
      const win = window as unknown as {
        SpeechRecognition?: SpeechRecognitionCtor;
        webkitSpeechRecognition?: SpeechRecognitionCtor;
      };
      const RecognitionCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (!RecognitionCtor) {
        setVoiceError(
          'Browser Speech Recognition is unavailable here. Use Chrome/Edge for hands-free voice commands with NVIDIA, or type directly below.'
        );
        setVoiceState('error');
        return;
      }

      const rec = new RecognitionCtor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-US';
      speechRecRef.current = rec;
      setVoiceState('listening');
      setSpeechInterim('');

      rec.onresult = (event) => {
        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const piece = res[0]?.transcript ?? '';
          if (res.isFinal) {
            finalText += `${piece} `;
          } else {
            interim += piece;
          }
        }
        setSpeechInterim(interim.trim());
        const spoken = finalText.trim();
        if (spoken) {
          setSpeechInterim('');
          void handleSend(spoken, true);
        }
      };

      rec.onerror = (ev) => {
        if (ev.error === 'no-speech' || ev.error === 'aborted') return;
        setVoiceError(`Voice recognition error: ${ev.error || 'microphone unavailable'}`);
        setVoiceState('error');
        speechRecRef.current = null;
      };

      rec.onend = () => {
        if (speechRecRef.current === rec) {
          speechRecRef.current = null;
          setSpeechInterim('');
          setVoiceState((prev) => (prev === 'error' ? 'error' : 'idle'));
        }
      };

      try {
        rec.start();
      } catch (err) {
        setVoiceError(
          err instanceof Error ? err.message : 'Unable to start microphone voice recognition.'
        );
        setVoiceState('error');
        speechRecRef.current = null;
      }
      return;
    }

    setVoiceState('connecting');
    setLiveTranscripts([]);

    const controller = createLiveVoiceController((speaking) => {
      setAgentSpeaking(speaking);
    });
    voiceControllerRef.current = controller;

    const wsUrl = resolveAgentWsUrl('/api/agent/live', agentSettingsRef.current.apiBaseUrl);
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = async () => {
      try {
        const snapshot = buildWorkspaceSnapshot(workspaceRef.current.getLatestState());
        ws.send(
          JSON.stringify({
            type: 'init',
            agentConfig: agentSettingsRef.current,
            workspaceContext: snapshot,
          })
        );
        await controller.startMic((b64) => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'audio', data: b64 }));
          }
        });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to access microphone. Check browser mic permissions.';
        setVoiceError(msg);
        setVoiceState('error');
        stopLiveVoice();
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
        setVoiceState('live');
        appendLiveTranscript(
          'system',
          `Live voice active (${String(msg.voiceName || agentSettingsRef.current.voiceName)} · ${String(msg.model || 'gemini-3.8-live')}). Speak commands anytime.`
        );
        return;
      }

      if (msg.type === 'inputTranscript' && typeof msg.text === 'string') {
        appendLiveTranscript('you', msg.text);
        return;
      }

      if (msg.type === 'outputTranscript' && typeof msg.text === 'string') {
        appendLiveTranscript('agent', msg.text);
        return;
      }

      if (msg.type === 'audio' && typeof msg.data === 'string') {
        controller.enqueuePcm24kBase64(msg.data);
        return;
      }

      if (msg.type === 'interrupted') {
        controller.interruptPlayback();
        return;
      }

      if (msg.type === 'toolCalls' && Array.isArray(msg.calls)) {
        const calls = msg.calls as ToolCallPayload[];
        const executed = await executeAgentToolCalls(calls, workspaceRef.current, []);
        appendLiveTranscript(
          'system',
          executed.map((a) => a.summary).join(' · '),
          executed
        );
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'toolResponses',
              responses: executed.map((a) => ({
                id: a.id,
                name: a.name,
                result: a.result,
              })),
            })
          );
        }
        return;
      }

      if (msg.type === 'error') {
        const errText = String(msg.message || 'Live voice error');
        setVoiceError(errText);
        setVoiceState('error');
        stopLiveVoice();
        return;
      }

      if (msg.type === 'closed') {
        stopLiveVoice();
      }
    };

    ws.onerror = () => {
      setVoiceError('WebSocket connection to /api/agent/live failed.');
      setVoiceState('error');
      stopLiveVoice();
    };

    ws.onclose = () => {
      if (wsRef.current === ws) {
        wsRef.current = null;
        controller.dispose();
        voiceControllerRef.current = null;
        setAgentSpeaking(false);
        setVoiceState((prev) => (prev === 'error' ? 'error' : 'idle'));
      }
    };
  };

  const sendLiveSidePrompt = (e: React.FormEvent) => {
    e.preventDefault();
    const txt = liveSidePrompt.trim();
    if (!txt || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ type: 'text', text: txt }));
    appendLiveTranscript('you', txt);
    setLiveSidePrompt('');
  };

  const ingestFiles = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList).slice(0, 6);
    const parsed: PendingUpload[] = [];

    for (const file of incoming) {
      if (file.size > 15 * 1024 * 1024) {
        pushToast(`Skipped ${file.name}: file exceeds 15 MB limit.`, 'warning');
        continue;
      }
      const mimeType = file.type || 'application/octet-stream';
      let textContent: string | undefined;
      let base64Data: string | undefined;

      if (isTextLikeFile(file)) {
        textContent = await file.text();
      } else {
        base64Data = await fileToBase64(file);
      }

      parsed.push({
        id: createId('up'),
        file,
        name: file.name,
        mimeType,
        sizeBytes: file.size,
        textContent,
        base64Data,
      });
    }

    if (parsed.length > 0) {
      setPendingUploads((prev) => [...prev, ...parsed].slice(0, 8));
    }
  };

  const handleSend = async (overridePrompt?: string, speakReply = false) => {
    const text = (overridePrompt ?? inputText).trim();
    const filesSnapshot = [...pendingUploads];
    if ((!text && filesSnapshot.length === 0) || isRunning) return;

    const userDisplayText =
      text ||
      `Analyze attached ${filesSnapshot.map((f) => f.name).join(', ')} and update my workspace records accordingly.`;

    const userUiId = createId('msg');
    const userUiMsg: AgentUiMessage = {
      id: userUiId,
      role: 'user',
      text: userDisplayText,
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      attachmentNames: filesSnapshot.map((f) => f.name),
    };

    const userApiMsg: AgentApiMessage = {
      id: userUiId,
      role: 'user',
      text: userDisplayText,
      attachments: filesSnapshot.map((f) => ({
        name: f.name,
        mimeType: f.mimeType,
        textContent: f.textContent,
        base64Data: f.base64Data,
      })),
    };

    setUiMessages((prev) => [...prev, userUiMsg]);
    if (!overridePrompt) setInputText('');
    setPendingUploads([]);
    setIsRunning(true);
    setRunStatusText(`Routing to ${activeProviderDef.name}...`);

    const threadHistory: AgentApiMessage[] = [...apiHistoryRef.current, userApiMsg];
    const allExecutedActions: ExecutedAgentAction[] = [];
    const rawFiles = filesSnapshot.map((u) => u.file);

    try {
      let finalReplyText = '';
      let providerUsed: AgentProviderId = agentSettings.provider;
      let modelUsed = agentSettings.model;

      for (let round = 0; round < 6; round++) {
        const snapshot = buildWorkspaceSnapshot(workspace.getLatestState());
        const chatUrl = resolveAgentApiUrl('/api/agent/chat', agentSettings.apiBaseUrl);
        const res = await fetch(chatUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider: agentSettings.provider,
            model: agentSettings.model,
            agentConfig: agentSettings,
            workspaceContext: snapshot,
            messages: threadHistory.slice(-18),
          }),
        });

        const payload = (await res.json().catch(() => ({}))) as {
          error?: string;
          replyText?: string;
          toolCalls?: ToolCallPayload[];
          geminiModelContent?: unknown;
          providerUsed?: AgentProviderId;
          modelUsed?: string;
        };

        if (!res.ok) {
          throw new Error(payload.error || `Agent endpoint failed (${res.status}).`);
        }

        providerUsed = payload.providerUsed ?? agentSettings.provider;
        modelUsed = payload.modelUsed ?? agentSettings.model;

        const toolCalls = Array.isArray(payload.toolCalls) ? payload.toolCalls : [];
        const assistantTurnMsg: AgentApiMessage = {
          id: createId('asst'),
          role: 'assistant',
          text: payload.replyText ?? '',
          geminiModelContent: payload.geminiModelContent,
          toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
        };
        threadHistory.push(assistantTurnMsg);

        if (toolCalls.length === 0) {
          finalReplyText = payload.replyText?.trim() || 'Done.';
          break;
        }

        setRunStatusText(`Executing ${toolCalls.length} workspace action${toolCalls.length > 1 ? 's' : ''}...`);
        const executed = await executeAgentToolCalls(toolCalls, workspace, rawFiles);
        allExecutedActions.push(...executed);

        threadHistory.push({
          id: createId('tool'),
          role: 'tool',
          text: '',
          toolResults: executed.map((a) => ({
            id: a.id,
            name: a.name,
            result: a.result,
          })),
        });

        setRunStatusText(`Summarizing updates with ${activeProviderDef.name}...`);
      }

      if (!finalReplyText && allExecutedActions.length > 0) {
        finalReplyText = `Executed ${allExecutedActions.length} workspace update${
          allExecutedActions.length === 1 ? '' : 's'
        }: ${allExecutedActions.map((a) => a.summary).join('; ')}.`;
      }

      apiHistoryRef.current = threadHistory.slice(-16);

      const usedDef = getProviderDefinition(providerUsed);
      setUiMessages((prev) => [
        ...prev,
        {
          id: createId('msg'),
          role: 'assistant',
          text: finalReplyText,
          createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          actions: allExecutedActions.length > 0 ? allExecutedActions : undefined,
          providerName: usedDef.name,
          modelUsed,
        },
      ]);
      if (speakReply) {
        speakResponse(finalReplyText);
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unable to reach agent service.';
      setUiMessages((prev) => [
        ...prev,
        {
          id: createId('err'),
          role: 'assistant',
          text: errMsg,
          createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          isError: true,
        },
      ]);
      if (speakReply) {
        speakResponse(errMsg);
      }
    } finally {
      setIsRunning(false);
      setRunStatusText('');
    }
  };

  const handleDepthChange = (depth: AgentReasoningDepth) => {
    let nextModel = agentSettings.model;
    if (agentSettings.provider === 'gemini') {
      nextModel = depth === 'fast' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';
    } else if (
      agentSettings.provider === 'nvidia' &&
      (agentSettings.model === 'meta/llama-3.3-70b-instruct' ||
        agentSettings.model === 'nvidia/llama-3.1-nemotron-70b-instruct')
    ) {
      nextModel =
        depth === 'deep'
          ? 'nvidia/llama-3.1-nemotron-70b-instruct'
          : 'meta/llama-3.3-70b-instruct';
    }

    updateSettings({
      agent: {
        ...agentSettings,
        reasoningDepth: depth,
        model: nextModel,
      },
    });
  };

  const handleClearHistory = () => {
    apiHistoryRef.current = [];
    setUiMessages([]);
    saveLocalAgentMessages(userUid, [], Boolean(userUid && !isOnline));
    if (userUid && emailVerified && isOnline) {
      void upsertSupabaseAgentMessages(userUid, [], {
        email: user?.email,
        displayName: user?.displayName,
        photoURL: user?.photoURL,
      }).then((synced) => {
        if (synced) {
          lastSyncedChatJsonRef.current = '[]';
          saveLocalAgentMessages(userUid, [], false);
        }
      });
    }
    pushToast('Cleared agent conversation thread.', 'primary');
  };

  const starterActions = [
    {
      title: 'Intake Client Meeting Notes',
      desc: 'Drop meeting notes or paste transcript — auto-creates client, deliverables, tasks, effort tier & deadline.',
      prompt:
        'Review any meeting notes I paste or attach next, extract client name, project scope, deadline, effort tier, deliverables, and concrete tasks, then add the client to my Clients Pipeline.',
    },
    {
      title: 'Audit Focus, Deadlines & Scope',
      desc: 'Inspect active school due dates, client deliverables, and scope creep to set today’s Primary Focus.',
      prompt:
        'Audit my current client deadlines, scope creep alerts, ventures, and school milestones. Recommend and update my Focus priorities for the highest urgency items.',
    },
    {
      title: 'Scaffold New Venture Sprint',
      desc: 'Create a venture card with effort tier, checklist tasks, and milestone timeline.',
      prompt:
        'Look at my Idea/Project Waitlist and current ventures. Tell me which waitlist idea has the highest ROI right now and offer to promote or scaffold it into a venture.',
    },
  ];

  return (
    <main className="flex-1 min-w-0 p-4 sm:p-gutter-lg lg:p-page-margin flex flex-col gap-4 max-w-[1380px] w-full mx-auto">
      {/* Header Strip */}
      <section className="bg-surface-container border border-outline-variant rounded-lg p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-md bg-primary-container border border-primary/40 flex items-center justify-center text-primary shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-headline text-headline-lg text-on-surface">
                  {agentSettings.agentName || 'Heimdal Operator'}
                </h1>
                <span className="font-mono text-mono-sm text-primary">
                  {activeProviderDef.name} · {agentSettings.model}
                </span>
              </div>
              <p className="text-body-sm text-on-surface-variant mt-0.5">
                Full-platform autonomous workspace agent with document intake, structured tool execution, and hands-free voice commands.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={startLiveVoice}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-md border font-label text-label-sm inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                voiceState === 'live' || voiceState === 'listening'
                  ? 'bg-error-container border-error text-on-error-container'
                  : voiceState === 'connecting'
                  ? 'bg-warning-container border-warning text-on-warning-container'
                  : 'bg-primary text-on-primary border-primary hover:bg-on-primary-container'
              }`}
            >
              {voiceState === 'connecting' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Connecting Voice...</span>
                </>
              ) : voiceState === 'live' || voiceState === 'listening' ? (
                <>
                  <MicOff className="w-4 h-4 shrink-0" />
                  <span>Stop Voice</span>
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4 shrink-0" />
                  <span>
                    {agentSettings.provider === 'gemini' && geminiStatus?.configured
                      ? 'Start Live Voice'
                      : 'Voice Command'}
                  </span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="min-h-[38px] px-3.5 py-1.5 rounded-md bg-surface-container-high border border-outline-variant hover:border-primary/50 text-on-surface font-label text-label-sm inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Settings className="w-4 h-4 text-primary shrink-0" />
              <span>Providers &amp; Context</span>
            </button>
          </div>
        </div>

        {/* Control & Provider Status Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-outline-variant text-body-sm">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <span className="inline-flex items-center gap-1.5 font-mono text-mono-sm text-on-surface-variant">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  statusLoading
                    ? 'bg-outline'
                    : activeProviderStatus?.configured
                    ? 'bg-success'
                    : 'bg-warning'
                }`}
              />
              {statusLoading
                ? 'Checking server key...'
                : serverReachable === 'unreachable'
                ? 'Agent backend server not connected'
                : activeProviderStatus?.configured
                ? `${activeProviderDef.envVar} ready on server`
                : `${activeProviderDef.envVar} missing on server`}
            </span>

            {agentSettings.customContext.trim() && (
              <span className="text-body-sm text-primary truncate max-w-xs">
                Custom context active
              </span>
            )}
          </div>

          {/* Reasoning Depth Switcher */}
          <div className="flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 text-on-surface-variant shrink-0" />
            <span className="font-label text-label-sm text-on-surface-variant mr-1">Depth:</span>
            {(['fast', 'balanced', 'deep'] as AgentReasoningDepth[]).map((depth) => {
              const active = agentSettings.reasoningDepth === depth;
              return (
                <button
                  key={depth}
                  type="button"
                  onClick={() => handleDepthChange(depth)}
                  className={`px-2.5 py-1 rounded-sm font-label text-label-sm capitalize transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-primary-container border border-primary/40 text-primary'
                      : 'bg-surface-container-low border border-outline-variant text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {depth}
                </button>
              );
            })}
          </div>
        </div>

        {!statusLoading && serverReachable === 'unreachable' && (
          <div className="rounded-md bg-warning-container/45 border border-warning/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-body-sm text-on-warning-container">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-warning shrink-0" />
              <span>
                Static host detected (such as GitHub Pages). Deploy this repo&apos;s Node server (<code className="font-mono text-on-surface">npm start</code>) with <code className="font-mono text-on-surface">{activeProviderDef.envVar}</code> on Render/Railway/Cloud Run, then set its URL in <strong>Providers &amp; Context</strong> (or <code className="font-mono text-on-surface">VITE_AGENT_API_BASE</code>).
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="px-2.5 py-1 rounded bg-surface-container border border-outline-variant hover:border-primary/50 text-on-surface font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0"
            >
              Set Server URL
            </button>
          </div>
        )}

        {!statusLoading &&
          serverReachable === 'ready' &&
          activeProviderStatus &&
          !activeProviderStatus.configured && (
          <div className="rounded-md bg-warning-container/45 border border-warning/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-body-sm text-on-warning-container">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-warning shrink-0" />
              <span>
                Add <code className="font-mono text-on-surface">{activeProviderDef.envVar}</code> in your server secrets to execute turns with {activeProviderDef.name}, or switch to another configured provider in Workspace Settings.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="px-2.5 py-1 rounded bg-surface-container border border-outline-variant hover:border-primary/50 text-on-surface font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0"
            >
              Switch Provider
            </button>
          </div>
        )}
      </section>

      {/* Voice Command & Live Voice Panel (visible when active, connecting, listening, or errored) */}
      {(voiceState !== 'idle' || voiceError) && (
        <section className="bg-surface-container border border-primary/45 rounded-lg p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center border ${
                  agentSpeaking
                    ? 'bg-success-container border-success text-success animate-pulse'
                    : voiceState === 'live' || voiceState === 'listening'
                    ? 'bg-primary-container border-primary text-primary'
                    : 'bg-warning-container border-warning text-warning'
                }`}
              >
                {agentSpeaking ? <Volume2 className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </div>
              <div>
                <p className="font-title text-title-sm text-on-surface">
                  {voiceState === 'listening'
                    ? `Voice Commands (${activeProviderDef.name})`
                    : `Gemini Live Voice (${agentSettings.voiceName})`}{' '}
                  ·{' '}
                  {voiceState === 'connecting'
                    ? 'Connecting microphone & live session...'
                    : voiceState === 'listening'
                    ? agentSpeaking
                      ? 'Speaking confirmation'
                      : 'Listening — speak a workspace command'
                    : voiceState === 'live'
                    ? agentSpeaking
                      ? 'Speaking'
                      : 'Listening — speak a command'
                    : 'Voice disconnected'}
                </p>
                <p className="text-body-sm text-on-surface-variant">
                  {voiceState === 'listening'
                    ? `Speech commands route directly to ${activeProviderDef.name} (${agentSettings.model}) and update your workspace automatically.`
                    : 'Powered by gemini-3.8-live · Hands-free workspace edits across Clients, Ventures, School, Wellness & Focus'}
                </p>
              </div>
            </div>

            {voiceState === 'listening' ? (
              <button
                type="button"
                onClick={() => setVoiceSpeakBack((prev) => !prev)}
                className="px-2.5 py-1 rounded bg-surface-container-low border border-outline-variant hover:border-primary/50 text-on-surface font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                {voiceSpeakBack ? (
                  <>
                    <Volume2 className="w-3.5 h-3.5 text-primary" />
                    <span>Voice Reply On</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="w-3.5 h-3.5 text-on-surface-variant" />
                    <span>Voice Reply Muted</span>
                  </>
                )}
              </button>
            ) : (
              !geminiStatus?.configured &&
              !statusLoading && (
                <span className="font-mono text-mono-sm text-warning">
                  Requires GEMINI_API_KEY in Settings &gt; Secrets
                </span>
              )
            )}
          </div>

          {speechInterim && (
            <div className="rounded bg-surface-container-low border border-primary/30 px-3 py-2 text-body-sm text-primary font-mono">
              Hearing: &ldquo;{speechInterim}&rdquo;
            </div>
          )}

          {voiceError && (
            <div className="rounded bg-error-container/50 border border-error/40 px-3 py-2 text-body-sm text-on-error-container flex items-center justify-between gap-2">
              <span>{voiceError}</span>
              <button
                type="button"
                onClick={() => setVoiceError(null)}
                aria-label="Dismiss voice error"
                className="p-1 text-on-error-container hover:text-on-surface cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {liveTranscripts.length > 0 && (
            <div className="max-h-48 overflow-y-auto bg-surface-container-low border border-outline-variant rounded p-3 flex flex-col gap-2">
              {liveTranscripts.map((entry) => (
                <div key={entry.id} className="text-body-sm flex flex-col gap-1">
                  <div className="flex items-start gap-2">
                    <span
                      className={`font-mono text-mono-sm uppercase shrink-0 ${
                        entry.speaker === 'you'
                          ? 'text-primary'
                          : entry.speaker === 'agent'
                          ? 'text-success'
                          : 'text-warning'
                      }`}
                    >
                      {entry.speaker === 'you'
                        ? 'You:'
                        : entry.speaker === 'agent'
                        ? 'Agent:'
                        : 'Action:'}
                    </span>
                    <span className="text-on-surface">{entry.text}</span>
                  </div>
                  {entry.actions && entry.actions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pl-14">
                      {entry.actions.map((act) =>
                        act.routeTarget ? (
                          <button
                            key={act.id}
                            type="button"
                            onClick={() => setActiveRoute(act.routeTarget!)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-container-high border border-primary/35 text-primary font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <span>Open {ROUTE_LABELS[act.routeTarget]}</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        ) : null
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {voiceState === 'live' && (
            <form onSubmit={sendLiveSidePrompt} className="flex items-center gap-2">
              <input
                type="text"
                value={liveSidePrompt}
                onChange={(e) => setLiveSidePrompt(e.target.value)}
                placeholder="Or type a quick side-prompt into the live voice session..."
                className="flex-1 min-w-0 bg-surface-container-low border border-outline-variant rounded px-3 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded bg-primary-container border border-primary/40 text-primary font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0"
              >
                Send to Live
              </button>
            </form>
          )}
        </section>
      )}

      {/* Main Conversation & Workspace Execution Thread */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (e.dataTransfer.files?.length) {
            void ingestFiles(e.dataTransfer.files);
          }
        }}
        className={`flex-1 min-h-[460px] bg-surface-container border rounded-lg flex flex-col overflow-hidden transition-colors ${
          isDragging ? 'border-primary bg-primary-container/15' : 'border-outline-variant'
        }`}
      >
        {/* Thread Top Bar */}
        <div className="px-4 py-2.5 bg-surface-container-low border-b border-outline-variant flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-primary shrink-0" />
            <span className="font-label text-label-sm text-on-surface uppercase tracking-wider truncate">
              Agent Execution Thread
            </span>
            <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
              · {state.clientProjects.length} clients · {state.ventures.length} ventures · {state.academicUnits.length} units
            </span>
          </div>
          {uiMessages.length > 0 && (
            <button
              type="button"
              onClick={handleClearHistory}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface-container border border-outline-variant hover:border-warning/50 text-on-surface-variant hover:text-warning font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Thread</span>
            </button>
          )}
        </div>

        {/* Messages Scroll Area */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 flex flex-col gap-4">
          {uiMessages.length === 0 ? (
            <div className="my-auto flex flex-col gap-5 max-w-3xl mx-auto w-full py-6">
              <div className="text-center flex flex-col items-center gap-2">
                <div className="w-12 h-12 rounded-lg bg-primary-container border border-primary/40 flex items-center justify-center text-primary">
                  <Bot className="w-6 h-6" />
                </div>
                <h2 className="font-headline text-headline-md text-on-surface">
                  Drop meeting notes, speak a command, or assign a cross-platform edit
                </h2>
                <p className="text-body-sm text-on-surface-variant max-w-xl">
                  {agentSettings.agentName} reads your live Heimdal workspace state and executes structured updates directly into Clients, Ventures, School, Focus, Waitlist, Wellness, and Trophies.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {starterActions.map((card) => (
                  <button
                    key={card.title}
                    type="button"
                    onClick={() => setInputText(card.prompt)}
                    className="text-left p-3.5 rounded-md bg-surface-container-low border border-outline-variant hover:border-primary/50 transition-colors flex flex-col gap-1.5 cursor-pointer"
                  >
                    <span className="font-title text-title-sm text-on-surface">{card.title}</span>
                    <span className="text-body-sm text-on-surface-variant">{card.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            uiMessages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col gap-2 max-w-[88%] ${
                  msg.role === 'user' ? 'self-end items-end' : 'self-start items-start'
                }`}
              >
                <div className="flex items-center gap-2 text-mono-sm font-mono text-on-surface-variant">
                  <span>
                    {msg.role === 'user'
                      ? 'You'
                      : msg.providerName
                      ? `${agentSettings.agentName} (${msg.providerName})`
                      : agentSettings.agentName}
                  </span>
                  <span>·</span>
                  <span>{msg.createdAt}</span>
                </div>

                {msg.attachmentNames && msg.attachmentNames.length > 0 && (
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {msg.attachmentNames.map((name, i) => (
                      <span
                        key={`${name}-${i}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-surface-container-high border border-primary/30 font-mono text-mono-sm text-primary"
                      >
                        <FileText className="w-3.5 h-3.5 shrink-0" />
                        <span>{name}</span>
                      </span>
                    ))}
                  </div>
                )}

                <div
                  className={`rounded-lg px-4 py-3 text-body-md whitespace-pre-wrap break-words border ${
                    msg.role === 'user'
                      ? 'bg-primary-container/75 border-primary/40 text-on-surface'
                      : msg.isError
                      ? 'bg-error-container/50 border-error/45 text-on-error-container'
                      : 'bg-surface-container-low border-outline-variant text-on-surface'
                  }`}
                >
                  {msg.text}
                </div>

                {msg.actions && msg.actions.length > 0 && (
                  <div className="w-full flex flex-col gap-1.5 mt-0.5">
                    {msg.actions.map((act) => (
                      <div
                        key={act.id}
                        className={`px-3 py-2 rounded border flex flex-wrap items-center justify-between gap-2 text-body-sm ${
                          act.ok
                            ? 'bg-success-container/35 border-success/35 text-on-surface'
                            : 'bg-warning-container/45 border-warning/40 text-on-warning-container'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <CheckCircle2
                            className={`w-4 h-4 shrink-0 ${act.ok ? 'text-success' : 'text-warning'}`}
                          />
                          <span className="truncate">{act.summary}</span>
                        </div>
                        {act.routeTarget && (
                          <button
                            type="button"
                            onClick={() => setActiveRoute(act.routeTarget!)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-container border border-outline-variant hover:border-primary/50 text-primary font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <span>Open {ROUTE_LABELS[act.routeTarget]}</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}

          {isRunning && (
            <div className="self-start flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-surface-container-low border border-primary/35 text-body-sm text-primary">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>{runStatusText || 'Working...'}</span>
            </div>
          )}

          <div ref={threadEndRef} />
        </div>

        {/* Upload Dropzone & Composer */}
        <div className="border-t border-outline-variant bg-surface-container-low p-3.5 sm:p-4 flex flex-col gap-2.5">
          {pendingUploads.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {pendingUploads.map((up) => (
                <div
                  key={up.id}
                  className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded bg-surface-container border border-primary/35 text-body-sm text-on-surface"
                >
                  <FileText className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span className="max-w-[200px] truncate">{up.name}</span>
                  <span className="font-mono text-mono-sm text-on-surface-variant">
                    {formatFileSize(up.sizeBytes)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setPendingUploads((prev) => prev.filter((item) => item.id !== up.id))
                    }
                    aria-label={`Remove ${up.name}`}
                    className="text-on-surface-variant hover:text-warning cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".txt,.md,.csv,.json,.pdf,.eml,.log,image/*,audio/*"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  void ingestFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Upload meeting notes, PDFs, briefs, or media"
              className="min-h-[42px] px-3 py-2 rounded-md bg-surface-container border border-outline-variant hover:border-primary/50 text-on-surface font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Paperclip className="w-4 h-4 text-primary shrink-0" />
              <span>Attach Notes / Files</span>
            </button>

            <textarea
              rows={2}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder="Instruct your agent or paste meeting notes (Enter to send, Shift+Enter for newline)..."
              className="flex-1 min-w-0 bg-surface-container border border-outline-variant rounded-md px-3.5 py-2 text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none resize-y min-h-[44px] max-h-40"
            />

            <button
              type="button"
              disabled={isRunning || (!inputText.trim() && pendingUploads.length === 0)}
              onClick={() => void handleSend()}
              className="min-h-[42px] px-4 py-2 rounded-md bg-primary text-on-primary hover:bg-on-primary-container disabled:opacity-45 disabled:cursor-not-allowed font-label text-label-lg inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {isRunning ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Send className="w-4 h-4 shrink-0" />
              )}
              <span>Execute</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-on-surface-variant">
            <span className="inline-flex items-center gap-1.5">
              <Upload className="w-3 h-3 text-primary shrink-0" />
              Drag &amp; drop meeting notes (.txt, .md, .pdf, images, audio) — files are extracted and attached to created projects.
            </span>
            <span>
              Active Engine: <span className="font-mono text-on-surface">{activeProviderDef.name}</span>
            </span>
          </div>
        </div>
      </section>
    </main>
  );
};
