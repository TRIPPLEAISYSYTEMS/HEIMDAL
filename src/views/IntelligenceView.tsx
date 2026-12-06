import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  Check,
  Copy,
  Edit3,
  FileText,
  Mic,
  MicOff,
  Paperclip,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Shield,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  Wifi,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  DEFAULT_AGENT_SETTINGS,
  getProviderDefinition,
  type AgentProviderId,
} from '../lib/agentProviders';
import {
  authorizedAgentFetch,
  configureOllamaEndpoint,
  fetchAiCatalog,
  fetchAiUsageSummary,
  previewAiRoute,
  refreshAiCatalog,
  testAiProvider,
  toggleAiProvider,
  type RoutePreviewResponse,
} from '../lib/ai/aiApiClient';
import type {
  AIUsageSummaryResponse,
  ProviderCatalogEntry,
  RouteSelectionExplanation,
  RoutingMode,
  TaskProfile,
} from '../lib/ai/aiTypes';
import {
  buildUnifiedContextSnapshot,
  executeUnifiedToolCall,
  processOrchestratedToolCalls,
  streamAgentTurn,
} from '../lib/aiOrchestratorClient';
import { GeminiLiveVoiceClient } from '../lib/liveVoiceClient';
import { executeAgentToolCalls } from '../lib/agentExecutor';
import {
  AI_PERMISSION_LEVELS,
  AIMemoryCategory,
  AgentId,
  OrchestrationStep,
  PendingToolApproval,
} from '../types/neuralTrack';
import { CompareModelsPanel } from '../components/intelligence/CompareModelsPanel';
import { ModelLibrary } from '../components/intelligence/ModelLibrary';
import { ModelPicker } from '../components/intelligence/ModelPicker';
import { ProviderBadge } from '../components/intelligence/ProviderBadge';
import { ProviderConnectionsPanel } from '../components/intelligence/ProviderConnectionsPanel';
import { QuotaStatusPanel } from '../components/intelligence/QuotaStatusPanel';
import { RoutingModeSelector } from '../components/intelligence/RoutingModeSelector';
import { MarkdownRenderer } from '../components/ui/MarkdownRenderer';
import { ConfirmDialogModal, EmptyState } from '../components/ui/UiPrimitives';

const AGENT_META: { id: AgentId; label: string; specialty: string }[] = [
  { id: 'executive', label: 'Executive Orchestrator', specialty: 'Routing, planning & tasks' },
  { id: 'business-intelligence', label: 'Business Intelligence', specialty: 'Ventures, KPIs & ideas' },
  { id: 'research', label: 'Research & Synthesis', specialty: 'Notes, docs & knowledge' },
  { id: 'academic', label: 'Academic & Study', specialty: 'Units, exams & flashcards' },
  { id: 'finance', label: 'Financial Intelligence', specialty: 'Read-only KES & budgets' },
  { id: 'wellness', label: 'Wellness & Fitness', specialty: 'Workouts (kg), sleep & habits' },
  { id: 'crm-client', label: 'CRM & Client Ops', specialty: '11-stage pipeline & outreach' },
];

const MEMORY_CATEGORIES: AIMemoryCategory[] = [
  'user_preferences',
  'long_term_goals',
  'active_projects',
  'business_information',
  'important_contacts',
  'decisions',
  'ongoing_plans',
  'frequent_workflows',
  'historical_context',
];

type AttachedDraftFile = {
  name: string;
  mimeType: string;
  sizeBytes: number;
  excerpt?: string;
  base64Data?: string;
  file: File;
};

type SubTabId = 'chat' | 'compare' | 'library' | 'connections' | 'memory' | 'usage';

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Unable to read attachment'));
    reader.readAsDataURL(file);
  });
}

