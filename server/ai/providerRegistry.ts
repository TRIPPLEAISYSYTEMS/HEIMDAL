import {
  AGENT_PROVIDERS,
  EXTERNAL_AI_SHORTCUTS,
  getProviderDefinition,
} from '../../src/lib/agentProviders.ts';
import type {
  AgentProviderId,
  ExternalAIShortcut,
  ModelDescriptor,
  ProviderCatalogEntry,
} from '../../src/lib/ai/aiTypes.ts';
import { discoverModelsForProvider } from './modelDiscovery.ts';
import { hasAnyNvidiaApiKey } from './nvidiaKeyPool.ts';
import { resolveOllamaEndpoint } from './providers/ollamaProvider.ts';
import { sharedQuotaManager } from './quotaManager.ts';
import {
  getUserProviderCredential,
  maskSecretPreview,
  resetUserProviderCredentialsForTests,
} from './userProviderCredentials.ts';

const DISCOVERY_SUPPORTED_PROVIDERS = new Set<AgentProviderId>([
  'openrouter',
  'groq',
  'cerebras',
  'nvidia',
  'ollama',
]);

const REGISTRY_VERIFIED_DATE = '2026-12-06T00:00:00.000Z';

function buildStaticModelsForProvider(providerId: AgentProviderId): ModelDescriptor[] {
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
      lastVerifiedAt: REGISTRY_VERIFIED_DATE,
      sourceUrl: def.freeTierPolicyUrl,
      discoverySource: 'registry',
      isAvailable: true,
      tierHint: m.tierHint,
    };
  });
}

export class ProviderRegistry {
  private readonly liveModels = new Map<AgentProviderId, ModelDescriptor[]>();
  private readonly unavailableModels = new Set<string>();
  private lastDiscoveryAt?: string;

  isProviderConfigured(providerId: AgentProviderId, userId?: string): boolean {
    const userCred = getUserProviderCredential(userId, providerId);
    if (providerId === 'ollama') {
      return Boolean(userCred?.baseUrl || resolveOllamaEndpoint(userId));
    }
    if (providerId === 'custom') {
      return Boolean(userCred?.baseUrl || process.env.CUSTOM_AI_BASE_URL?.trim());
    }
    if (providerId === 'cloudflare') {
      const token = userCred?.apiKey || process.env.CLOUDFLARE_API_TOKEN?.trim();
      const accountId = userCred?.secondaryKey || process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
      return Boolean(token && accountId);
    }
    if (providerId === 'nvidia') {
      return hasAnyNvidiaApiKey(userId);
    }
    const def = getProviderDefinition(providerId);
    return Boolean(userCred?.apiKey || process.env[def.envVar]?.trim());
  }

  getConfiguredMap(userId?: string): Map<AgentProviderId, boolean> {
    const map = new Map<AgentProviderId, boolean>();
    for (const p of AGENT_PROVIDERS) {
      map.set(p.id, this.isProviderConfigured(p.id, userId));
    }
    return map;
  }

  getModelsForProvider(providerId: AgentProviderId): ModelDescriptor[] {
    const base = this.liveModels.get(providerId) ?? buildStaticModelsForProvider(providerId);
    return base.map((m) => {
      const key = `${providerId}:${m.modelId}`;
      if (this.unavailableModels.has(key)) {
        return { ...m, isAvailable: false };
      }
      return m;
    });
  }

  setDiscoveredModels(providerId: AgentProviderId, models: ModelDescriptor[]): void {
    this.liveModels.set(providerId, models);
    for (const m of models) {
      this.unavailableModels.delete(`${providerId}:${m.modelId}`);
    }
    this.lastDiscoveryAt = new Date().toISOString();
  }

  markModelUnavailable(providerId: AgentProviderId, modelId: string): void {
    this.unavailableModels.add(`${providerId}:${modelId}`);
  }

  findModelDescriptor(
    providerId: AgentProviderId,
    modelId: string
  ): ModelDescriptor | undefined {
    const list = this.getModelsForProvider(providerId);
    const exact = list.find((m) => m.modelId === modelId);
    if (exact) return exact;
    // Allow explicit valid custom/unlisted model IDs on configured providers marked honestly
    const def = getProviderDefinition(providerId);
    const lower = modelId.toLowerCase();
    const inferredFree =
      providerId === 'openrouter' && lower.endsWith(':free')
        ? ('verified_free' as const)
        : providerId === 'ollama'
        ? ('verified_free' as const)
        : providerId === 'gemini' &&
          (modelId === 'gemini-4-hydrogen' ||
            modelId === 'gemini-3.5-flash-lite' ||
            modelId === 'gemini-3.1-flash-lite')
        ? ('verified_free' as const)
        : def.freeTierSummary;
    return {
      providerId,
      modelId,
      displayName: modelId,
      freeTierStatus: inferredFree,
      supportsStreaming: def.supportsStreaming,
      supportsTools: def.supportsTools,
      supportsVision: def.supportsFiles !== 'text',
      supportsReasoning: /r1|reason|qwq/.test(lower),
      supportsCoding: /coder|codestral|code/.test(lower),
      discoverySource: 'registry',
      isAvailable: !this.unavailableModels.has(`${providerId}:${modelId}`),
    };
  }

