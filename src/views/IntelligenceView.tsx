import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Brain,
  Cpu,
  History,
  Laptop,
  MessageSquare,
  Mic,
  QrCode,
  RotateCcw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { usePilot } from '../context/PilotContext';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  DEFAULT_AGENT_SETTINGS,
  getProviderDefinition,
  isProviderActive,
  type AgentProviderId,
} from '../lib/agentProviders';
import {
  deleteUserProviderKey,
  fetchAiCatalog,
  fetchAiUsageSummary,
  refreshAiCatalog,
  saveUserProviderKey,
  streamByokAgentTurn,
  testAiProvider,
  testByokProvider,
} from '../lib/ai/aiApiClient';
import type { AIUsageSummaryResponse, ProviderCatalogEntry } from '../lib/ai/aiTypes';
import {
  buildMemorySystemContext,
  buildModelLibraryCatalog,
  type ProviderKeyConfig,
} from '../lib/ai/intelligenceHubLogic';
import { buildUnifiedContextSnapshot, streamAgentTurn } from '../lib/aiOrchestratorClient';
import { HeimdalWorkspaceBar } from '../components/intelligence/HeimdalWorkspaceBar';
import { HubAgentMemory } from '../components/intelligence/HubAgentMemory';
import { HubChatMenu, type AttachedChatFile } from '../components/intelligence/HubChatMenu';
import { HubCreditsMetrics } from '../components/intelligence/HubCreditsMetrics';
import { HubModelLibrary } from '../components/intelligence/HubModelLibrary';
import {
  PilotApprovalsPanel,
  PilotAuditPanel,
  PilotDevicesPanel,
  PilotVoicePanel,
} from './PilotView';

export type HubTabId =
  | 'chat'
  | 'devices'
  | 'approvals'
  | 'voice'
  | 'audit'
  | 'library'
  | 'memory'
  | 'usage';

interface IntelligenceViewProps {
  initialTab?: HubTabId;
  tabRequestNonce?: number;
}

const PERSISTED_KEYS_STORAGE = 'heimdal_byok_keys_v1';
const CREDIT_BUDGET_STORAGE = 'heimdal_ai_credit_budget_usd';