export const IntelligenceView: React.FC = () => {
  const { user, guestMode } = useAuth();
  const workspace = useWorkspace();
  const v2 = useHeimdalV2();
  const { data } = v2;
  const agentConfig = workspace.state.settings.agent ?? DEFAULT_AGENT_SETTINGS;

  const [subTab, setSubTab] = useState<SubTabId>('chat');
  const [threadSearch, setThreadSearch] = useState('');
  const [promptInput, setPromptInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamDraft, setStreamDraft] = useState('');
  const [activeRouteInfo, setActiveRouteInfo] = useState<RouteSelectionExplanation | null>(null);
  const [liveSteps, setLiveSteps] = useState<OrchestrationStep[]>([]);

  // Multi-model catalog, routing & usage telemetry
  const [catalogProviders, setCatalogProviders] = useState<ProviderCatalogEntry[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [testingProviderId, setTestingProviderId] = useState<AgentProviderId | null>(null);
  const [refreshingProviderId, setRefreshingProviderId] = useState<AgentProviderId | 'all' | null>(null);
  const [connTestResult, setConnTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [routePreview, setRoutePreview] = useState<RoutePreviewResponse | null>(null);
  const [usageSummary, setUsageSummary] = useState<AIUsageSummaryResponse | null>(null);
  const [loadingUsage, setLoadingUsage] = useState(false);
  const [allowPaidFallback, setAllowPaidFallback] = useState<boolean>(
    Boolean(agentConfig.allowPaidFallback)
  );
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [lastFailedSubmission, setLastFailedSubmission] = useState<{
    promptText: string;
    files: AttachedDraftFile[];
  } | null>(null);

  // Voice & attachments
  const [attachedFiles, setAttachedFiles] = useState<AttachedDraftFile[]>([]);
  const [liveVoiceStatus, setLiveVoiceStatus] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [contextPickerOpen, setContextPickerOpen] = useState(false);

  // Thread edit/delete state
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [deleteConvId, setDeleteConvId] = useState<string | null>(null);

  // Memory form
  const [memTitle, setMemTitle] = useState('');
  const [memCategory, setMemCategory] = useState<AIMemoryCategory>('active_projects');
  const [memContent, setMemContent] = useState('');
  const [memSource, setMemSource] = useState('User-provided fact');

  const liveClientRef = useRef<GeminiLiveVoiceClient | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const activeConv =
    data.conversations.find((c) => c.id === data.activeConversationId) ?? data.conversations[0];

  const activeProvider: AgentProviderId = (activeConv?.providerId as AgentProviderId) || agentConfig.provider;
  const providerDef = getProviderDefinition(activeProvider);
  const activeModel = activeConv?.modelId || agentConfig.model || providerDef.models[0].id;
  const activeAgent: AgentId = activeConv?.agentId || data.preferences.defaultAgentId || 'executive';
  const activeRoutingMode: RoutingMode =
    activeConv?.routingMode ?? agentConfig.routingMode ?? 'auto_free';
  const activeTaskProfile: TaskProfile =
    activeConv?.taskProfile ?? agentConfig.taskProfile ?? 'general';

  const isGuestSession = guestMode || !user;

  const loadCatalog = useCallback(async () => {
    if (isGuestSession) {
      setCatalogProviders([]);
      setCatalogLoaded(true);
      setCatalogError(
        'Guest/offline session: sign in with an authenticated HEIMDAL account to access server-managed AI providers.'
      );
      return;
    }
    try {
      const res = await fetchAiCatalog(agentConfig.apiBaseUrl);
      setCatalogProviders(res.providers);
      setCatalogError(null);
      setCatalogLoaded(true);
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'Unable to load AI provider catalog.');
      setCatalogLoaded(true);
    }
  }, [agentConfig.apiBaseUrl, isGuestSession]);

  const loadUsage = useCallback(async () => {
    if (isGuestSession) return;
    setLoadingUsage(true);
    try {
      const res = await fetchAiUsageSummary(agentConfig.apiBaseUrl);
      setUsageSummary(res);
    } catch {
      // Usage table keeps working with session records if backend is temporarily unreachable
    } finally {
      setLoadingUsage(false);
    }
  }, [agentConfig.apiBaseUrl, isGuestSession]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    if (subTab === 'usage') {
      void loadUsage();
    }
  }, [subTab, loadUsage]);

  useEffect(() => {
    if (isGuestSession || !catalogLoaded) {
      setRoutePreview(null);
      return;
    }
    const requiresVision = attachedFiles.some((f) => f.mimeType.startsWith('image/'));
    const timer = setTimeout(() => {
      void previewAiRoute(
        {
          routingMode: activeRoutingMode,
          taskProfile: activeTaskProfile,
          provider: activeProvider,
          model: activeModel,
          allowPaidFallback,
          requiresVision,
        },
        agentConfig.apiBaseUrl
      )
        .then(setRoutePreview)
        .catch(() => setRoutePreview(null));
    }, 180);
    return () => clearTimeout(timer);
  }, [
    isGuestSession,
    catalogLoaded,
    activeRoutingMode,
    activeTaskProfile,
    activeProvider,
    activeModel,
    allowPaidFallback,
    attachedFiles,
    agentConfig.apiBaseUrl,
  ]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConv?.messages.length, streamDraft]);

  useEffect(() => {
    return () => {
      liveClientRef.current?.disconnect();
      streamAbortRef.current?.abort();
    };
  }, []);

  const configuredProvidersCount = useMemo(
    () => catalogProviders.filter((p) => p.configured && p.enabled).length,
    [catalogProviders]
  );

  const filteredConversations = useMemo(() => {
    const q = threadSearch.trim().toLowerCase();
    return data.conversations.filter((c) => !q || c.title.toLowerCase().includes(q));
  }, [data.conversations, threadSearch]);

  const handleTestProvider = async (providerId: AgentProviderId, modelId?: string) => {
    setTestingProviderId(providerId);
    setConnTestResult(null);
    try {
      const json = await testAiProvider(providerId, modelId, agentConfig.apiBaseUrl);
      setConnTestResult({ ok: json.ok, message: json.message });
      await loadCatalog();
    } catch (err) {
      setConnTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Network error testing connection.',
      });
    } finally {
      setTestingProviderId(null);
    }
  };

  const handleToggleProvider = async (providerId: AgentProviderId, enabled: boolean) => {
    try {
      const res = await toggleAiProvider(providerId, enabled, agentConfig.apiBaseUrl);
      setCatalogProviders(res.catalog.providers);
      workspace.pushToast(`${getProviderDefinition(providerId).name} ${enabled ? 'enabled' : 'disabled'}.`, 'primary');
    } catch (err) {
      workspace.pushToast(
        err instanceof Error ? err.message : 'Unable to update provider state.',
        'warning'
      );
    }
  };

  const handleRefreshCatalog = async (providerId?: AgentProviderId) => {
    setRefreshingProviderId(providerId ?? 'all');
    try {
      const res = await refreshAiCatalog(providerId, agentConfig.apiBaseUrl);
      setCatalogProviders(res.catalog.providers);
      const okCount = res.refreshed.filter((r) => r.ok).length;
      workspace.pushToast(
        `Refreshed live catalogues (${okCount}/${res.refreshed.length} providers responded).`,
        'success'
      );
    } catch (err) {
      workspace.pushToast(
        err instanceof Error ? err.message : 'Unable to refresh provider catalogues.',
        'warning'
      );
    } finally {
      setRefreshingProviderId(null);
    }
  };

  const handleConfigureOllama = async (baseUrl: string) => {
    try {
      const res = await configureOllamaEndpoint(baseUrl, agentConfig.apiBaseUrl);
      setCatalogProviders(res.catalog.providers);
      workspace.pushToast(
        res.testResult?.message || 'Updated Ollama endpoint.',
        res.testResult?.ok ? 'success' : 'warning'
      );
    } catch (err) {
      workspace.pushToast(
        err instanceof Error ? err.message : 'Invalid Ollama URL.',
        'warning'
      );
    }
  };

  const handleAttachFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files ?? []);
    const next: AttachedDraftFile[] = [];
    for (const f of list.slice(0, 4)) {
      let excerpt: string | undefined;
      let base64Data: string | undefined;
      if (f.type.startsWith('image/')) {
        if (f.size <= 4 * 1024 * 1024) {
          base64Data = await readFileAsBase64(f);
        }
      } else if (f.type.startsWith('text/') || /\.(md|txt|csv|json|ts|py)$/i.test(f.name)) {
        excerpt = (await f.text()).slice(0, 12000);
      }
      next.push({
        name: f.name,
        mimeType: f.type || 'application/octet-stream',
        sizeBytes: f.size,
        excerpt,
        base64Data,
        file: f,
      });
    }
    setAttachedFiles((prev) => [...prev, ...next].slice(0, 6));
    e.target.value = '';
  };

  const executePromptSubmission = async (
    text: string,
    files: AttachedDraftFile[],
    appendUserMessage: boolean
  ) => {
    if ((!text && files.length === 0) || !activeConv || streaming) return;

    setLastFailedSubmission(null);

    if (appendUserMessage) {
      v2.appendMessageToConversation(activeConv.id, {
        role: 'user',
        agentId: activeAgent,
        content: text || `Attached ${files.map((f) => f.name).join(', ')}`,
        attachments: files.map((f) => ({
          name: f.name,
          mimeType: f.mimeType,
          sizeBytes: f.sizeBytes,
          excerpt: f.excerpt,
        })),
      });
    }

    const controller = new AbortController();
    streamAbortRef.current = controller;
    setStreaming(true);
    setStreamDraft('');
    setActiveRouteInfo(null);
    setLiveSteps([
      {
        id: 'step-init',
        agentId: activeAgent,
        agentName: AGENT_META.find((a) => a.id === activeAgent)?.label ?? 'Orchestrator',
        action: 'Assembling grounded workspace context',
        status: 'completed',
        timestamp: new Date().toISOString(),
      },
    ]);

    try {
      const snapshot = buildUnifiedContextSnapshot(
        workspace,
        v2,
        activeConv.excludedContextIds
      );
      const extraContext = activeConv.attachedContext.map((c) => `${c.type}: ${c.label}`).join('; ');

      const priorMessages = activeConv.messages.slice(-14).map((m) => ({
        id: m.id,
        role: (m.role === 'system' ? 'assistant' : m.role) as 'user' | 'assistant',
        text: m.content,
      }));

      const historyMsgs = [
        ...priorMessages,
        {
          id: `u_${Date.now()}`,
          role: 'user' as const,
          text: extraContext ? `[Pinned Context: ${extraContext}]\n\n${text}` : text,
          attachments: files.map((f) => ({
            name: f.name,
            mimeType: f.mimeType,
            textContent: f.excerpt,
            base64Data: f.base64Data,
          })),
        },
      ];

      const result = await streamAgentTurn(
        {
          provider: activeProvider,
          model: activeModel,
          routingMode: activeRoutingMode,
          taskProfile: activeTaskProfile,
          allowPaidFallback,
          agentId: activeAgent,
          agentConfig: {
            ...agentConfig,
            provider: activeProvider,
            model: activeModel,
            routingMode: activeRoutingMode,
            taskProfile: activeTaskProfile,
            allowPaidFallback,
          },
          workspaceContext: snapshot,
          messages: historyMsgs,
        },
        (chunk) => setStreamDraft((prev) => prev + chunk),
        (step) =>
          setLiveSteps((prev) => [
            ...prev,
            {
              id: `step-${prev.length + 1}`,
              agentId: step.agentId,
              agentName: AGENT_META.find((a) => a.id === step.agentId)?.label ?? step.agentId,
              action: step.action,
              status: step.status === 'running' ? 'running' : 'completed',
              timestamp: new Date().toISOString(),
            },
          ]),
        {
          abortSignal: controller.signal,
          onRoute: (routing) => setActiveRouteInfo(routing),
        }
      );

      let executedSummary: { name: string; ok: boolean; summary: string }[] = [];
      let pendingApprovals: PendingToolApproval[] = [];
      if (result.toolCalls && result.toolCalls.length > 0) {
        const outcome = await processOrchestratedToolCalls(
          result.toolCalls,
          workspace,
          v2,
          files.map((f) => f.file)
        );
        executedSummary = outcome.executed.map((ex) => ({
          name: ex.name,
          ok: ex.ok,
          summary: ex.summary,
        }));
        pendingApprovals = outcome.pendingApprovals;
      }

      const sources = activeConv.attachedContext.map((c) => ({
        id: c.id,
        title: c.label,
        module: c.type,
      }));

      const usedProviderDef = getProviderDefinition(result.providerUsed);
      const fallbackLabel = result.routing?.fallbackFrom
        ? `${getProviderDefinition(result.routing.fallbackFrom.providerId).name} (${result.routing.fallbackFrom.modelId})`
        : undefined;

      v2.appendMessageToConversation(activeConv.id, {
        role: 'assistant',
        agentId: result.agentUsed,
        content:
          result.replyText ||
          (executedSummary.length > 0
            ? executedSummary.map((s) => `- ${s.summary}`).join('\n')
            : 'Completed.'),
        providerId: result.providerUsed,
        modelId: result.modelUsed,
        providerLabel: usedProviderDef.name,
        modelLabel: result.modelUsed,
        fallbackFrom: fallbackLabel,
        routingReason: result.routing?.reason,
        sources,
        steps: [
          ...liveSteps.map((s) => ({ ...s, status: 'completed' as const })),
          ...(result.toolsDisabledReason
            ? [
                {
                  id: `tools-${Date.now()}`,
                  agentId: result.agentUsed,
                  agentName: 'Tool Capability Notice',
                  action: result.toolsDisabledReason,
                  status: 'completed' as const,
                  timestamp: new Date().toISOString(),
                },
              ]
            : []),
          ...(result.handoffReason
            ? [
                {
                  id: `handoff-${Date.now()}`,
                  agentId: result.agentUsed,
                  agentName:
                    AGENT_META.find((a) => a.id === result.agentUsed)?.label ?? result.agentUsed,
                  action: result.handoffReason,
                  status: 'completed' as const,
                  timestamp: new Date().toISOString(),
                },
              ]
            : []),
        ],
        toolResults: executedSummary,
        pendingApprovals,
        tokenEstimate: result.usage.inputTokens + result.usage.outputTokens,
      });

      v2.logAIUsage({
        providerId: result.providerUsed,
        modelId: result.modelUsed,
        agentId: result.agentUsed,
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
        estimatedCostUsd: result.usage.estimatedCostUsd,
        latencyMs: result.usage.latencyMs,
        status: 'ok',
        routingMode: activeRoutingMode,
        fallbackUsed: Boolean(result.routing?.fallbackUsed),
      });
    } catch (err) {
      const isAbort = (err as { name?: string })?.name === 'AbortError';
      if (isAbort) {
        if (streamDraft.trim()) {
          v2.appendMessageToConversation(activeConv.id, {
            role: 'assistant',
            agentId: activeAgent,
            content: streamDraft,
            providerId: activeRouteInfo?.selectedProviderId ?? activeProvider,
            modelId: activeRouteInfo?.selectedModelId ?? activeModel,
            providerLabel: getProviderDefinition(
              activeRouteInfo?.selectedProviderId ?? activeProvider
            ).name,
            modelLabel: activeRouteInfo?.selectedModelId ?? activeModel,
            isPartial: true,
          });
        }
        workspace.pushToast('Response stream stopped.', 'primary');
      } else {
        const msg = err instanceof Error ? err.message : 'Unable to reach AI provider.';
        setLastFailedSubmission({ promptText: text, files });
        if (!promptInput.trim() && text) {
          setPromptInput(text);
        }
        v2.appendMessageToConversation(activeConv.id, {
          role: 'assistant',
          agentId: activeAgent,
          content: `Provider response unavailable: ${msg}`,
          providerId: activeProvider,
          modelId: activeModel,
          providerLabel: providerDef.name,
          modelLabel: activeModel,
          errorCode: 'unknown',
        });
        v2.logAIUsage({
          providerId: activeProvider,
          modelId: activeModel,
          agentId: activeAgent,
          inputTokens: 0,
          outputTokens: 0,
          estimatedCostUsd: 0,
          latencyMs: 0,
          status: 'error',
          routingMode: activeRoutingMode,
        });
      }
    } finally {
      streamAbortRef.current = null;
      setStreaming(false);
      setStreamDraft('');
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = promptInput.trim();
    if ((!text && attachedFiles.length === 0) || !activeConv || streaming) return;
    const currentFiles = [...attachedFiles];
    setPromptInput('');
    setAttachedFiles([]);
    await executePromptSubmission(text, currentFiles, true);
  };

  const handleRegenerateLast = async () => {
    if (!activeConv || streaming) return;
    const lastUserMsg = [...activeConv.messages].reverse().find((m) => m.role === 'user');
    if (!lastUserMsg) return;
    await executePromptSubmission(lastUserMsg.content, [], false);
  };

  const handleApprovalDecision = async (
    msgId: string,
    approval: PendingToolApproval,
    decision: 'approved' | 'rejected'
  ) => {
    if (!activeConv) return;
    const msg = activeConv.messages.find((m) => m.id === msgId);
    if (!msg) return;

    const updatedApprovals = (msg.pendingApprovals ?? []).map((p) =>
      p.id === approval.id ? { ...p, status: decision } : p
    );

    if (decision === 'approved') {
      const exec = await executeUnifiedToolCall(
        { id: approval.id, name: approval.toolName, args: approval.args },
        workspace,
        v2
      );
      v2.recordAuditLog({
        actor: 'user',
        action: approval.toolName,
        resourceType: 'ai_tool',
        permissionLevel: data.preferences.aiPermissionLevel,
        status: exec.ok ? 'success' : 'failed',
        detail: exec.summary,
      });
      v2.updateMessageInConversation(activeConv.id, msgId, {
        pendingApprovals: updatedApprovals,
        toolResults: [
          ...(msg.toolResults ?? []),
          { name: exec.name, ok: exec.ok, summary: exec.summary },
        ],
      });
      workspace.pushToast(exec.summary, exec.ok ? 'success' : 'warning');
    } else {
      v2.recordAuditLog({
        actor: 'user',
        action: approval.toolName,
        resourceType: 'ai_tool',
        permissionLevel: data.preferences.aiPermissionLevel,
        status: 'denied',
        detail: JSON.stringify(approval.args).slice(0, 120),
      });
      v2.updateMessageInConversation(activeConv.id, msgId, {
        pendingApprovals: updatedApprovals,
      });
    }
  };

  const toggleLiveVoice = async () => {
    if (liveVoiceStatus === 'connected' || liveVoiceStatus === 'connecting') {
      liveClientRef.current?.disconnect();
      setLiveVoiceStatus('idle');
      return;
    }

    const client = new GeminiLiveVoiceClient({
      apiBaseUrl: agentConfig.apiBaseUrl,
      onStatusChange: (status: string) => {
        setLiveVoiceStatus(
          status === 'error'
            ? 'error'
            : status === 'connected'
            ? 'connected'
            : status === 'connecting'
            ? 'connecting'
            : 'idle'
        );
      },
      onTranscript: (_role: string, text: string) => {
        setLiveTranscript(text);
      },
      onError: (message: string) => {
        workspace.pushToast(message, 'warning');
      },
      onToolCalls: async (calls: { id: string; name: string; args: Record<string, unknown> }[]) => {
        const res = await executeAgentToolCalls(calls, workspace);
        res.forEach((r) => workspace.pushToast(r.summary, r.ok ? 'success' : 'warning'));
        return res.map((r) => ({ id: r.id, name: r.name, result: r.result }));
      },
    });
    liveClientRef.current = client;
    await client.connect(
      { ...agentConfig, voiceName: agentConfig.voiceName },
      buildUnifiedContextSnapshot(workspace, v2)
    );
  };

  const speakMessage = async (text: string) => {
    if (!isGuestSession) {
      try {
        const res = await authorizedAgentFetch(
          '/api/ai/tts',
          {
            method: 'POST',
            body: JSON.stringify({ text: text.slice(0, 1000), voiceName: agentConfig.voiceName }),
          },
          agentConfig.apiBaseUrl
        );
        if (res.ok) {
          const dataJson = (await res.json()) as { audioBase64?: string; mimeType?: string };
          if (dataJson.audioBase64) {
            const audio = new Audio(`data:${dataJson.mimeType};base64,${dataJson.audioBase64}`);
            void audio.play();
            return;
          }
        }
      } catch {
        // Fallback to Web Speech API
      }
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text.slice(0, 800));
      window.speechSynthesis.speak(utter);
    }
  };

  const handleCopyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(id);
      setTimeout(() => setCopiedMsgId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // Ignore clipboard permission failure
    }
  };

  const workspaceSnapshotForCompare = useMemo(
    () => buildUnifiedContextSnapshot(workspace, v2, activeConv?.excludedContextIds ?? []),
    [workspace, v2, activeConv?.excludedContextIds]
  );

  const lastUserPromptText = useMemo(() => {
    const lastUser = [...(activeConv?.messages ?? [])].reverse().find((m) => m.role === 'user');
    return lastUser?.content ?? promptInput;
  }, [activeConv?.messages, promptInput]);

  return (
    <main className="flex-1 min-w-0 p-4 lg:p-gutter-xl flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-lg text-on-surface">
            AI Intelligence &amp; Multi-Model Hub
          </h1>
          <p className="text-body-sm text-on-surface-variant">
            Free-tier-first routing across verified providers, side-by-side model comparison, live model discovery, persistent memory, and L1–L4 approvals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => workspace.setActiveRoute('settings')}
            className="px-3 py-1.5 rounded-lg glass-tint-cyan text-xs font-mono text-primary inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Shield className="w-3.5 h-3.5" />
            <span>{AI_PERMISSION_LEVELS[data.preferences.aiPermissionLevel].short}</span>
          </button>

          {(
            [
              { id: 'chat', label: 'Conversations' },
              { id: 'compare', label: 'Compare' },
              { id: 'library', label: 'Model Library' },
              { id: 'connections', label: 'Connections' },
              { id: 'memory', label: `Memory (${data.memories.length})` },
              { id: 'usage', label: 'Usage & Quota' },
            ] as { id: SubTabId; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 rounded-lg font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0 ${
                subTab === t.id ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </header>

      {(isGuestSession || (catalogLoaded && !catalogError && configuredProvidersCount === 0)) && (
        <div className="glass-tint-amber rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-warning">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {isGuestSession
                ? 'Guest / local mode cannot invoke server-managed AI provider keys. Sign in with an authenticated account to chat, compare, or test connections.'
                : 'No server AI providers are configured yet. Set at least one provider secret (e.g. GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY) or configure a local Ollama tunnel.'}
            </span>
          </div>
          {!isGuestSession && (
            <button
              type="button"
              onClick={() => setSubTab('connections')}
              className="px-2.5 py-1 rounded-lg glass-btn text-xs font-label text-on-surface cursor-pointer whitespace-nowrap"
            >
              Open Connections
            </button>
          )}
        </div>
      )}

      {catalogError && !isGuestSession && (
        <div className="glass-tint-amber rounded-xl px-3.5 py-2 text-xs text-warning flex items-center justify-between gap-2">
          <span>{catalogError}</span>
          <button
            type="button"
            onClick={() => void loadCatalog()}
            className="px-2.5 py-1 rounded glass-btn text-xs cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {subTab === 'chat' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-[600px]">
          {/* Left Thread Sidebar */}
          <aside className="lg:col-span-3 glass-panel rounded-xl p-3 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-title text-title-sm text-on-surface">Threads</span>
              <button
                type="button"
                onClick={() => v2.createConversation(activeAgent)}
                className="px-2.5 py-1 rounded-lg glass-btn-primary text-on-primary text-xs font-label inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New</span>
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={threadSearch}
                onChange={(e) => setThreadSearch(e.target.value)}
                placeholder="Filter threads..."
                className="w-full glass-input rounded-lg pl-8 pr-3 py-1.5 text-xs text-on-surface"
              />
            </div>

            <div className="flex flex-col gap-1.5 overflow-y-auto max-h-[480px]">
              {filteredConversations.map((c) => {
                const isSelected = c.id === activeConv?.id;
                return (
                  <div
                    key={c.id}
                    className={`rounded-lg p-2.5 flex items-start justify-between gap-2 transition-colors ${
                      isSelected ? 'glass-tint-cyan border border-primary/40' : 'hover:bg-surface-container'
                    }`}
                  >
                    {renamingId === c.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (renameText.trim()) v2.renameConversation(c.id, renameText);
                          setRenamingId(null);
                        }}
                        className="flex-1 flex gap-1"
                      >
                        <input
                          type="text"
                          value={renameText}
                          onChange={(e) => setRenameText(e.target.value)}
                          autoFocus
                          className="flex-1 glass-input rounded px-2 py-0.5 text-xs"
                        />
                        <button type="submit" className="text-primary cursor-pointer">
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => v2.setActiveConversation(c.id)}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <p className="font-label text-xs text-on-surface truncate">{c.title}</p>
                        <p className="font-mono text-[10px] text-on-surface-variant mt-0.5">
                          {c.agentId} · {c.messages.length} msgs
                        </p>
                      </button>
                    )}
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(c.id);
                          setRenameText(c.title);
                        }}
                        title="Rename conversation"
                        className="p-1 text-on-surface-variant hover:text-on-surface cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                      {data.conversations.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setDeleteConvId(c.id)}
                          title="Delete conversation"
                          className="p-1 text-on-surface-variant hover:text-danger cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>

          {/* Center Intelligence Workspace */}
          <section className="lg:col-span-9 glass-panel rounded-xl p-4 flex flex-col gap-3 min-w-0">
            {/* Orchestrator & Multi-Model Control Bar */}
            <div className="flex flex-col gap-2.5 pb-3 border-b border-outline-variant">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Active Specialized Agent"
                  value={activeAgent}
                  onChange={(e) =>
                    activeConv &&
                    v2.updateConversationMeta(activeConv.id, { agentId: e.target.value as AgentId })
                  }
                  className="glass-input rounded-lg px-2.5 py-1.5 text-xs text-on-surface"
                >
                  {AGENT_META.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label} ({a.specialty})
                    </option>
                  ))}
                </select>

                <ModelPicker
                  providers={catalogProviders}
                  selectedProviderId={activeProvider}
                  selectedModelId={activeModel}
                  onSelect={(pid, mid) => {
                    if (activeConv) {
                      v2.updateConversationMeta(activeConv.id, {
                        providerId: pid,
                        modelId: mid,
                      });
                    }
                  }}
                />

                <button
                  type="button"
                  disabled={Boolean(testingProviderId) || isGuestSession}
                  onClick={() => void handleTestProvider(activeProvider, activeModel)}
                  className="px-2.5 py-1.5 rounded-lg glass-btn text-xs font-label inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <Wifi className="w-3.5 h-3.5" />
                  <span>{testingProviderId === activeProvider ? 'Testing...' : 'Test'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setContextPickerOpen((v) => !v)}
                  className="px-2.5 py-1.5 rounded-lg glass-btn text-xs font-label inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Context ({activeConv?.attachedContext.length ?? 0})</span>
                </button>

                <button
                  type="button"
                  onClick={toggleLiveVoice}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-label inline-flex items-center gap-1 cursor-pointer ml-auto whitespace-nowrap ${
                    liveVoiceStatus === 'connected'
                      ? 'glass-btn-rose text-danger animate-pulse'
                      : 'glass-btn-cyan text-primary'
                  }`}
                >
                  {liveVoiceStatus === 'connected' ? (
                    <MicOff className="w-3.5 h-3.5" />
                  ) : (
                    <Mic className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {liveVoiceStatus === 'connected'
                      ? 'Stop Live Voice'
                      : liveVoiceStatus === 'connecting'
                      ? 'Connecting...'
                      : 'Live Voice'}
                  </span>
                </button>
              </div>

              <RoutingModeSelector
                routingMode={activeRoutingMode}
                taskProfile={activeTaskProfile}
                allowPaidFallback={allowPaidFallback}
                onChangeMode={(mode) =>
                  activeConv && v2.updateConversationMeta(activeConv.id, { routingMode: mode })
                }
                onChangeProfile={(profile) =>
                  activeConv && v2.updateConversationMeta(activeConv.id, { taskProfile: profile })
                }
                onTogglePaidFallback={(allow) => {
                  setAllowPaidFallback(allow);
                  workspace.updateSettings({
                    agent: { ...agentConfig, allowPaidFallback: allow },
                  });
                }}
                preview={routePreview}
              />
            </div>

            {connTestResult && (
              <div
                className={`px-3 py-2 rounded-lg text-xs flex items-center justify-between ${
                  connTestResult.ok ? 'glass-tint-emerald' : 'glass-tint-amber'
                }`}
              >
                <span>{connTestResult.message}</span>
                <button type="button" onClick={() => setConnTestResult(null)} className="cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {liveTranscript && (
              <div className="glass-tint-cyan rounded-lg px-3 py-1.5 text-xs font-mono">
                Voice transcript: {liveTranscript}
              </div>
            )}

            {/* Context Attachment Picker */}
            {contextPickerOpen && activeConv && (
              <div className="glass-tint-slate rounded-lg p-3 flex flex-col gap-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-title text-on-surface">
                    Pin Specific Context Entities for This Thread
                  </span>
                  <button type="button" onClick={() => setContextPickerOpen(false)} className="cursor-pointer">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    ...workspace.state.ventures.map((v) => ({ id: v.id, type: 'Venture', label: v.name })),
                    ...data.crmContacts.slice(0, 6).map((c) => ({ id: c.id, type: 'CRM', label: c.name })),
                    ...data.notes.slice(0, 6).map((n) => ({ id: n.id, type: 'Note', label: n.title })),
                  ].map((item) => {
                    const attached = activeConv.attachedContext.some((a) => a.id === item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          const next = attached
                            ? activeConv.attachedContext.filter((a) => a.id !== item.id)
                            : [...activeConv.attachedContext, item];
                          v2.updateConversationMeta(activeConv.id, { attachedContext: next });
                        }}
                        className={`px-2 py-1 rounded border text-[11px] cursor-pointer ${
                          attached
                            ? 'glass-btn-cyan border-primary text-primary'
                            : 'glass-btn border-outline-variant text-on-surface-variant'
                        }`}
                      >
                        {item.type}: {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Messages Timeline */}
            <div className="flex-1 overflow-y-auto flex flex-col gap-3 min-h-[340px] max-h-[52vh] pr-1">
              {(!activeConv || activeConv.messages.length === 0) && !streaming && (
                <EmptyState
                  title="Ready for Multi-Agent Operations"
                  description="Ask about daily priorities, analyze KES cash flow, inspect CRM deals, summarize uploaded docs, or compare free & local models side-by-side."
                />
              )}

              {activeConv?.messages.map((msg, idx) => {
                const msgCatalogProvider = catalogProviders.find(
                  (p) => p.id === msg.providerId
                );
                const msgCatalogModel = msgCatalogProvider?.models.find(
                  (m) => m.modelId === msg.modelId
                );
                const isLastMessage = idx === activeConv.messages.length - 1;

                return (
                  <div
                    key={msg.id}
                    className={`rounded-xl p-3.5 flex flex-col gap-2 ${
                      msg.role === 'user'
                        ? 'bg-primary-container/40 border border-primary/30 ml-auto max-w-[88%]'
                        : 'glass-panel border border-outline-variant mr-auto max-w-[95%]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-on-surface-variant">
                      <div className="flex flex-wrap items-center gap-2">
                        <span>
                          {msg.role === 'user'
                            ? 'You'
                            : AGENT_META.find((a) => a.id === msg.agentId)?.label ?? msg.agentId}
                        </span>
                        {msg.role === 'assistant' && (
                          <ProviderBadge
                            providerLabel={msg.providerLabel}
                            modelLabel={msg.modelLabel}
                            freeTierStatus={msgCatalogModel?.freeTierStatus}
                            isLocal={msgCatalogProvider?.isLocal}
                            fallbackFrom={msg.fallbackFrom}
                            routingReason={msg.routingReason}
                          />
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {msg.role === 'assistant' && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleCopyMessage(msg.id, msg.content)}
                              title="Copy response"
                              className="text-on-surface-variant hover:text-primary cursor-pointer"
                            >
                              {copiedMsgId === msg.id ? (
                                <Check className="w-3.5 h-3.5 text-success" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => speakMessage(msg.content)}
                              title="Read response aloud"
                              className="text-on-surface-variant hover:text-primary cursor-pointer"
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>
                            {isLastMessage && !streaming && (
                              <button
                                type="button"
                                onClick={() => void handleRegenerateLast()}
                                title="Regenerate response"
                                className="text-on-surface-variant hover:text-primary cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        )}
                        <span className="tabular-nums">
                          {new Date(msg.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </div>

                    {/* Orchestration Steps */}
                    {msg.steps && msg.steps.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 text-[11px]">
                        {msg.steps.map((s) => (
                          <span
                            key={s.id}
                            className="px-2 py-0.5 rounded bg-surface-container text-on-surface-variant font-mono"
                          >
                            {s.agentName}: {s.action}
                          </span>
                        ))}
                      </div>
                    )}

                    <MarkdownRenderer content={msg.content} />

                    {msg.isPartial && (
                      <span className="font-mono text-[10px] text-warning">
                        Partial response (stream cancelled by user)
                      </span>
                    )}

                    {/* Executed Tools */}
                    {msg.toolResults && msg.toolResults.length > 0 && (
                      <div className="flex flex-col gap-1 pt-2 border-t border-outline-variant">
                        {msg.toolResults.map((tr, i) => (
                          <div
                            key={i}
                            className={`text-xs px-2.5 py-1.5 rounded font-mono ${
                              tr.ok ? 'glass-tint-emerald' : 'glass-tint-amber'
                            }`}
                          >
                            [{tr.name}] {tr.summary}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Interactive Approval Requests */}
                    {msg.pendingApprovals && msg.pendingApprovals.length > 0 && (
                      <div className="flex flex-col gap-2 pt-2 border-t border-outline-variant">
                        {msg.pendingApprovals.map((app) => (
                          <div key={app.id} className="glass-tint-amber rounded-lg p-3 flex flex-col gap-2">
                            <div className="flex items-center justify-between text-xs font-mono">
                              <span className="font-semibold">Approval Required: {app.toolName}</span>
                              <span className="uppercase">{app.status}</span>
                            </div>
                            <p className="text-xs text-on-surface-variant">{app.reason}</p>
                            <pre className="text-[11px] font-mono bg-surface-container p-2 rounded overflow-x-auto">
                              {JSON.stringify(app.args, null, 2)}
                            </pre>
                            {app.status === 'pending' && (
                              <div className="flex gap-2 justify-end">
                                <button
                                  type="button"
                                  onClick={() => handleApprovalDecision(msg.id, app, 'rejected')}
                                  className="px-3 py-1 rounded glass-btn text-xs cursor-pointer"
                                >
                                  Reject
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleApprovalDecision(msg.id, app, 'approved')}
                                  className="px-3 py-1 rounded glass-btn-primary text-on-primary text-xs inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Play className="w-3 h-3" />
                                  <span>Approve &amp; Execute</span>
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {msg.sources && msg.sources.length > 0 && (
                      <div className="text-[11px] text-on-surface-variant pt-1">
                        Sources: {msg.sources.map((s) => `${s.module}: ${s.title}`).join(' · ')}
                      </div>
                    )}
                  </div>
                );
              })}

              {streaming && (
                <div className="glass-panel rounded-xl p-3.5 border border-primary/40 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2 text-xs font-mono text-primary">
                    <span className="inline-flex items-center gap-2">
                      <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                      <span>
                        {activeRouteInfo
                          ? `Streaming ${getProviderDefinition(activeRouteInfo.selectedProviderId).name} · ${activeRouteInfo.selectedModelId}`
                          : 'Streaming orchestrated response...'}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => streamAbortRef.current?.abort()}
                      className="px-2 py-0.5 rounded glass-btn-rose text-danger inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Square className="w-3 h-3" />
                      <span>Stop</span>
                    </button>
                  </div>
                  {liveSteps.map((s) => (
                    <span key={s.id} className="text-[11px] font-mono text-on-surface-variant">
                      • {s.agentName}: {s.action}
                    </span>
                  ))}
                  {streamDraft && <MarkdownRenderer content={streamDraft} />}
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {lastFailedSubmission && !streaming && (
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg glass-tint-amber text-xs">
                <span className="text-warning">
                  Your previous prompt was preserved below after the upstream error.
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void executePromptSubmission(
                      lastFailedSubmission.promptText,
                      lastFailedSubmission.files,
                      false
                    )
                  }
                  className="px-2.5 py-1 rounded glass-btn text-xs font-label inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry Now</span>
                </button>
              </div>
            )}

            {/* Composer */}
            <form onSubmit={handleSend} className="flex flex-col gap-2 pt-2 border-t border-outline-variant">
              {attachedFiles.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {attachedFiles.map((f, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-surface-container text-xs font-mono"
                    >
                      <span>{f.name}</span>
                      <button
                        type="button"
                        onClick={() => setAttachedFiles((p) => p.filter((_, i) => i !== idx))}
                        className="cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="flex items-end gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Attach text, document, or image file"
                  className="h-10 w-10 rounded-lg glass-btn inline-flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Paperclip className="w-4 h-4" />
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".txt,.md,.csv,.json,.pdf,.ts,.py,image/png,image/jpeg,image/webp"
                  onChange={handleAttachFiles}
                  className="hidden"
                />
                <textarea
                  rows={2}
                  value={promptInput}
                  onChange={(e) => setPromptInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  placeholder={`Ask ${AGENT_META.find((a) => a.id === activeAgent)?.label}... (Enter to send)`}
                  className="flex-1 glass-input rounded-lg px-3 py-2 text-body-sm text-on-surface resize-none focus:border-primary focus:outline-none"
                />
                {streaming ? (
                  <button
                    type="button"
                    onClick={() => streamAbortRef.current?.abort()}
                    className="h-10 px-4 rounded-lg glass-btn-rose text-danger font-label text-label-sm inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Square className="w-4 h-4" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={isGuestSession}
                    className="h-10 px-4 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                    <span>Send</span>
                  </button>
                )}
              </div>
            </form>
          </section>
        </div>
      )}

      {subTab === 'compare' && (
        <CompareModelsPanel
          providers={catalogProviders}
          agentId={activeAgent}
          agentConfig={agentConfig}
          workspaceContext={workspaceSnapshotForCompare}
          initialPrompt={lastUserPromptText}
        />
      )}

      {subTab === 'library' && (
        <ModelLibrary
          providers={catalogProviders}
          refreshing={Boolean(refreshingProviderId)}
          onRefreshCatalog={handleRefreshCatalog}
          onUseModel={(pid, mid) => {
            if (activeConv) {
              v2.updateConversationMeta(activeConv.id, {
                providerId: pid,
                modelId: mid,
              });
            }
            setSubTab('chat');
            workspace.pushToast(`Selected ${getProviderDefinition(pid).name} · ${mid}`, 'primary');
          }}
        />
      )}

      {subTab === 'connections' && (
        <ProviderConnectionsPanel
          providers={catalogProviders}
          onTestProvider={handleTestProvider}
          onToggleProvider={handleToggleProvider}
          onRefreshCatalog={handleRefreshCatalog}
          onConfigureOllama={handleConfigureOllama}
          testingProviderId={testingProviderId}
          refreshingProviderId={refreshingProviderId}
        />
      )}

      {subTab === 'memory' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!memTitle.trim() || !memContent.trim()) return;
              v2.addMemoryItem({
                category: memCategory,
                title: memTitle.trim(),
                content: memContent.trim(),
                sourceRef: memSource.trim() || 'Manual entry',
                confidence: 1,
                relevance: 1,
              });
              setMemTitle('');
              setMemContent('');
              workspace.pushToast('Added AI persistent memory.', 'success');
            }}
            className="glass-panel rounded-xl p-4 flex flex-col gap-3 h-fit"
          >
            <div className="flex items-center gap-2">
              <Brain className="w-4 h-4 text-primary" />
              <h2 className="font-title text-title-sm text-on-surface">Store Persistent Memory</h2>
            </div>
            <select
              value={memCategory}
              onChange={(e) => setMemCategory(e.target.value as AIMemoryCategory)}
              className="glass-input rounded-lg px-3 py-2 text-body-sm text-on-surface"
            >
              {MEMORY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={memTitle}
              onChange={(e) => setMemTitle(e.target.value)}
              placeholder="Memory title (e.g. Q4 Revenue Goal)"
              className="glass-input rounded-lg px-3 py-2 text-body-sm text-on-surface"
            />
            <textarea
              rows={3}
              required
              value={memContent}
              onChange={(e) => setMemContent(e.target.value)}
              placeholder="Exact fact, preference, or constraint to retain..."
              className="glass-input rounded-lg px-3 py-2 text-body-sm text-on-surface"
            />
            <input
              type="text"
              value={memSource}
              onChange={(e) => setMemSource(e.target.value)}
              placeholder="Source reference"
              className="glass-input rounded-lg px-3 py-2 text-xs text-on-surface"
            />
            <button
              type="submit"
              className="py-2 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm cursor-pointer"
            >
              Save Memory
            </button>
          </form>

          <section className="lg:col-span-2 glass-panel rounded-xl p-4 flex flex-col gap-3">
            <h2 className="font-title text-title-sm text-on-surface">
              Categorized AI Memories ({data.memories.length})
            </h2>
            {data.memories.length === 0 ? (
              <EmptyState
                title="No Stored Memories Yet"
                description="Store standing preferences, key decisions, and strategic context so all 7 agents remain grounded across conversations."
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {data.memories.map((m) => (
                  <div key={m.id} className="glass-tint-slate rounded-lg p-3 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] uppercase text-primary">
                        {m.category.replace(/_/g, ' ')}
                      </span>
                      <button
                        type="button"
                        onClick={() => v2.deleteMemoryItem(m.id)}
                        className="text-on-surface-variant hover:text-danger cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <h3 className="font-title text-title-sm text-on-surface">{m.title}</h3>
                    <p className="text-body-sm text-on-surface-variant">{m.content}</p>
                    <p className="font-mono text-[10px] text-on-surface-variant mt-auto pt-1">
                      Source: {m.sourceRef} · Conf {Math.round(m.confidence * 100)}%
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {subTab === 'usage' && (
        <QuotaStatusPanel
          summary={usageSummary}
          loading={loadingUsage}
          onRefresh={loadUsage}
          sessionUsageRecords={data.usageRecords}
        />
      )}

      <ConfirmDialogModal
        open={Boolean(deleteConvId)}
        title="Delete Conversation?"
        description="This removes all messages and approval history inside this conversation thread."
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleteConvId(null)}
        onConfirm={() => {
          if (deleteConvId) v2.deleteConversation(deleteConvId);
          setDeleteConvId(null);
        }}
      />
    </main>
  );
};
