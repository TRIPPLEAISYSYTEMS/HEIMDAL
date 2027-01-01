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
import { useSectionNav } from '../context/SectionNavContext';
import {
  DEFAULT_AGENT_SETTINGS,
  getProviderDefinition,
  isProviderActive,
  type AgentProviderId,
} from '../lib/agentProviders';
import {
  deleteUserProviderKey,
  discoverByokModels,
  fetchAiCatalog,
  fetchAiUsageSummary,
  refreshAiCatalog,
  saveRoutingConfig,
  saveUserProviderKey,
  StreamApiError,
  streamByokAgentTurn,
  testAiProvider,
  testByokProvider,
} from '../lib/ai/aiApiClient';
import {
  DEFAULT_OMNIROUTE_COMBO,
  loadRoutingKeyBundle,
  ROUTING_BUNDLE_UPDATED_EVENT,
  saveRoutingKeyBundle,
  splitRoutingApiKeys,
  type KeyProbeResult,
  type RoutingKeyBundle,
} from '../lib/ai/routingKeyBundle';
import type { AIUsageSummaryResponse, ModelDescriptor, ProviderCatalogEntry } from '../lib/ai/aiTypes';
import {
  buildMemorySystemContext,
  buildModelLibraryCatalog,
  type ProviderKeyConfig,
} from '../lib/ai/intelligenceHubLogic';
import {
  buildUnifiedContextSnapshot,
  processOrchestratedToolCalls,
  streamAgentTurn,
} from '../lib/aiOrchestratorClient';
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
const DISCOVERED_MODELS_STORAGE = 'heimdal_discovered_models_v1';
const CREDIT_BUDGET_STORAGE = 'heimdal_ai_credit_budget_usd';
const DISCOVERY_TTL_MS = 6 * 60 * 60 * 1000;
const RETIRED_NVIDIA_MODELS = new Set([
  'meta/llama-3.3-70b-instruct',
  'deepseek-ai/deepseek-r1',
]);

interface DiscoveredModelsCacheEntry {
  models: ModelDescriptor[];
  fetchedAt: string;
  source?: string;
}

type DiscoveredModelsCache = Partial<Record<AgentProviderId, DiscoveredModelsCacheEntry>>;

function loadDiscoveredModelsCache(): DiscoveredModelsCache {
  try {
    const raw = window.localStorage.getItem(DISCOVERED_MODELS_STORAGE);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as DiscoveredModelsCache;
    }
  } catch {
    // Ignore storage read errors
  }
  return {};
}

