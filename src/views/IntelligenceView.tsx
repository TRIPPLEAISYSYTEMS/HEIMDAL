import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Brain, Cpu, MessageSquare } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { useWorkspace } from '../context/WorkspaceContext';
import { DEFAULT_AGENT_SETTINGS, type AgentProviderId } from '../lib/agentProviders';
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
import { HubAgentMemory } from '../components/intelligence/HubAgentMemory';
import { HubChatMenu, type AttachedChatFile } from '../components/intelligence/HubChatMenu';
import { HubCreditsMetrics } from '../components/intelligence/HubCreditsMetrics';
import { HubModelLibrary } from '../components/intelligence/HubModelLibrary';

type HubTabId = 'chat' | 'library' | 'memory' | 'usage';

const SESSION_KEYS_STORAGE = 'heimdal_byok_keys_v1';
const CREDIT_BUDGET_STORAGE = 'heimdal_ai_credit_budget_usd';

function loadSessionPluggedKeys(): Partial<Record<AgentProviderId, ProviderKeyConfig>> {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEYS_STORAGE);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Partial<Record<AgentProviderId, ProviderKeyConfig>>;
    }
  } catch {
    // Ignore storage read errors
  }
  return {};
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

export const IntelligenceView: React.FC = () => {
  const { user, guestMode } = useAuth();
  const workspace = useWorkspace();
  const v2 = useHeimdalV2();
  const { data } = v2;
  const agentConfig = workspace.state.settings.agent ?? DEFAULT_AGENT_SETTINGS;

  const isAuthenticated = Boolean(user) && !guestMode;

  const [activeTab, setActiveTab] = useState<HubTabId>('chat');
  const [configureProviderId, setConfigureProviderId] = useState<AgentProviderId | null>(null);

  const [serverProviders, setServerProviders] = useState<ProviderCatalogEntry[]>([]);
  const [pluggedKeys, setPluggedKeys] = useState<Partial<Record<AgentProviderId, ProviderKeyConfig>>>(
    () => loadSessionPluggedKeys()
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

  // Persist plugged-in BYOK keys in browser sessionStorage so reloads keep active session setup
  useEffect(() => {
    try {
      window.sessionStorage.setItem(SESSION_KEYS_STORAGE, JSON.stringify(pluggedKeys));
    } catch {
      // Ignore storage quota issues
    }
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

  const providers = useMemo(
    () =>
      buildModelLibraryCatalog({
        serverProviders,
        pluggedKeys,
      }),
    [serverProviders, pluggedKeys]
  );

  const activeProviderId = agentConfig.provider;
  const activeModelId = agentConfig.model;

  const activeProviderEntry = useMemo(
    () => providers.find((p) => p.id === activeProviderId) ?? providers[0],
    [providers, activeProviderId]
  );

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
    ) => {
      const nowIso = new Date().toISOString();
      setPluggedKeys((prev) => ({
        ...prev,
        [providerId]: {
          apiKey: input.apiKey || undefined,
          secondaryKey: input.secondaryKey || undefined,
          baseUrl: input.baseUrl || undefined,
          updatedAt: nowIso,
          lastTestOk: undefined,
          lastTestMessage: 'Saved for this session. Click Test to verify connectivity.',
        },
      }));

      if (isAuthenticated) {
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
      }
    },
    [isAuthenticated, agentConfig.apiBaseUrl]
  );

  const handleClearProviderKey = useCallback(
    async (providerId: AgentProviderId) => {
      setPluggedKeys((prev) => {
        const next = { ...prev };
        delete next[providerId];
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
          return {
            ...prev,
            [providerId]: {
              ...(existing ?? {}),
              updatedAt: new Date().toISOString(),
              lastTestOk: result.ok,
              lastLatencyMs: result.latencyMs,
              lastTestMessage: result.message,
            },
          };
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Connection test failed.';
        setPluggedKeys((prev) => ({
          ...prev,
          [providerId]: {
            ...(prev[providerId] ?? {}),
            updatedAt: new Date().toISOString(),
            lastTestOk: false,
            lastTestMessage: message,
          },
        }));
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
          `No API key configured for ${activeProviderEntry?.name ?? activeProviderId}. Plug in your API key in Model Library & Keys to chat.`
        );
        return;
      }

      const memoryBlock = buildMemorySystemContext(data.memories);
      const effectiveConfig = {
        ...agentConfig,
        provider: activeProviderId,
        model: activeModelId,
        routingMode: 'manual' as const,
        customContext: [agentConfig.customContext?.trim(), memoryBlock ? `Persistent AI Agent Memories:\n${memoryBlock}` : '']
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

  return (
    <main className="flex-1 min-w-0 p-4 sm:p-5 lg:p-gutter-xl flex flex-col gap-4 sm:gap-gutter-lg">
      {/* Focused Header with ONLY the 4 requested hub sections */}
      <header className="glass-panel rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-title text-title-md text-on-surface">
            AI Intelligence &amp; Multi-Model Hub
          </h1>
          <p className="font-mono text-xs text-on-surface-variant mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>{activeProviderEntry?.name ?? activeProviderId}</span>
            <span aria-hidden="true">·</span>
            <span className="break-all">{activeModelId}</span>
            <span aria-hidden="true">·</span>
            <span className={activeProviderEntry?.configured ? 'text-success' : 'text-warning'}>
              {activeProviderEntry?.configured ? 'Key Connected' : 'No API Key'}
            </span>
          </p>
        </div>

        <nav
          aria-label="AI Intelligence sections"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-surface-container p-1 border border-outline-variant max-w-full"
        >
          {(
            [
              { id: 'chat', label: 'AI Chat', icon: MessageSquare },
              { id: 'library', label: 'Model Library & Keys', icon: Cpu },
              { id: 'memory', label: `Agent Memory (${data.memories.length})`, icon: Brain },
              { id: 'usage', label: 'Credits & Usage', icon: BarChart3 },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-label inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  selected
                    ? 'glass-btn-cyan text-primary'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </header>

      {activeTab === 'chat' && (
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
      )}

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
