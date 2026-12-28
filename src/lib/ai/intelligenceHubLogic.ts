import {
  AGENT_PROVIDERS,
  getProviderDefinition,
  type AgentProviderId,
} from '../agentProviders.ts';
import type {
  CredentialStatus,
  FreeTierStatus,
  ModelDescriptor,
  ProviderCatalogEntry,
} from './aiTypes.ts';
import type { AIMemoryCategory, AIMemoryItem, AIUsageRecord } from '../../types/neuralTrack.ts';

export interface ProviderKeyConfig {
  apiKey?: string;
  secondaryKey?: string;
  baseUrl?: string;
  updatedAt?: string;
  lastTestOk?: boolean;
  lastTestMessage?: string;
  lastLatencyMs?: number;
}

export interface HubProviderEntry {
  id: AgentProviderId;
  name: string;
  envVar: string;
  secondaryEnvVar?: string;
  description: string;
  docsUrl: string;
  freeTierSummary: FreeTierStatus;
  isLocal: boolean;
  supportsStreaming: boolean;
  supportsTools: boolean;
  supportsFiles: 'multimodal' | 'vision' | 'text';
  configured: boolean;
  enabled: boolean;
  hasClientKey: boolean;
  hasServerKey: boolean;
  keyPreview: string;
  baseUrl: string;
  credentialStatus: CredentialStatus;
  lastTestedAt?: string;
  lastLatencyMs?: number;
  lastTestMessage?: string;
  models: ModelDescriptor[];
  modelsSource?: 'live_key' | 'server_catalog' | 'default';
}

export interface HubModelRow {
  provider: HubProviderEntry;
  model: ModelDescriptor;
  ready: boolean;
}

export interface ProviderUsageMetricRow {
  providerId: string;
  providerName: string;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  creditsUsed: number;
  avgLatencyMs: number;
  errorCount: number;
}

export interface CreditsUsageMetricsSummary {
  totalRequests: number;
  todayRequests: number;
  monthRequests: number;
  successfulRequests: number;
  failedRequests: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  creditsUsed: number;
  monthlyBudgetUsd: number;
  monthlyBudgetCredits: number;
  remainingBudgetUsd: number;
  utilizationPct: number;
  avgLatencyMs: number;
  byProvider: ProviderUsageMetricRow[];
}

export const CREDITS_PER_USD = 1000;

