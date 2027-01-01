import type {
  AIErrorLogSummary,
  AIUsageSummaryResponse,
  AgentProviderId,
  CredentialStatus,
  ProviderError,
  ProviderQuotaSnapshot,
  ProviderUsageBreakdown,
} from '../../src/lib/ai/aiTypes.ts';
import { AGENT_PROVIDERS } from '../../src/lib/agentProviders.ts';
import { getSupabaseAdminClient } from './authMiddleware.ts';

interface UsageEntry {
  id: string;
  userId: string;
  providerId: AgentProviderId;
  modelId: string;
  agentId: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
  status: 'ok' | 'error';
  errorCode?: ProviderError['code'];
  errorMessage?: string;
  routingMode: string;
  fallbackUsed: boolean;
  createdAt: string;
}

interface ProviderRuntimeState {
  lastTestedAt?: string;
  lastTestOk?: boolean;
  lastLatencyMs?: number;
  lastError?: string;
  lastErrorCode?: ProviderError['code'];
  updatedAt: string;
}

/**
 * Lightweight usage & health counter stripped of routing-gate bureaucracy.
 * All hot-path key/model failover and cooldown decisions live solely inside comboRouter.ts.
 */
export class QuotaManager {
  private readonly usageLog: UsageEntry[] = [];
  private readonly runtimeByProvider = new Map<AgentProviderId, ProviderRuntimeState>();
  private readonly disabledByUser = new Map<string, Set<AgentProviderId>>();

  private getOrCreateState(providerId: AgentProviderId): ProviderRuntimeState {
    let existing = this.runtimeByProvider.get(providerId);
    if (!existing) {
      existing = { updatedAt: new Date().toISOString() };
      this.runtimeByProvider.set(providerId, existing);
    }
    return existing;
  }

  setProviderEnabled(userId: string, providerId: AgentProviderId, enabled: boolean): void {
    let disabled = this.disabledByUser.get(userId);
    if (!disabled) {
      disabled = new Set<AgentProviderId>();
      this.disabledByUser.set(userId, disabled);
    }
    if (enabled) disabled.delete(providerId);
    else disabled.add(providerId);
  }

  isProviderEnabled(userId: string | undefined, providerId: AgentProviderId): boolean {
    if (!userId) return true;
    return !this.disabledByUser.get(userId)?.has(providerId);
  }

  applyResponseHeaders(_providerId: AgentProviderId, _headers: Headers): void {
    // Intentionally no-op: header parsing removed from hot routing path.
  }

  recordHealthTest(
    providerId: AgentProviderId,
    result: { ok: boolean; latencyMs: number; message: string; error?: ProviderError }
  ): void {
    const state = this.getOrCreateState(providerId);
    const nowIso = new Date().toISOString();
    state.lastTestedAt = nowIso;
    state.lastTestOk = result.ok;
    state.lastLatencyMs = result.latencyMs;
    state.updatedAt = nowIso;
    if (result.ok) {
      state.lastError = undefined;
      state.lastErrorCode = undefined;
    } else {
      state.lastError = result.message;
      state.lastErrorCode = result.error?.code;
    }
  }

  recordSuccess(params: {
    userId: string;
    providerId: AgentProviderId;
    modelId: string;
    agentId: string;
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
    latencyMs: number;
    routingMode: string;
    fallbackUsed: boolean;
  }): void {
    const nowIso = new Date().toISOString();
    const state = this.getOrCreateState(params.providerId);
    state.lastLatencyMs = params.latencyMs;
    state.lastError = undefined;
    state.lastErrorCode = undefined;
    state.updatedAt = nowIso;

    const entry: UsageEntry = {
      id: `usage_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      userId: params.userId,
      providerId: params.providerId,
      modelId: params.modelId,
      agentId: params.agentId,
      inputTokens: params.inputTokens,
      outputTokens: params.outputTokens,
      estimatedCostUsd: params.estimatedCostUsd,
      latencyMs: params.latencyMs,
      status: 'ok',
      routingMode: params.routingMode,
      fallbackUsed: params.fallbackUsed,
      createdAt: nowIso,
    };

    this.usageLog.unshift(entry);
    if (this.usageLog.length > 500) this.usageLog.length = 500;
    void this.persistUsageToSupabase(entry);
  }

  recordFailure(params: {
    userId: string;
    providerId: AgentProviderId;
    modelId: string;
    agentId: string;
    latencyMs: number;
    error: ProviderError;
    routingMode: string;
    fallbackUsed: boolean;
  }): void {
    const nowIso = new Date().toISOString();
    const state = this.getOrCreateState(params.providerId);
    state.lastLatencyMs = params.latencyMs;
    state.lastError = params.error.message;
    state.lastErrorCode = params.error.code;
    state.updatedAt = nowIso;

    const entry: UsageEntry = {
      id: `usage_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      userId: params.userId,
      providerId: params.providerId,
      modelId: params.modelId,
      agentId: params.agentId,
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: 0,
      latencyMs: params.latencyMs,
      status: 'error',
      errorCode: params.error.code,
      errorMessage: params.error.message,
      routingMode: params.routingMode,
      fallbackUsed: params.fallbackUsed,
      createdAt: nowIso,
    };

    this.usageLog.unshift(entry);
    if (this.usageLog.length > 500) this.usageLog.length = 500;
    void this.persistUsageToSupabase(entry);
  }