  async refreshCatalog(
    userId?: string,
    targetProvider?: AgentProviderId
  ): Promise<{
    refreshed: { providerId: AgentProviderId; count: number; ok: boolean; error?: string }[];
  }> {
    const targets = targetProvider
      ? [targetProvider]
      : AGENT_PROVIDERS.map((p) => p.id).filter(
          (id) => DISCOVERY_SUPPORTED_PROVIDERS.has(id) && (id === 'openrouter' || this.isProviderConfigured(id, userId))
        );

    const refreshed: {
      providerId: AgentProviderId;
      count: number;
      ok: boolean;
      error?: string;
    }[] = [];

    await Promise.all(
      targets.map(async (providerId) => {
        if (!DISCOVERY_SUPPORTED_PROVIDERS.has(providerId)) {
          refreshed.push({
            providerId,
            count: this.getModelsForProvider(providerId).length,
            ok: true,
          });
          return;
        }
        try {
          const result = await discoverModelsForProvider(providerId, userId);
          if (result && result.models.length > 0) {
            this.setDiscoveredModels(providerId, result.models);
            refreshed.push({ providerId, count: result.models.length, ok: true });
          } else {
            refreshed.push({
              providerId,
              count: this.getModelsForProvider(providerId).length,
              ok: false,
              error: 'Endpoint returned no compatible models.',
            });
          }
        } catch (err) {
          refreshed.push({
            providerId,
            count: this.getModelsForProvider(providerId).length,
            ok: false,
            error: err instanceof Error ? err.message : 'Discovery failed.',
          });
        }
      })
    );

    return { refreshed };
  }

  getCatalogEntries(userId?: string): ProviderCatalogEntry[] {
    return AGENT_PROVIDERS.map((def) => {
      const userCred = getUserProviderCredential(userId, def.id);
      const configured = this.isProviderConfigured(def.id, userId);
      const enabled = sharedQuotaManager.isProviderEnabled(userId, def.id);
      const state = sharedQuotaManager.getRuntimeState(def.id);
      const credentialStatus = sharedQuotaManager.getCredentialStatus(
        def.id,
        configured,
        userId
      );
      const quota = sharedQuotaManager.getQuotaSnapshot(def.id, configured);
      const endpointDisplay =
        def.id === 'ollama'
          ? userCred?.baseUrl || resolveOllamaEndpoint(userId) || 'Not configured'
          : def.id === 'custom'
          ? userCred?.baseUrl || process.env.CUSTOM_AI_BASE_URL?.trim() || 'Not configured'
          : undefined;
      const hasUserKey = Boolean(
        def.id === 'ollama' || def.id === 'custom'
          ? userCred?.baseUrl
          : def.id === 'cloudflare'
          ? userCred?.apiKey && userCred?.secondaryKey
          : userCred?.apiKey
      );
      const keyPreview = hasUserKey
        ? userCred?.apiKey
          ? maskSecretPreview(userCred.apiKey)
          : userCred?.baseUrl
        : undefined;

      return {
        id: def.id,
        name: def.name,
        envVar: def.envVar,
        secondaryEnvVar: def.secondaryEnvVar,
        connectionType:
          def.id === 'ollama'
            ? 'local_endpoint'
            : def.id === 'custom'
            ? 'custom_endpoint'
            : 'api',
        protocol: def.protocol,
        description: def.description,
        docsUrl: def.docsUrl,
        freeTierPolicyUrl: def.freeTierPolicyUrl,
        dataUseNotice: def.dataUseNotice,
        freeTierSummary: def.freeTierSummary,
        configured,
        enabled,
        credentialStatus,
        isLocal: def.isLocal,
        supportsModelDiscovery: DISCOVERY_SUPPORTED_PROVIDERS.has(def.id),
        supportsStreaming: def.supportsStreaming,
        supportsTools: def.supportsTools,
        supportsVoiceLive: def.supportsVoiceLive,
        supportsFiles: def.supportsFiles,
        endpointDisplay,
        hasUserKey,
        keyPreview,
        lastTestedAt: state?.lastTestedAt,
        lastLatencyMs: state?.lastLatencyMs,
        lastError: state?.lastError,
        quota,
        models: this.getModelsForProvider(def.id),
      };
    });
  }

  getFullCatalogResponse(userId?: string): {
    providers: ProviderCatalogEntry[];
    externalShortcuts: ExternalAIShortcut[];
    discoveryUpdatedAt?: string;
  } {
    return {
      providers: this.getCatalogEntries(userId),
      externalShortcuts: EXTERNAL_AI_SHORTCUTS,
      discoveryUpdatedAt: this.lastDiscoveryAt,
    };
  }

  resetForTests(): void {
    this.liveModels.clear();
    this.unavailableModels.clear();
    this.lastDiscoveryAt = undefined;
    resetUserProviderCredentialsForTests();
  }
}

export const sharedProviderRegistry = new ProviderRegistry();