function saveDiscoveredModelsCache(cache: DiscoveredModelsCache): void {
  try {
    window.localStorage.setItem(DISCOVERED_MODELS_STORAGE, JSON.stringify(cache));
  } catch {
    // Ignore storage quota issues
  }
}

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
    wsConnected,
    startPairingFlow,
    undoAction,
    syncRoutingKeysToDevices,
    requestRoutingKeysFromDevices,
    dispatchAction,
    emergencyStop,
  } = usePilot();
  const { data } = v2;
  const agentConfig = workspace.state.settings.agent ?? DEFAULT_AGENT_SETTINGS;

  const isAuthenticated = Boolean(user) && !guestMode;

  const { subTabs, setSubTab } = useSectionNav();
  const activeTab = subTabs.intelligence;
  const setActiveTab = useCallback(
    (next: HubTabId) => setSubTab('intelligence', next),
    [setSubTab]
  );
  const [configureProviderId, setConfigureProviderId] = useState<AgentProviderId | null>(null);

  useEffect(() => {
    if (tabRequestNonce && tabRequestNonce > 0) {
      setActiveTab(initialTab);
    }
  }, [initialTab, tabRequestNonce, setActiveTab]);

  const [serverProviders, setServerProviders] = useState<ProviderCatalogEntry[]>([]);
  const [pluggedKeys, setPluggedKeys] = useState<Partial<Record<AgentProviderId, ProviderKeyConfig>>>(
    () => loadPersistedPluggedKeys()
  );
  const [discoveredCache, setDiscoveredCache] = useState<DiscoveredModelsCache>(
    () => loadDiscoveredModelsCache()
  );
  const [detectingProviderId, setDetectingProviderId] = useState<AgentProviderId | null>(null);
  const [discoveryStatusByProvider, setDiscoveryStatusByProvider] = useState<
    Partial<Record<AgentProviderId, { ok: boolean; count?: number; message: string }>>
  >({});
  const autoDetectedOnceRef = useRef<Set<string>>(new Set());
  const [testingProviderId, setTestingProviderId] = useState<AgentProviderId | null>(null);
  const [refreshingCatalog, setRefreshingCatalog] = useState(false);

  const [streaming, setStreaming] = useState(false);
  const [streamDraft, setStreamDraft] = useState('');
  const [streamStatus, setStreamStatus] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [suggestedFastModel, setSuggestedFastModel] = useState<string | null>(null);
  const [lastSubmission, setLastSubmission] = useState<{
    text: string;
    files: AttachedChatFile[];
  } | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [serverUsageSummary, setServerUsageSummary] = useState<AIUsageSummaryResponse | null>(null);
  const [loadingUsage, setLoadingUsage] = useState(false);
  const [monthlyBudgetUsd, setMonthlyBudgetUsd] = useState<number>(() => loadCreditBudgetUsd());

  const [routingBundle, setRoutingBundle] = useState<RoutingKeyBundle>(() =>
    loadRoutingKeyBundle()
  );
  const [probeResults, setProbeResults] = useState<KeyProbeResult[]>([]);

  // Persist plugged-in BYOK keys in localStorage so reloads and APK restarts keep saved keys
  useEffect(() => {
    savePersistedPluggedKeys(pluggedKeys);
  }, [pluggedKeys]);

  // Listen for PC-to-phone routing key sync updates delivered over the Pilot WebSocket relay
  useEffect(() => {
    const onBundleUpdated = (evt: Event) => {
      const incoming = (evt as CustomEvent<RoutingKeyBundle>).detail;
      if (!incoming) return;
      setRoutingBundle(incoming);
      if (incoming.nvidiaApiKeys.length > 0) {
        setPluggedKeys((prev) => ({
          ...prev,
          nvidia: {
            ...(prev.nvidia ?? {}),
            apiKey: incoming.nvidiaApiKeys.join(','),
            updatedAt: incoming.updatedAt,
            lastTestMessage: `Synced from paired device (${incoming.nvidiaApiKeys.length} key${incoming.nvidiaApiKeys.length === 1 ? '' : 's'}).`,
          },
        }));
      }
    };
    window.addEventListener(ROUTING_BUNDLE_UPDATED_EVENT, onBundleUpdated);
    return () => window.removeEventListener(ROUTING_BUNDLE_UPDATED_EVENT, onBundleUpdated);
  }, []);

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

  const discoveredModelsByProvider = useMemo(() => {
    const map: Partial<Record<AgentProviderId, ModelDescriptor[]>> = {};
    for (const [pid, entry] of Object.entries(discoveredCache)) {
      if (entry && Array.isArray(entry.models) && entry.models.length > 0) {
        map[pid as AgentProviderId] = entry.models;
      }
    }
    return map;
  }, [discoveredCache]);

  const allProviders = useMemo(
    () =>
      buildModelLibraryCatalog({
        serverProviders,
        pluggedKeys,
        discoveredModelsByProvider,
      }),
    [serverProviders, pluggedKeys, discoveredModelsByProvider]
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
    const savedModel = agentConfig.model;
    const isRetiredNvidia =
      activeProviderId === 'nvidia' && savedModel && RETIRED_NVIDIA_MODELS.has(savedModel);
    if (isProviderActive(agentConfig.provider) && savedModel && !isRetiredNvidia) {
      return savedModel;
    }
    return (
      activeProviderEntry?.models[0]?.modelId ??
      getProviderDefinition(activeProviderId).models[0]?.id ??
      'nvidia/nemotron-3-ultra-550b-a55b'
    );
  }, [agentConfig.provider, agentConfig.model, activeProviderEntry, activeProviderId]);

  const hasAnyPluggedKey = useMemo(
    () =>
      Object.values(pluggedKeys).some((cred) =>
        Boolean(cred && (cred.apiKey?.trim() || cred.baseUrl?.trim()))
      ),
    [pluggedKeys]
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

  const undoByActionId = useMemo(
    () => new Map(undoStack.map((u) => [u.actionId, u])),
    [undoStack]
  );

  const recentActions = useMemo(() => auditLog.slice(0, 4), [auditLog]);

  const agentConfigRef = useRef(agentConfig);
  useEffect(() => {
    agentConfigRef.current = agentConfig;
  }, [agentConfig]);

  const handleSelectModel = useCallback(
    (providerId: AgentProviderId, modelId: string) => {
      workspace.updateSettings({
        agent: {
          ...agentConfigRef.current,
          provider: providerId,
          model: modelId,
          routingMode: 'manual',
        },
      });
      setChatError(null);
      setSuggestedFastModel(null);
    },
    [workspace]
  );

  const runModelDiscoveryForKey = useCallback(
    async (
      providerId: AgentProviderId,
      creds: { apiKey?: string; secondaryKey?: string; baseUrl?: string }
    ): Promise<{ ok: boolean; count: number; message: string; autoSelectedModel?: string }> => {
      setDetectingProviderId(providerId);
      setDiscoveryStatusByProvider((prev) => ({
        ...prev,
        [providerId]: { ok: true, message: 'Detecting available models for your key...' },
      }));
      try {
        const res = await discoverByokModels(
          {
            provider: providerId,
            apiKey: creds.apiKey,
            secondaryKey: creds.secondaryKey,
            baseUrl: creds.baseUrl,
          },
          agentConfigRef.current.apiBaseUrl
        );
        const models = Array.isArray(res.models) ? res.models : [];
        if (models.length === 0) {
          const msg = 'Key connected, but no chat models were returned for this account.';
          setDiscoveryStatusByProvider((prev) => ({
            ...prev,
            [providerId]: { ok: false, count: 0, message: msg },
          }));
          return { ok: false, count: 0, message: msg };
        }

        setDiscoveredCache((prev) => {
          const next: DiscoveredModelsCache = {
            ...prev,
            [providerId]: {
              models,
              fetchedAt: res.fetchedAt || new Date().toISOString(),
              source: res.source,
            },
          };
          saveDiscoveredModelsCache(next);
          return next;
        });

        let autoSelectedModel: string | undefined;
        const currConfig = agentConfigRef.current;
        const currentIsValid = models.some((m) => m.modelId === currConfig.model);
        if (
          currConfig.provider === providerId ||
          !isProviderActive(currConfig.provider)
        ) {
          if (!currentIsValid) {
            autoSelectedModel = models[0].modelId;
            workspace.updateSettings({
              agent: {
                ...currConfig,
                provider: providerId,
                model: autoSelectedModel,
                routingMode: 'manual',
              },
            });
          }
        }

        const msg = autoSelectedModel
          ? `Detected ${models.length} live models. Switched active model to ${autoSelectedModel}.`
          : `Detected ${models.length} live models available for your key.`;
        setDiscoveryStatusByProvider((prev) => ({
          ...prev,
          [providerId]: { ok: true, count: models.length, message: msg },
        }));
        return { ok: true, count: models.length, message: msg, autoSelectedModel };
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'Unable to detect available models.';
        setDiscoveryStatusByProvider((prev) => ({
          ...prev,
          [providerId]: { ok: false, message: reason },
        }));
        return { ok: false, count: 0, message: reason };
      } finally {
        setDetectingProviderId((curr) => (curr === providerId ? null : curr));
      }
    },
    [workspace]
  );

  // Automatically detect available models for plugged-in active keys on mount or when stale
  useEffect(() => {
    for (const p of providers) {
      const cred = pluggedKeys[p.id];
      const hasCred = Boolean(
        p.id === 'ollama' || p.id === 'custom'
          ? cred?.baseUrl?.trim()
          : cred?.apiKey?.trim()
      );
      if (!hasCred || !cred) continue;
      const cacheEntry = discoveredCache[p.id];
      const fetchedAtMs = cacheEntry?.fetchedAt ? new Date(cacheEntry.fetchedAt).getTime() : 0;
      const isFresh =
        Boolean(cacheEntry && cacheEntry.models.length > 0) &&
        Date.now() - fetchedAtMs < DISCOVERY_TTL_MS;
      const signature = `${p.id}:${cred.updatedAt || ''}:${cred.apiKey?.slice(-6) || cred.baseUrl || ''}`;
      if (!isFresh && !autoDetectedOnceRef.current.has(signature)) {
        autoDetectedOnceRef.current.add(signature);
        void runModelDiscoveryForKey(p.id, cred);
        break;
      }
    }
  }, [providers, pluggedKeys, discoveredCache, runModelDiscoveryForKey]);

  const handleDetectModelsForProvider = useCallback(
    async (providerId: AgentProviderId) => {
      const cred = pluggedKeys[providerId];
      if (!cred || !(cred.apiKey?.trim() || cred.baseUrl?.trim())) {
        if (isAuthenticated) {
          setDetectingProviderId(providerId);
          try {
            const res = await refreshAiCatalog(providerId, agentConfigRef.current.apiBaseUrl);
            setServerProviders(res.catalog.providers);
            const entry = res.catalog.providers.find((p) => p.id === providerId);
            const count = entry?.models?.length ?? 0;
            setDiscoveryStatusByProvider((prev) => ({
              ...prev,
              [providerId]: {
                ok: count > 0,
                count,
                message:
                  count > 0
                    ? `Synced ${count} live models from server catalog.`
                    : 'No models returned from server catalog.',
              },
            }));
          } catch (err) {
            setDiscoveryStatusByProvider((prev) => ({
              ...prev,
              [providerId]: {
                ok: false,
                message: err instanceof Error ? err.message : 'Unable to sync server models.',
              },
            }));
          } finally {
            setDetectingProviderId((curr) => (curr === providerId ? null : curr));
          }
        }
        return;
      }
      await runModelDiscoveryForKey(providerId, cred);
    },
    [pluggedKeys, isAuthenticated, runModelDiscoveryForKey]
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

      if (providerId === 'nvidia') {
        const nextBundle = saveRoutingKeyBundle(
          {
            ...routingBundle,
            nvidiaApiKeys: splitRoutingApiKeys(input.apiKey),
            updatedAt: nowIso,
          },
          { emitEvent: false }
        );
        setRoutingBundle(nextBundle);
      }

      // Automatically detect available models for the newly saved key immediately
      const discoveryPromise = runModelDiscoveryForKey(providerId, input);

      if (isAuthenticated) {
        try {
          const [res, discovery] = await Promise.all([
            saveUserProviderKey(
              {
                provider: providerId,
                apiKey: input.apiKey,
                secondaryKey: input.secondaryKey,
                baseUrl: input.baseUrl,
              },
              agentConfig.apiBaseUrl
            ),
            discoveryPromise,
          ]);
          setServerProviders(res.catalog.providers);
          setPluggedKeys((prev) => {
            const existing = prev[providerId] ?? baseEntry;
            const next = {
              ...prev,
              [providerId]: {
                ...existing,
                lastTestMessage: discovery.ok
                  ? `Saved & synced. ${discovery.message}`
                  : 'Saved on this device and synced to your account. Click Test to verify connectivity.',
              },
            };
            savePersistedPluggedKeys(next);
            return next;
          });
          return {
            syncedToCloud: true,
            notice: discovery.ok
              ? `Key saved & synced. ${discovery.message}`
              : 'Key saved on this device and synced to your account.',
          };
        } catch (err) {
          const discovery = await discoveryPromise;
          const reason = err instanceof Error ? err.message : 'Unable to sync to server.';
          const syncWarning = `Cloud sync skipped: ${reason}`;
          const localNotice = discovery.ok
            ? `Key saved on this device. ${discovery.message}`
            : 'Key saved on this device and ready to use.';
          setPluggedKeys((prev) => {
            const existing = prev[providerId] ?? baseEntry;
            const next = {
              ...prev,
              [providerId]: {
                ...existing,
                lastTestMessage: `${localNotice} ${syncWarning}`,
              },
            };
            savePersistedPluggedKeys(next);
            return next;
          });
          return { syncedToCloud: false, notice: localNotice, syncWarning };
        }
      }

      const discovery = await discoveryPromise;
      return {
        syncedToCloud: false,
        notice: discovery.ok
          ? `Key saved on this device. ${discovery.message}`
          : 'Key saved on this device and ready to use.',
      };
    },
    [isAuthenticated, agentConfig.apiBaseUrl, runModelDiscoveryForKey, routingBundle]
  );

  const handleSaveOmniRoute = useCallback(
    async (input: {
      omniRouteUrl?: string;
      omniRouteApiKey?: string;
      omniRouteModel?: string;
    }): Promise<{ ok: boolean; message: string }> => {
      const nextBundle = saveRoutingKeyBundle(
        {
          ...routingBundle,
          omniRouteUrl: input.omniRouteUrl,
          omniRouteApiKey: input.omniRouteApiKey ?? (input.omniRouteUrl ? routingBundle.omniRouteApiKey : undefined),
          omniRouteModel: input.omniRouteModel || DEFAULT_OMNIROUTE_COMBO,
          updatedAt: new Date().toISOString(),
        },
        { emitEvent: false }
      );
      setRoutingBundle(nextBundle);
      if (isAuthenticated) {
        try {
          await saveRoutingConfig(input, agentConfig.apiBaseUrl);
          return {
            ok: true,
            message: input.omniRouteUrl
              ? `OmniRoute gateway saved (${input.omniRouteModel || DEFAULT_OMNIROUTE_COMBO}) and synced.`
              : 'OmniRoute gateway cleared.',
          };
        } catch (err) {
          return {
            ok: true,
            message: `Saved locally. Cloud sync skipped: ${err instanceof Error ? err.message : 'offline'}.`,
          };
        }
      }
      return {
        ok: true,
        message: input.omniRouteUrl
          ? `OmniRoute gateway saved on this device (${input.omniRouteModel || DEFAULT_OMNIROUTE_COMBO}).`
          : 'OmniRoute gateway cleared.',
      };
    },
    [routingBundle, isAuthenticated, agentConfig.apiBaseUrl]
  );

  const handleClearProviderKey = useCallback(
    async (providerId: AgentProviderId) => {
      setPluggedKeys((prev) => {
        const next = { ...prev };
        delete next[providerId];
        savePersistedPluggedKeys(next);
        return next;
      });
      if (providerId === 'nvidia') {
        const clearedBundle = saveRoutingKeyBundle(
          {
            ...routingBundle,
            nvidiaApiKeys: [],
            updatedAt: new Date().toISOString(),
          },
          { emitEvent: false }
        );
        setRoutingBundle(clearedBundle);
      }
      setDiscoveredCache((prev) => {
        const next = { ...prev };
        delete next[providerId];
        saveDiscoveredModelsCache(next);
        return next;
      });
      setDiscoveryStatusByProvider((prev) => {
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
          clientCred && (clientCred.apiKey || clientCred.baseUrl || routingBundle.omniRouteUrl)
            ? await testByokProvider(
                {
                  provider: providerId,
                  model: modelId,
                  apiKey: clientCred.apiKey,
                  secondaryKey: clientCred.secondaryKey,
                  baseUrl: clientCred.baseUrl,
                  omniRouteUrl: routingBundle.omniRouteUrl,
                  omniRouteApiKey: routingBundle.omniRouteApiKey,
                  omniRouteModel: routingBundle.omniRouteModel,
                },
                agentConfig.apiBaseUrl
              )
            : await testAiProvider(providerId, modelId, agentConfig.apiBaseUrl);

        if (Array.isArray((result as { results?: KeyProbeResult[] }).results)) {
          setProbeResults((result as { results?: KeyProbeResult[] }).results ?? []);
        }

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
    setRefreshingCatalog(true);
    try {
      const tasks: Promise<unknown>[] = [];
      for (const p of providers) {
        const cred = pluggedKeys[p.id];
        if (cred && (cred.apiKey?.trim() || cred.baseUrl?.trim())) {
          tasks.push(runModelDiscoveryForKey(p.id, cred));
        }
      }
      if (isAuthenticated) {
        tasks.push(
          refreshAiCatalog(undefined, agentConfig.apiBaseUrl)
            .then((res) => setServerProviders(res.catalog.providers))
            .catch(() => {})
        );
      }
      await Promise.all(tasks);
    } finally {
      setRefreshingCatalog(false);
    }
  }, [providers, pluggedKeys, isAuthenticated, agentConfig.apiBaseUrl, runModelDiscoveryForKey]);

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
    async (
      text: string,
      files: AttachedChatFile[],
      appendUserTurn: boolean,
      modelOverride?: string
    ) => {
      const targetModelId = modelOverride || activeModelId;
      setChatError(null);
      setSuggestedFastModel(null);
      setStreamStatus(null);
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
          modelId: targetModelId,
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
        model: targetModelId,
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
        .slice(-16)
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
      setStreamStatus(`Connecting to ${targetModelId}...`);
      const startedAt = Date.now();

      try {
        const result =
          hasClientKey || Boolean(routingBundle.omniRouteUrl)
            ? await streamByokAgentTurn({
                provider: activeProviderId,
                model: targetModelId,
                apiKey: clientCred?.apiKey,
                secondaryKey: clientCred?.secondaryKey,
                baseUrl: clientCred?.baseUrl,
                omniRouteUrl: routingBundle.omniRouteUrl,
                omniRouteApiKey: routingBundle.omniRouteApiKey,
                omniRouteModel: routingBundle.omniRouteModel,
                apiBaseUrl: agentConfig.apiBaseUrl,
                agentConfig: effectiveConfig,
                workspaceContext: workspaceSnapshot,
                messages: historyMessages,
                abortSignal: controller.signal,
                onDelta: (chunk) => {
                  setStreamStatus(null);
                  setStreamDraft((prev) => prev + chunk);
                },
                onStatus: (status) => setStreamStatus(status),
                onRoute: (routing) => {
                  if (routing?.reason) setStreamStatus(routing.reason);
                },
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

        const rawToolCalls = Array.isArray(result.toolCalls) ? result.toolCalls : [];
        const receiptLines: string[] = [];

        if (rawToolCalls.length > 0) {
          const workspaceCalls = rawToolCalls.filter((c) => c.name !== 'manage_pilot_device');
          const pilotCalls = rawToolCalls.filter((c) => c.name === 'manage_pilot_device');

          if (workspaceCalls.length > 0) {
            const { executed, pendingApprovals: pending } = await processOrchestratedToolCalls(
              workspaceCalls,
              workspace,
              v2
            );
            for (const item of executed) {
              receiptLines.push(item.ok ? `✓ ${item.summary}` : `⚠ ${item.summary}`);
            }
            for (const item of pending) {
              receiptLines.push(`⏳ Approval required: ${item.toolName} (${item.reason})`);
            }
          }

          for (const pcCall of pilotCalls) {
            const args = (pcCall.args ?? {}) as Record<string, unknown>;
            const act = String(args.action ?? 'send_command').toLowerCase();
            if (act === 'stop_pilot') {
              await emergencyStop();
              receiptLines.push('✓ Emergency Stop Pilot triggered.');
            } else if (act === 'send_command' && typeof args.toolName === 'string' && args.toolName.trim()) {
              const outcome = await dispatchAction({
                domain: 'desktop',
                toolName: args.toolName.trim(),
                summary:
                  typeof args.summary === 'string' && args.summary.trim()
                    ? args.summary.trim()
                    : `PC task: ${args.toolName.trim()}`,
                args:
                  args.commandArgs && typeof args.commandArgs === 'object'
                    ? (args.commandArgs as Record<string, unknown>)
                    : {},
                deviceId: typeof args.deviceId === 'string' ? args.deviceId : undefined,
                source: 'agent',
              });
              receiptLines.push(outcome.ok ? `✓ PC: ${outcome.message}` : `⚠ PC: ${outcome.message}`);
            }
          }
        }

        const baseReply = result.replyText?.trim() || '';
        const finalContent =
          receiptLines.length > 0
            ? [baseReply, '', receiptLines.join('\n')].filter(Boolean).join('\n')
            : baseReply || 'Done.';

        v2.appendMessageToConversation(conv.id, {
          role: 'assistant',
          agentId: 'executive',
          content: finalContent,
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
          if (err instanceof StreamApiError && err.suggestedModel) {
            setSuggestedFastModel(err.suggestedModel);
          }
          v2.logAIUsage({
            providerId: activeProviderId,
            modelId: targetModelId,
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
        setStreamStatus(null);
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
      routingBundle,
      dispatchAction,
      emergencyStop,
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

  const handleSwitchAndRetry = useCallback(
    (fastModelId: string) => {
      if (!lastSubmission || streaming) return;
      handleSelectModel(activeProviderId, fastModelId);
      void executeChatTurn(lastSubmission.text, lastSubmission.files, false, fastModelId);
    },
    [lastSubmission, streaming, handleSelectModel, activeProviderId, executeChatTurn]
  );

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

      {/* Unified single-line workspace navigation (mobile/tablet; desktop uses section sidebar) */}
      <nav
        role="tablist"
        aria-label="Heimdal AI workspace sections"
        className="flex lg:hidden items-center gap-1 p-1 rounded-xl bg-surface-container border border-outline-variant overflow-x-auto max-w-full self-start"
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
            streamStatus={streamStatus}
            chatError={chatError}
            suggestedFastModel={suggestedFastModel}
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
            onSwitchToFastModel={handleSwitchAndRetry}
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
          onDetectModels={handleDetectModelsForProvider}
          detectingProviderId={detectingProviderId}
          discoveryStatusByProvider={discoveryStatusByProvider}
          onRefreshCatalog={handleRefreshCatalog}
          refreshingCatalog={refreshingCatalog}
          testingProviderId={testingProviderId}
          canRefreshCatalog={isAuthenticated || hasAnyPluggedKey}
          routingBundle={routingBundle}
          onSaveOmniRoute={handleSaveOmniRoute}
          probeResults={probeResults}
          onlinePairedDeviceCount={devices.filter((d) => d.online).length}
          wsConnected={wsConnected}
          onSyncKeysToDevices={() => syncRoutingKeysToDevices(routingBundle)}
          onPullKeysFromDevices={requestRoutingKeysFromDevices}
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