  private async persistUsageToSupabase(entry: UsageEntry): Promise<void> {
    const admin = getSupabaseAdminClient();
    if (!admin) return;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entry.userId)) {
      return;
    }
    try {
      await admin.from('ai_usage_records').insert({
        user_id: entry.userId,
        provider_key: entry.providerId,
        model_id: entry.modelId,
        agent_key: entry.agentId,
        input_tokens: entry.inputTokens,
        output_tokens: entry.outputTokens,
        estimated_cost_usd: entry.estimatedCostUsd,
        latency_ms: Math.round(entry.latencyMs),
        status: entry.status,
        error_code: entry.errorCode ?? null,
        routing_mode: entry.routingMode,
        quota_source: 'locally_estimated',
        fallback_used: entry.fallbackUsed,
      });
    } catch {
      // Non-fatal
    }
  }

  clearCooldown(providerId: AgentProviderId): void {
    const state = this.runtimeByProvider.get(providerId);
    if (!state) return;
    state.lastError = undefined;
    state.lastErrorCode = undefined;
  }

  getQuotaSnapshot(providerId: AgentProviderId, configured: boolean): ProviderQuotaSnapshot {
    const state = this.runtimeByProvider.get(providerId);
    return {
      providerId,
      status: configured ? 'available' : 'unknown',
      source: configured ? 'locally_estimated' : 'unknown',
      updatedAt: state?.updatedAt ?? new Date().toISOString(),
    };
  }

  getCredentialStatus(
    providerId: AgentProviderId,
    configured: boolean,
    userId?: string
  ): CredentialStatus {
    if (!configured) return 'not_configured';
    if (!this.isProviderEnabled(userId, providerId)) return 'disabled';
    const state = this.runtimeByProvider.get(providerId);
    if (state?.lastErrorCode === 'auth_failed') return 'invalid_credentials';
    if (state?.lastTestOk === false) return 'unavailable';
    if (state?.lastTestOk === true) return 'test_passed';
    return 'configured';
  }

  getRuntimeState(providerId: AgentProviderId): ProviderRuntimeState | undefined {
    return this.runtimeByProvider.get(providerId);
  }

  getUsageSummary(
    userId: string,
    configuredMap: Map<AgentProviderId, boolean>
  ): AIUsageSummaryResponse {
    const now = new Date();
    const todayPrefix = now.toISOString().slice(0, 10);
    const monthPrefix = now.toISOString().slice(0, 7);
    const userEntries = this.usageLog.filter((e) => e.userId === userId);

    const byProvider: ProviderUsageBreakdown[] = AGENT_PROVIDERS.map((p) => {
      const pEntries = userEntries.filter((e) => e.providerId === p.id);
      const okEntries = pEntries.filter((e) => e.status === 'ok');
      const state = this.runtimeByProvider.get(p.id);
      const configured = configuredMap.get(p.id) ?? false;
      const avgLatencyMs =
        okEntries.length > 0
          ? Math.round(okEntries.reduce((s, e) => s + e.latencyMs, 0) / okEntries.length)
          : state?.lastLatencyMs ?? 0;

      return {
        providerId: p.id,
        providerName: p.name,
        requestsToday: pEntries.filter((e) => e.createdAt.startsWith(todayPrefix)).length,
        requestsMonth: pEntries.filter((e) => e.createdAt.startsWith(monthPrefix)).length,
        inputTokens: pEntries.reduce((s, e) => s + e.inputTokens, 0),
        outputTokens: pEntries.reduce((s, e) => s + e.outputTokens, 0),
        estimatedCostUsd: Number(
          pEntries.reduce((s, e) => s + e.estimatedCostUsd, 0).toFixed(6)
        ),
        avgLatencyMs,
        errorCount: pEntries.filter((e) => e.status === 'error').length,
        lastTestedAt: state?.lastTestedAt,
        credentialStatus: this.getCredentialStatus(p.id, configured, userId),
        quota: this.getQuotaSnapshot(p.id, configured),
      };
    });

    const recentErrors: AIErrorLogSummary[] = userEntries
      .filter((e) => e.status === 'error')
      .slice(0, 15)
      .map((e) => ({
        id: e.id,
        providerId: e.providerId,
        modelId: e.modelId,
        code: e.errorCode ?? 'unknown',
        message: e.errorMessage ?? 'Request failed',
        createdAt: e.createdAt,
      }));

    return {
      todayRequests: userEntries.filter((e) => e.createdAt.startsWith(todayPrefix)).length,
      monthRequests: userEntries.filter((e) => e.createdAt.startsWith(monthPrefix)).length,
      totalInputTokens: userEntries.reduce((s, e) => s + e.inputTokens, 0),
      totalOutputTokens: userEntries.reduce((s, e) => s + e.outputTokens, 0),
      estimatedCostUsd: Number(
        userEntries.reduce((s, e) => s + e.estimatedCostUsd, 0).toFixed(6)
      ),
      byProvider,
      recentErrors,
      generatedAt: now.toISOString(),
    };
  }

  clearUserData(userId: string): void {
    this.disabledByUser.delete(userId);
    for (let i = this.usageLog.length - 1; i >= 0; i--) {
      if (this.usageLog[i].userId === userId) {
        this.usageLog.splice(i, 1);
      }
    }
  }

  resetForTests(): void {
    this.usageLog.length = 0;
    this.runtimeByProvider.clear();
    this.disabledByUser.clear();
  }
}

export const sharedQuotaManager = new QuotaManager();