function loadPersistedPluggedKeys(): Partial<Record<AgentProviderId, ProviderKeyConfig>> {
  try {
    const rawLocal = window.localStorage.getItem(PERSISTED_KEYS_STORAGE);
    if (rawLocal) {
      const parsed = JSON.parse(rawLocal);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Partial<Record<AgentProviderId, ProviderKeyConfig>>;
      }
    }
    // Migrate legacy sessionStorage entries so existing plugged keys stay saved across restarts
    const rawSession = window.sessionStorage.getItem(PERSISTED_KEYS_STORAGE);
    if (rawSession) {
      const parsed = JSON.parse(rawSession);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        window.localStorage.setItem(PERSISTED_KEYS_STORAGE, rawSession);
        window.sessionStorage.removeItem(PERSISTED_KEYS_STORAGE);
        return parsed as Partial<Record<AgentProviderId, ProviderKeyConfig>>;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return {};
}

function savePersistedPluggedKeys(keys: Partial<Record<AgentProviderId, ProviderKeyConfig>>): void {
  try {
    window.localStorage.setItem(PERSISTED_KEYS_STORAGE, JSON.stringify(keys));
  } catch {
    // Ignore storage quota issues
  }
}

function loadCreditBudgetUsd(): number {
  try {
    const raw = window.localStorage.getItem(CREDIT_BUDGET_STORAGE);
    const num = Number(raw);
    if (Number.isFinite(num) && num > 0) return num;
  } catch {
    // Ignore storage read errors
  }
  return 10;
}

export const IntelligenceView: React.FC<IntelligenceViewProps> = ({
  initialTab = 'chat',
  tabRequestNonce = 0,
}) => {
  const { user, guestMode } = useAuth();
  const workspace = useWorkspace();
  const v2 = useHeimdalV2();
  const {
    devices,
    pendingApprovals,
    auditLog,
    undoStack,
    startPairingFlow,
    undoAction,
  } = usePilot();
  const { data } = v2;
  const agentConfig = workspace.state.settings.agent ?? DEFAULT_AGENT_SETTINGS;

  const isAuthenticated = Boolean(user) && !guestMode;

  const [activeTab, setActiveTab] = useState<HubTabId>(initialTab);
  const [configureProviderId, setConfigureProviderId] = useState<AgentProviderId | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, tabRequestNonce]);

  const [serverProviders, setServerProviders] = useState<ProviderCatalogEntry[]>([]);
  const [pluggedKeys, setPluggedKeys] = useState<Partial<Record<AgentProviderId, ProviderKeyConfig>>>(
    () => loadPersistedPluggedKeys()
  );
  const [testingProviderId, setTestingProviderId] = useState<AgentProviderId | null>(null);
  const [refreshingCatalog, setRefreshingCatalog] = useState(false);

  const [streaming, setStreaming] = useState(false);
  const [streamDraft, setStreamDraft] = useState('');
  const [chatError, setChatError] = useState<string | null>(null);
  const [lastSubmission, setLastSubmission] = useState<{
    text: string;
    files: AttachedChatFile[];
  } | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [serverUsageSummary, setServerUsageSummary] = useState<AIUsageSummaryResponse | null>(null);
  const [loadingUsage, setLoadingUsage] = useState(false);
  const [monthlyBudgetUsd, setMonthlyBudgetUsd] = useState<number>(() => loadCreditBudgetUsd());

  // Persist plugged-in BYOK keys in localStorage so reloads and APK restarts keep saved keys
  useEffect(() => {
    savePersistedPluggedKeys(pluggedKeys);
  }, [pluggedKeys]);

  const handleUpdateMonthlyBudgetUsd = useCallback((nextBudget: number) => {
    setMonthlyBudgetUsd(nextBudget);
    try {
      window.localStorage.setItem(CREDIT_BUDGET_STORAGE, String(nextBudget));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const loadAuthenticatedCatalog = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await fetchAiCatalog(agentConfig.apiBaseUrl);
      setServerProviders(res.providers);
    } catch {
      // Fallback gracefully to static catalog + client BYOK keys
    }
  }, [isAuthenticated, agentConfig.apiBaseUrl]);

  const loadAuthenticatedUsage = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoadingUsage(true);
    try {
      const summary = await fetchAiUsageSummary(agentConfig.apiBaseUrl);
      setServerUsageSummary(summary);
    } catch {
      // Use local session usage records cleanly
    } finally {
      setLoadingUsage(false);
    }
  }, [isAuthenticated, agentConfig.apiBaseUrl]);

  useEffect(() => {
    void loadAuthenticatedCatalog();
  }, [loadAuthenticatedCatalog]);

  useEffect(() => {
    if (activeTab === 'usage' && isAuthenticated) {
      void loadAuthenticatedUsage();
    }
  }, [activeTab, isAuthenticated, loadAuthenticatedUsage]);

  const allProviders = useMemo(
    () =>
      buildModelLibraryCatalog({
        serverProviders,
        pluggedKeys,
      }),
    [serverProviders, pluggedKeys]
  );

  // Only expose active providers (NVIDIA NIM); all others appear under Settings -> Coming Soon
  const providers = useMemo(
    () => allProviders.filter((p) => isProviderActive(p.id)),
    [allProviders]
  );

  const activeProviderId: AgentProviderId = isProviderActive(agentConfig.provider)
    ? agentConfig.provider
    : providers[0]?.id ?? 'nvidia';

  const activeProviderEntry = useMemo(
    () => providers.find((p) => p.id === activeProviderId) ?? providers[0],
    [providers, activeProviderId]
  );

  const activeModelId = useMemo(() => {
    if (isProviderActive(agentConfig.provider) && agentConfig.model) {
      return agentConfig.model;
    }
    return (
      activeProviderEntry?.models[0]?.modelId ??
      getProviderDefinition(activeProviderId).models[0]?.id ??
      'meta/llama-3.3-70b-instruct'
    );
  }, [agentConfig.provider, agentConfig.model, activeProviderEntry, activeProviderId]);

  const activeConversation = useMemo(() => {
    if (data.conversations.length === 0) return null;
    return (
      data.conversations.find((c) => c.id === data.activeConversationId) ?? data.conversations[0]
    );
  }, [data.conversations, data.activeConversationId]);

  const activeMemoryCount = useMemo(() => {
    const now = Date.now();
    return data.memories.filter((m) => !m.expiresAt || new Date(m.expiresAt).getTime() > now)
      .length;
  }, [data.memories]);

  const undoByActionId = useMemo(
    () => new Map(undoStack.map((u) => [u.actionId, u])),
    [undoStack]
  );

  const recentActions = useMemo(() => auditLog.slice(0, 4), [auditLog]);

  const handleSelectModel = useCallback(
    (providerId: AgentProviderId, modelId: string) => {
      workspace.updateSettings({
        agent: {
          ...agentConfig,
          provider: providerId,
          model: modelId,
          routingMode: 'manual',
        },
      });
      setChatError(null);
    },
    [workspace, agentConfig]
  );

  const handleSaveProviderKey = useCallback(
    async (
      providerId: AgentProviderId,
      input: { apiKey?: string; secondaryKey?: string; baseUrl?: string }
    ): Promise<{ syncedToCloud: boolean; notice?: string; syncWarning?: string }> => {
      const nowIso = new Date().toISOString();
      const baseEntry: ProviderKeyConfig = {
        apiKey: input.apiKey || undefined,
        secondaryKey: input.secondaryKey || undefined,
        baseUrl: input.baseUrl || undefined,
        updatedAt: nowIso,
        lastTestOk: undefined,
        lastTestMessage: 'Saved on this device. Click Test to verify connectivity.',
      };

      setPluggedKeys((prev) => {
        const next = { ...prev, [providerId]: baseEntry };
        savePersistedPluggedKeys(next);
        return next;
      });

      if (isAuthenticated) {
        try {
          const res = await saveUserProviderKey(
            {
              provider: providerId,
              apiKey: input.apiKey,
              secondaryKey: input.secondaryKey,
              baseUrl: input.baseUrl,
            },
            agentConfig.apiBaseUrl
          );
          setServerProviders(res.catalog.providers);
          setPluggedKeys((prev) => {
            const existing = prev[providerId] ?? baseEntry;
            const next = {
              ...prev,
              [providerId]: {
                ...existing,
                lastTestMessage: 'Saved on this device and synced to your account. Click Test to verify connectivity.',
              },
            };
            savePersistedPluggedKeys(next);
            return next;
          });
          return { syncedToCloud: true };
        } catch (err) {
          const reason = err instanceof Error ? err.message : 'Unable to sync to server.';
          const syncWarning = `Cloud sync skipped: ${reason}`;
          const notice = `Key saved on this device and ready to use. ${syncWarning}`;
          setPluggedKeys((prev) => {
            const existing = prev[providerId] ?? baseEntry;
            const next = {
              ...prev,
              [providerId]: {
                ...existing,
                lastTestMessage: notice,
              },
            };
            savePersistedPluggedKeys(next);
            return next;
          });
          return { syncedToCloud: false, notice: 'Key saved on this device and ready to use.', syncWarning };
        }
      }
      return { syncedToCloud: false };
    },
    [isAuthenticated, agentConfig.apiBaseUrl]
  );

  const handleClearProviderKey = useCallback(
    async (providerId: AgentProviderId) => {
      setPluggedKeys((prev) => {
        const next = { ...prev };
        delete next[providerId];
        savePersistedPluggedKeys(next);
        return next;
      });
      if (isAuthenticated) {
        try {
          const res = await deleteUserProviderKey(providerId, agentConfig.apiBaseUrl);
          setServerProviders(res.catalog.providers);
        } catch {
          // Local key already cleared cleanly
        }
      }
    },
    [isAuthenticated, agentConfig.apiBaseUrl]
  );

  const handleTestProviderKey = useCallback(
    async (providerId: AgentProviderId, modelId?: string) => {
      setTestingProviderId(providerId);
      const clientCred = pluggedKeys[providerId];
      try {
        const result =
          clientCred && (clientCred.apiKey || clientCred.baseUrl)
            ? await testByokProvider(
                {
                  provider: providerId,
                  model: modelId,
                  apiKey: clientCred.apiKey,
                  secondaryKey: clientCred.secondaryKey,
                  baseUrl: clientCred.baseUrl,
                },
                agentConfig.apiBaseUrl
              )
            : await testAiProvider(providerId, modelId, agentConfig.apiBaseUrl);

        setPluggedKeys((prev) => {
          const existing = prev[providerId];
          const next = {
            ...prev,
            [providerId]: {
              ...(existing ?? {}),
              updatedAt: new Date().toISOString(),
              lastTestOk: result.ok,
              lastLatencyMs: result.latencyMs,
              lastTestMessage: result.message,
            },
          };
          savePersistedPluggedKeys(next);
          return next;
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Connection test failed.';
        setPluggedKeys((prev) => {
          const next = {
            ...prev,
            [providerId]: {
              ...(prev[providerId] ?? {}),
              updatedAt: new Date().toISOString(),
              lastTestOk: false,
              lastTestMessage: message,
            },
          };
          savePersistedPluggedKeys(next);
          return next;
        });
      } finally {
        setTestingProviderId(null);
      }
    },
    [pluggedKeys, agentConfig.apiBaseUrl]
  );

  const handleRefreshCatalog = useCallback(async () => {
    if (!isAuthenticated) return;
    setRefreshingCatalog(true);
    try {
      const res = await refreshAiCatalog(undefined, agentConfig.apiBaseUrl);
      setServerProviders(res.catalog.providers);
    } finally {
      setRefreshingCatalog(false);
    }
  }, [isAuthenticated, agentConfig.apiBaseUrl]);

  const handleCreateConversation = useCallback(() => {
    const conv = v2.createConversation('executive', `Chat ${data.conversations.length + 1}`);
    v2.setActiveConversation(conv.id);
    setChatError(null);
  }, [v2, data.conversations.length]);

  const handleOpenLibraryForProvider = useCallback((providerId: AgentProviderId) => {
    setConfigureProviderId(providerId);
    setActiveTab('library');
  }, []);

  const executeChatTurn = useCallback(
    async (text: string, files: AttachedChatFile[], appendUserTurn: boolean) => {
      setChatError(null);
      setLastSubmission({ text, files });

      let conv = activeConversation;
      if (!conv) {
        conv = v2.createConversation('executive', text.slice(0, 42) || 'AI Chat');
        v2.setActiveConversation(conv.id);
      } else if (conv.messages.length === 0 && text.trim()) {
        v2.renameConversation(conv.id, text.trim().slice(0, 46));
      }

      const clientCred = pluggedKeys[activeProviderId];
      const hasClientKey = Boolean(
        activeProviderId === 'ollama' || activeProviderId === 'custom'
          ? clientCred?.baseUrl?.trim()
          : activeProviderId === 'cloudflare'
          ? clientCred?.apiKey?.trim() && clientCred?.secondaryKey?.trim()
          : clientCred?.apiKey?.trim()
      );

      if (appendUserTurn) {
        v2.appendMessageToConversation(conv.id, {
          role: 'user',
          agentId: 'executive',
          content: text || `[Attached ${files.map((f) => f.name).join(', ')}]`,
          attachments: files.map((f) => ({
            name: f.name,
            mimeType: f.mimeType,
            sizeBytes: f.sizeBytes,
            excerpt: f.textContent?.slice(0, 200),
          })),
          providerId: activeProviderId,
          modelId: activeModelId,
        });
      }

      if (!hasClientKey && !isAuthenticated) {
        setChatError(
          `No API key configured for ${activeProviderEntry?.name ?? activeProviderId}. Plug in your API key in Models & Keys to chat.`
        );
        return;
      }

      const memoryBlock = buildMemorySystemContext(data.memories);
      const effectiveConfig = {
        ...agentConfig,
        provider: activeProviderId,
        model: activeModelId,
        routingMode: 'manual' as const,
        customContext: [
          agentConfig.customContext?.trim(),
          memoryBlock ? `Persistent AI Agent Memories:\n${memoryBlock}` : '',
        ]
          .filter(Boolean)
          .join('\n\n'),
      };

      const historyMessages = (appendUserTurn
        ? [
            ...conv.messages,
            {
              id: `user_${Date.now()}`,
              role: 'user' as const,
              content: text || 'Review attached files.',
              createdAt: new Date().toISOString(),
            },
          ]
        : conv.messages
      )
        .slice(-24)
        .map((m, idx, arr) => ({
          id: m.id,
          role: (m.role === 'system' ? 'assistant' : m.role) as 'user' | 'assistant' | 'tool',
          text: m.content,
          ...(idx === arr.length - 1 && files.length > 0 ? { attachments: files } : {}),
        }));

      const workspaceSnapshot = buildUnifiedContextSnapshot(workspace, v2);
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setStreaming(true);
      setStreamDraft('');
      const startedAt = Date.now();

      try {
        const result = hasClientKey
          ? await streamByokAgentTurn({
              provider: activeProviderId,
              model: activeModelId,
              apiKey: clientCred?.apiKey,
              secondaryKey: clientCred?.secondaryKey,
              baseUrl: clientCred?.baseUrl,
              apiBaseUrl: agentConfig.apiBaseUrl,
              agentConfig: effectiveConfig,
              workspaceContext: workspaceSnapshot,
              messages: historyMessages,
              abortSignal: controller.signal,
              onDelta: (chunk) => setStreamDraft((prev) => prev + chunk),
            })
          : await streamAgentTurn(
              {
                provider: activeProviderId,
                model: activeModelId,
                routingMode: 'manual',
                taskProfile: 'general',
                agentId: 'executive',
                agentConfig: effectiveConfig,
                workspaceContext: workspaceSnapshot,
                messages: historyMessages,
              },
              (chunk) => setStreamDraft((prev) => prev + chunk),
              () => {},
              { abortSignal: controller.signal }
            );

        v2.appendMessageToConversation(conv.id, {
          role: 'assistant',
          agentId: 'executive',
          content: result.replyText || 'Done.',
          providerId: result.providerUsed,
          modelId: result.modelUsed,
          tokenEstimate: result.usage.inputTokens + result.usage.outputTokens,
        });

        v2.logAIUsage({
          providerId: result.providerUsed,
          modelId: result.modelUsed,
          agentId: 'executive',
          inputTokens: result.usage.inputTokens,
          outputTokens: result.usage.outputTokens,
          estimatedCostUsd: result.usage.estimatedCostUsd,
          latencyMs: result.usage.latencyMs,
          status: 'ok',
        });

        setLastSubmission(null);
      } catch (err) {
        if (controller.signal.aborted) {
          setChatError('Generation stopped.');
        } else {
          const message = err instanceof Error ? err.message : 'Unable to reach AI provider.';
          setChatError(message);
          v2.logAIUsage({
            providerId: activeProviderId,
            modelId: activeModelId,
            agentId: 'executive',
            inputTokens: 0,
            outputTokens: 0,
            estimatedCostUsd: 0,
            latencyMs: Date.now() - startedAt,
            status: 'error',
          });
        }
      } finally {
        abortControllerRef.current = null;
        setStreaming(false);
        setStreamDraft('');
      }
    },
    [
      activeConversation,
      v2,
      pluggedKeys,
      activeProviderId,
      activeModelId,
      isAuthenticated,
      activeProviderEntry,
      data.memories,
      agentConfig,
      workspace,
    ]
  );

  const handleSendMessage = useCallback(
    async (text: string, files: AttachedChatFile[]) => {
      await executeChatTurn(text, files, true);
    },
    [executeChatTurn]
  );

  const handleStopStreaming = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const handleRetryLast = useCallback(() => {
    if (!lastSubmission || streaming) return;
    void executeChatTurn(lastSubmission.text, lastSubmission.files, false);
  }, [lastSubmission, streaming, executeChatTurn]);

  const tabs: { id: HubTabId; label: string; icon: React.FC<{ className?: string }>; badge?: number }[] = [
    { id: 'chat', label: 'Chat', icon: MessageSquare },
    { id: 'devices', label: 'Devices', icon: Laptop, badge: devices.length || undefined },
    {
      id: 'approvals',
      label: 'Approvals',
      icon: ShieldCheck,
      badge: pendingApprovals.length || undefined,
    },
    { id: 'voice', label: 'Voice', icon: Mic },
    { id: 'audit', label: 'Audit', icon: History },
    { id: 'library', label: 'Models & Keys', icon: Cpu },
    { id: 'memory', label: 'Memory', icon: Brain, badge: data.memories.length || undefined },
    { id: 'usage', label: 'Usage', icon: BarChart3 },
  ];

  return (
    <main className="flex-1 min-w-0 p-4 sm:p-5 lg:p-gutter-xl flex flex-col gap-4 max-w-[1440px] w-full mx-auto">
      <HeimdalWorkspaceBar
        activeProviderName={activeProviderEntry?.name ?? activeProviderId}
        activeModelId={activeModelId}
        providerConfigured={Boolean(activeProviderEntry?.configured)}
        onJumpToTab={(tab) => setActiveTab(tab)}
      />

      {/* Unified single-line workspace navigation */}
      <nav
        role="tablist"
        aria-label="Heimdal AI workspace sections"
        className="flex items-center gap-1 p-1 rounded-xl bg-surface-container border border-outline-variant overflow-x-auto max-w-full self-start"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const selected = activeTab === tab.id;
          const isApprovalAlert = tab.id === 'approvals' && pendingApprovals.length > 0;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                selected
                  ? 'bg-primary text-on-primary'
                  : isApprovalAlert
                  ? 'text-warning hover:text-on-surface'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    selected
                      ? 'text-on-primary/90'
                      : isApprovalAlert
                      ? 'text-warning'
                      : 'text-on-surface-variant'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Active Workspace Section */}
      {activeTab === 'chat' && (
        <div className="flex flex-col gap-4 min-w-0">
          <HubChatMenu
            conversations={data.conversations}
            activeConversation={activeConversation}
            providers={providers}
            activeProviderId={activeProviderId}
            activeModelId={activeModelId}
            activeMemoryCount={activeMemoryCount}
            streaming={streaming}
            streamDraft={streamDraft}
            chatError={chatError}
            onSelectConversation={v2.setActiveConversation}
            onCreateConversation={handleCreateConversation}
            onRenameConversation={v2.renameConversation}
            onDeleteConversation={v2.deleteConversation}
            onSelectModel={handleSelectModel}
            onOpenModelLibraryForKey={handleOpenLibraryForProvider}
            onOpenMemoryTab={() => setActiveTab('memory')}
            onSendMessage={handleSendMessage}
            onStopStreaming={handleStopStreaming}
            onRetryLast={handleRetryLast}
          />

          {/* Compact Operational Strip: Paired Devices + Recent Pilot & Platform Actions */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-headline text-sm font-semibold text-on-surface">
                  Paired Devices
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('devices')}
                  className="text-xs text-primary hover:underline cursor-pointer whitespace-nowrap"
                >
                  Manage all
                </button>
              </div>

              {devices.length === 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-3 py-1">
                  <p className="text-xs text-on-surface-variant">
                    No Windows PC or Android companion paired yet. Run{' '}
                    <code className="font-mono text-on-surface">Start Heimdal.cmd</code> to link your PC.
                  </p>
                  <button
                    type="button"
                    onClick={() => void startPairingFlow()}
                    className="min-h-[34px] px-3 rounded-lg glass-btn text-xs text-on-surface inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <QrCode className="w-3.5 h-3.5 text-primary" />
                    <span>Pair (QR)</span>
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-outline-variant">
                  {devices.slice(0, 3).map((dev) => (
                    <div key={dev.deviceId} className="py-2 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {dev.platform === 'android' ? (
                          <Smartphone className="w-4 h-4 text-primary shrink-0" />
                        ) : (
                          <Laptop className="w-4 h-4 text-primary shrink-0" />
                        )}
                        <span className="text-xs font-medium text-on-surface truncate">
                          {dev.name}
                        </span>
                      </div>
                      <span className="text-xs text-on-surface-variant shrink-0">
                        {dev.online ? 'Connected' : 'Offline'} · {dev.safetyPolicy.replace(/_/g, ' ')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-headline text-sm font-semibold text-on-surface">
                  Recent Platform &amp; PC Actions
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('audit')}
                  className="text-xs text-primary hover:underline cursor-pointer whitespace-nowrap"
                >
                  Full audit log
                </button>
              </div>

              {recentActions.length === 0 ? (
                <p className="text-xs text-on-surface-variant py-1">
                  Commands run from the top bar or Voice HUD appear here with instant Undo for platform changes.
                </p>
              ) : (
                <div className="divide-y divide-outline-variant">
                  {recentActions.map((row) => {
                    const undoEntry = undoByActionId.get(row.actionId);
                    return (
                      <div key={row.actionId} className="py-2 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-on-surface truncate">
                            {row.summary}
                          </p>
                          <p className="text-[11px] font-mono text-on-surface-variant tabular-nums">
                            {row.domain === 'platform' ? 'Platform' : 'PC'} · {row.status.replace(/_/g, ' ')}
                          </p>
                        </div>
                        {undoEntry && row.status !== 'undone' && (
                          <button
                            type="button"
                            onClick={() => undoAction(row.actionId)}
                            className="min-h-[28px] px-2.5 rounded-lg glass-btn text-xs text-primary inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Undo</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {activeTab === 'devices' && <PilotDevicesPanel />}
      {activeTab === 'approvals' && <PilotApprovalsPanel />}
      {activeTab === 'voice' && <PilotVoicePanel />}
      {activeTab === 'audit' && <PilotAuditPanel />}

      {activeTab === 'library' && (
        <HubModelLibrary
          providers={providers}
          activeProviderId={activeProviderId}
          activeModelId={activeModelId}
          initialConfigureProviderId={configureProviderId}
          onClearInitialConfigure={() => setConfigureProviderId(null)}
          onSelectModel={(pid, mid) => {
            handleSelectModel(pid, mid);
          }}
          onSaveProviderKey={handleSaveProviderKey}
          onClearProviderKey={handleClearProviderKey}
          onTestProviderKey={handleTestProviderKey}
          onRefreshCatalog={handleRefreshCatalog}
          refreshingCatalog={refreshingCatalog}
          testingProviderId={testingProviderId}
          canRefreshCatalog={isAuthenticated}
        />
      )}

      {activeTab === 'memory' && (
        <HubAgentMemory
          memories={data.memories}
          onAddMemory={(item) =>
            v2.addMemoryItem({
              ...item,
              sourceRef: 'ai_intelligence_hub',
              confidence: 1,
              relevance: 1,
            })
          }
          onUpdateMemory={(id, patch) => v2.updateMemoryItem(id, patch)}
          onDeleteMemory={(id) => v2.deleteMemoryItem(id)}
        />
      )}

      {activeTab === 'usage' && (
        <HubCreditsMetrics
          usageRecords={data.usageRecords}
          serverSummary={serverUsageSummary}
          monthlyBudgetUsd={monthlyBudgetUsd}
          onUpdateMonthlyBudgetUsd={handleUpdateMonthlyBudgetUsd}
          onRefreshServerSummary={isAuthenticated ? loadAuthenticatedUsage : undefined}
          refreshing={loadingUsage}
        />
      )}
    </main>
  );
};