export function maskApiKey(rawKey?: string): string {
  const key = rawKey?.trim() ?? '';
  if (!key) return '';
  if (key.length <= 4) return '••••';
  if (key.length < 12) return `••••${key.slice(-4)}`;
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

export function validateProviderKeyInput(
  providerId: AgentProviderId,
  input: { apiKey?: string; secondaryKey?: string; baseUrl?: string }
): { ok: true } | { ok: false; error: string } {
  const apiKey = input.apiKey?.trim() ?? '';
  const secondaryKey = input.secondaryKey?.trim() ?? '';
  const baseUrl = input.baseUrl?.trim() ?? '';

  if (providerId === 'ollama' || providerId === 'custom') {
    if (!baseUrl) {
      return {
        ok: false,
        error:
          providerId === 'ollama'
            ? 'Enter an Ollama endpoint URL (e.g. http://127.0.0.1:11434).'
            : 'Enter a valid HTTP/HTTPS endpoint URL for your custom provider.',
      };
    }
    try {
      const parsed = new URL(baseUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { ok: false, error: 'Endpoint URL must start with http:// or https://.' };
      }
    } catch {
      return { ok: false, error: 'Endpoint URL format is invalid.' };
    }
    if (apiKey && /\s/.test(apiKey)) {
      return { ok: false, error: 'API key must not contain spaces or line breaks.' };
    }
    return { ok: true };
  }

  if (!apiKey || apiKey.length < 6) {
    return { ok: false, error: 'Enter a valid API key (at least 6 characters).' };
  }
  if (/[\r\n\s]/.test(apiKey)) {
    return { ok: false, error: 'API key must not contain spaces or line breaks.' };
  }

  if (providerId === 'cloudflare') {
    if (!secondaryKey || !/^[a-zA-Z0-9_-]{8,80}$/.test(secondaryKey)) {
      return {
        ok: false,
        error: 'Cloudflare Workers AI also requires a valid Account ID (8-80 alphanumeric/dash characters).',
      };
    }
  }

  return { ok: true };
}

function buildStaticDescriptors(providerId: AgentProviderId): ModelDescriptor[] {
  const def = getProviderDefinition(providerId);
  return def.models.map((m) => {
    const lower = `${m.id} ${m.label} ${m.tierHint}`.toLowerCase();
    const freeTierStatus = m.freeTierStatus ?? def.freeTierSummary ?? 'unknown';
    return {
      providerId: def.id,
      modelId: m.id,
      displayName: m.label,
      freeTierStatus,
      supportsStreaming: m.supportsStreaming ?? def.supportsStreaming,
      supportsTools: m.supportsTools ?? def.supportsTools,
      supportsVision: m.supportsVision ?? def.supportsFiles !== 'text',
      supportsReasoning: /reason|r1|qwq|deep|thinking/.test(lower),
      supportsCoding: /coder|codestral|code|deep|hydrogen|sonnet/.test(lower),
      contextWindow: m.contextWindow,
      inputPricePerMillion: freeTierStatus === 'verified_free' ? 0 : undefined,
      outputPricePerMillion: freeTierStatus === 'verified_free' ? 0 : undefined,
      sourceUrl: def.freeTierPolicyUrl,
      discoverySource: 'registry',
      isAvailable: true,
      tierHint: m.tierHint,
    };
  });
}

export function buildModelLibraryCatalog(params: {
  serverProviders?: ProviderCatalogEntry[];
  pluggedKeys: Partial<Record<AgentProviderId, ProviderKeyConfig>>;
  providerEnabledOverrides?: Partial<Record<AgentProviderId, boolean>>;
  discoveredModelsByProvider?: Partial<Record<AgentProviderId, ModelDescriptor[]>>;
}): HubProviderEntry[] {
  const serverMap = new Map<AgentProviderId, ProviderCatalogEntry>();
  for (const sp of params.serverProviders ?? []) {
    serverMap.set(sp.id, sp);
  }

  return AGENT_PROVIDERS.map((def) => {
    const serverEntry = serverMap.get(def.id);
    const localKey = params.pluggedKeys[def.id];
    const hasClientKey = Boolean(
      def.id === 'ollama' || def.id === 'custom'
        ? localKey?.baseUrl?.trim()
        : def.id === 'cloudflare'
        ? localKey?.apiKey?.trim() && localKey?.secondaryKey?.trim()
        : localKey?.apiKey?.trim()
    );
    const hasServerKey = Boolean(serverEntry?.configured);
    const configured = hasClientKey || hasServerKey;

    const enabled =
      typeof params.providerEnabledOverrides?.[def.id] === 'boolean'
        ? Boolean(params.providerEnabledOverrides[def.id])
        : serverEntry?.enabled ?? true;

    const keyPreview = hasClientKey
      ? def.id === 'ollama' || def.id === 'custom'
        ? localKey?.baseUrl?.trim() || ''
        : maskApiKey(localKey?.apiKey)
      : serverEntry?.keyPreview || '';

    let credentialStatus: CredentialStatus = serverEntry?.credentialStatus ?? 'not_configured';
    if (!enabled) {
      credentialStatus = 'disabled';
    } else if (localKey?.lastTestOk === true) {
      credentialStatus = 'test_passed';
    } else if (localKey?.lastTestOk === false) {
      credentialStatus = 'invalid_credentials';
    } else if (hasClientKey && credentialStatus === 'not_configured') {
      credentialStatus = 'configured';
    }

    const keyDiscovered = params.discoveredModelsByProvider?.[def.id];
    const hasKeyDiscovered = Boolean(keyDiscovered && keyDiscovered.length > 0);
    const hasServerModels = Boolean(serverEntry && serverEntry.models.length > 0);

    const models = hasKeyDiscovered
      ? keyDiscovered!
      : hasServerModels
      ? serverEntry!.models
      : buildStaticDescriptors(def.id);
    const modelsSource: 'live_key' | 'server_catalog' | 'default' = hasKeyDiscovered
      ? 'live_key'
      : hasServerModels
      ? 'server_catalog'
      : 'default';

    return {
      id: def.id,
      name: def.name,
      envVar: def.envVar,
      secondaryEnvVar: def.secondaryEnvVar,
      description: def.description,
      docsUrl: def.docsUrl,
      freeTierSummary: def.freeTierSummary,
      isLocal: def.isLocal,
      supportsStreaming: def.supportsStreaming,
      supportsTools: def.supportsTools,
      supportsFiles: def.supportsFiles,
      configured,
      enabled,
      hasClientKey,
      hasServerKey,
      keyPreview,
      baseUrl:
        localKey?.baseUrl?.trim() ||
        (serverEntry?.endpointDisplay && serverEntry.endpointDisplay !== 'Not configured'
          ? serverEntry.endpointDisplay
          : def.baseUrl || ''),
      credentialStatus,
      lastTestedAt: localKey?.updatedAt ?? serverEntry?.lastTestedAt,
      lastLatencyMs: localKey?.lastLatencyMs ?? serverEntry?.lastLatencyMs,
      lastTestMessage: localKey?.lastTestMessage ?? serverEntry?.lastError,
      models,
      modelsSource,
    };
  });
}

export function filterCatalogModels(
  providers: HubProviderEntry[],
  filters: {
    query: string;
    providerId: string;
    tier: FreeTierStatus | 'all';
    readyOnly: boolean;
  }
): HubModelRow[] {
  const q = filters.query.trim().toLowerCase();
  const rows: HubModelRow[] = [];

  for (const provider of providers) {
    if (filters.providerId !== 'all' && provider.id !== filters.providerId) continue;
    for (const model of provider.models) {
      const ready = provider.configured && provider.enabled && model.isAvailable;
      if (filters.readyOnly && !ready) continue;
      if (filters.tier !== 'all' && model.freeTierStatus !== filters.tier) continue;
      if (q) {
        const hay =
          `${provider.name} ${provider.id} ${model.displayName} ${model.modelId} ${model.tierHint ?? ''}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      rows.push({ provider, model, ready });
    }
  }

  return rows;
}

export function filterAgentMemories(
  memories: AIMemoryItem[],
  query: string,
  category: AIMemoryCategory | 'all'
): AIMemoryItem[] {
  const q = query.trim().toLowerCase();
  return [...memories]
    .filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      const hay = `${item.title} ${item.content} ${item.category}`.toLowerCase();
      return hay.includes(q);
    })
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

export function buildMemorySystemContext(memories: AIMemoryItem[], limit = 16): string {
  const now = Date.now();
  const active = memories
    .filter((m) => !m.expiresAt || new Date(m.expiresAt).getTime() > now)
    .slice(0, limit);
  if (active.length === 0) return '';
  return active
    .map((m) => `[${m.category}] ${m.title}: ${m.content}`)
    .join('\n');
}

export function computeCreditsUsageMetrics(
  records: AIUsageRecord[],
  monthlyBudgetUsd: number,
  now: Date = new Date()
): CreditsUsageMetricsSummary {
  const todayPrefix = now.toISOString().slice(0, 10);
  const monthPrefix = now.toISOString().slice(0, 7);
  const safeBudgetUsd = Number.isFinite(monthlyBudgetUsd) && monthlyBudgetUsd > 0 ? monthlyBudgetUsd : 10;

  let todayRequests = 0;
  let monthRequests = 0;
  let successfulRequests = 0;
  let failedRequests = 0;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let estimatedCostUsd = 0;
  let latencySum = 0;

  const byProviderMap = new Map<
    string,
    {
      requests: number;
      inputTokens: number;
      outputTokens: number;
      estimatedCostUsd: number;
      latencySum: number;
      errorCount: number;
    }
  >();

  for (const rec of records) {
    if (rec.createdAt.startsWith(todayPrefix)) todayRequests += 1;
    if (rec.createdAt.startsWith(monthPrefix)) monthRequests += 1;
    if (rec.status === 'ok') successfulRequests += 1;
    else failedRequests += 1;

    const inTok = Math.max(0, Number(rec.inputTokens) || 0);
    const outTok = Math.max(0, Number(rec.outputTokens) || 0);
    const cost = Math.max(0, Number(rec.estimatedCostUsd) || 0);
    const latency = Math.max(0, Number(rec.latencyMs) || 0);

    totalInputTokens += inTok;
    totalOutputTokens += outTok;
    estimatedCostUsd += cost;
    latencySum += latency;

    const prev = byProviderMap.get(rec.providerId) ?? {
      requests: 0,
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: 0,
      latencySum: 0,
      errorCount: 0,
    };
    prev.requests += 1;
    prev.inputTokens += inTok;
    prev.outputTokens += outTok;
    prev.estimatedCostUsd += cost;
    prev.latencySum += latency;
    if (rec.status !== 'ok') prev.errorCount += 1;
    byProviderMap.set(rec.providerId, prev);
  }

  const totalRequests = records.length;
  const totalTokens = totalInputTokens + totalOutputTokens;
  const creditsUsed = Number((estimatedCostUsd * CREDITS_PER_USD).toFixed(2));
  const monthlyBudgetCredits = Number((safeBudgetUsd * CREDITS_PER_USD).toFixed(0));
  const remainingBudgetUsd = Math.max(0, Number((safeBudgetUsd - estimatedCostUsd).toFixed(4)));
  const utilizationPct = Math.min(100, Math.round((estimatedCostUsd / safeBudgetUsd) * 100));
  const avgLatencyMs = totalRequests > 0 ? Math.round(latencySum / totalRequests) : 0;

  const byProvider: ProviderUsageMetricRow[] = Array.from(byProviderMap.entries())
    .map(([providerId, stat]) => {
      const def = AGENT_PROVIDERS.find((p) => p.id === providerId);
      return {
        providerId,
        providerName: def?.name ?? providerId,
        requests: stat.requests,
        inputTokens: stat.inputTokens,
        outputTokens: stat.outputTokens,
        totalTokens: stat.inputTokens + stat.outputTokens,
        estimatedCostUsd: Number(stat.estimatedCostUsd.toFixed(6)),
        creditsUsed: Number((stat.estimatedCostUsd * CREDITS_PER_USD).toFixed(2)),
        avgLatencyMs: stat.requests > 0 ? Math.round(stat.latencySum / stat.requests) : 0,
        errorCount: stat.errorCount,
      };
    })
    .sort((a, b) => b.totalTokens - a.totalTokens || b.requests - a.requests);

  return {
    totalRequests,
    todayRequests,
    monthRequests,
    successfulRequests,
    failedRequests,
    totalInputTokens,
    totalOutputTokens,
    totalTokens,
    estimatedCostUsd: Number(estimatedCostUsd.toFixed(6)),
    creditsUsed,
    monthlyBudgetUsd: safeBudgetUsd,
    monthlyBudgetCredits,
    remainingBudgetUsd,
    utilizationPct,
    avgLatencyMs,
    byProvider,
  };
}
