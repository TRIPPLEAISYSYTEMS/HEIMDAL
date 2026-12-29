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
  quotaSource: ProviderQuotaSnapshot['source'];
  fallbackUsed: boolean;
  createdAt: string;
}

interface ProviderRuntimeState {
  lastTestedAt?: string;
  lastTestOk?: boolean;
  lastLatencyMs?: number;
  lastError?: string;
  lastErrorCode?: ProviderError['code'];
  cooldownUntilMs?: number;
  exhaustedUntilMs?: number;
  remainingRequests?: number;
  remainingTokens?: number;
  limitRequests?: number;
  limitTokens?: number;
  resetAt?: string;
  quotaSource: ProviderQuotaSnapshot['source'];
  updatedAt: string;
}

interface ModelRuntimeState {
  latencySamplesMs: number[];
  cooldownUntilMs?: number;
  consecutiveTimeouts: number;
}

export class QuotaManager {
  private readonly usageLog: UsageEntry[] = [];
  private readonly runtimeByProvider = new Map<AgentProviderId, ProviderRuntimeState>();
  private readonly modelStateByKey = new Map<string, ModelRuntimeState>();
  private readonly disabledByUser = new Map<string, Set<AgentProviderId>>();

  private modelKey(providerId: AgentProviderId, modelId: string): string {
    return `${providerId}::${modelId}`;
  }

  private getOrCreateModelState(providerId: AgentProviderId, modelId: string): ModelRuntimeState {
    const key = this.modelKey(providerId, modelId);
    let existing = this.modelStateByKey.get(key);
    if (!existing) {
      existing = { latencySamplesMs: [], consecutiveTimeouts: 0 };
      this.modelStateByKey.set(key, existing);
    }
    return existing;
  }

  recordModelSuccess(providerId: AgentProviderId, modelId: string, latencyMs: number): void {
    const mState = this.getOrCreateModelState(providerId, modelId);
    mState.consecutiveTimeouts = 0;
    mState.cooldownUntilMs = undefined;
    if (latencyMs > 0) {
      mState.latencySamplesMs.unshift(latencyMs);
      if (mState.latencySamplesMs.length > 12) mState.latencySamplesMs.length = 12;
    }
  }

  recordModelTimeout(providerId: AgentProviderId, modelId: string, cooldownMs = 90_000): void {
    const mState = this.getOrCreateModelState(providerId, modelId);
    mState.consecutiveTimeouts += 1;
    mState.cooldownUntilMs =
      Date.now() + Math.min(300_000, cooldownMs * mState.consecutiveTimeouts);
  }

  getModelAverageLatencyMs(providerId: AgentProviderId, modelId: string): number | undefined {
    const mState = this.modelStateByKey.get(this.modelKey(providerId, modelId));
    if (!mState || mState.latencySamplesMs.length === 0) return undefined;
    return Math.round(
      mState.latencySamplesMs.reduce((sum, v) => sum + v, 0) / mState.latencySamplesMs.length
    );
  }

  isModelCoolingDown(providerId: AgentProviderId, modelId: string, now = Date.now()): boolean {
    const mState = this.modelStateByKey.get(this.modelKey(providerId, modelId));
    return Boolean(mState?.cooldownUntilMs && mState.cooldownUntilMs > now);
  }

  private getOrCreateState(providerId: AgentProviderId): ProviderRuntimeState {
    let existing = this.runtimeByProvider.get(providerId);
    if (!existing) {
      existing = {
        quotaSource: 'unknown',
        updatedAt: new Date().toISOString(),
      };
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
    if (enabled) {
      disabled.delete(providerId);
    } else {
      disabled.add(providerId);
    }
  }

  isProviderEnabled(userId: string | undefined, providerId: AgentProviderId): boolean {
    if (!userId) return true;
    const disabled = this.disabledByUser.get(userId);
    return !disabled?.has(providerId);
  }

  applyResponseHeaders(providerId: AgentProviderId, headers: Headers): void {
    const reqRem = Number(
      headers.get('x-ratelimit-remaining-requests') ??
        headers.get('x-ratelimit-remaining-requests-day') ??
        ''
    );
    const tokRem = Number(
      headers.get('x-ratelimit-remaining-tokens') ??
        headers.get('x-ratelimit-remaining-tokens-minute') ??
        ''
    );
    const reqLimit = Number(headers.get('x-ratelimit-limit-requests') ?? '');
    const tokLimit = Number(headers.get('x-ratelimit-limit-tokens') ?? '');
    const resetRaw =
      headers.get('x-ratelimit-reset-requests') ??
      headers.get('x-ratelimit-reset-tokens') ??
      headers.get('retry-after');

    if (
      !Number.isFinite(reqRem) &&
      !Number.isFinite(tokRem) &&
      !Number.isFinite(reqLimit) &&
      !Number.isFinite(tokLimit)
    ) {
      return;
    }

    const state = this.getOrCreateState(providerId);
    if (Number.isFinite(reqRem)) state.remainingRequests = reqRem;
    if (Number.isFinite(tokRem)) state.remainingTokens = tokRem;
    if (Number.isFinite(reqLimit)) state.limitRequests = reqLimit;
    if (Number.isFinite(tokLimit)) state.limitTokens = tokLimit;
    if (resetRaw) state.resetAt = resetRaw.slice(0, 64);
    state.quotaSource = 'provider_reported';
    state.updatedAt = new Date().toISOString();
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
      state.cooldownUntilMs = undefined;
      state.exhaustedUntilMs = undefined;
      if (state.quotaSource === 'unknown') {
        state.quotaSource = 'locally_estimated';
      }
    } else {
      state.lastError = result.message;
      state.lastErrorCode = result.error?.code;
      if (result.error?.code === 'rate_limited') {
        state.cooldownUntilMs = Date.now() + (result.error.retryAfterMs ?? 60_000);
      } else if (result.error?.code === 'quota_exhausted') {
        state.exhaustedUntilMs = Date.now() + (result.error.retryAfterMs ?? 5 * 60 * 1000);
      }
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
    state.cooldownUntilMs = undefined;
    state.exhaustedUntilMs = undefined;
    if (state.quotaSource === 'unknown') {
      state.quotaSource = 'locally_estimated';
    }
    state.updatedAt = nowIso;
    this.recordModelSuccess(params.providerId, params.modelId, params.latencyMs);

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
      quotaSource: state.quotaSource,
      fallbackUsed: params.fallbackUsed,
      createdAt: nowIso,
    };

    this.usageLog.unshift(entry);
    if (this.usageLog.length > 1000) {
      this.usageLog.length = 1000;
    }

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
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const state = this.getOrCreateState(params.providerId);
    state.lastLatencyMs = params.latencyMs;
    state.lastError = params.error.message;
    state.lastErrorCode = params.error.code;
    state.updatedAt = nowIso;

    if (params.error.code === 'rate_limited') {
      state.cooldownUntilMs = now + (params.error.retryAfterMs ?? 60_000);
    } else if (params.error.code === 'quota_exhausted') {
      state.exhaustedUntilMs = now + (params.error.retryAfterMs ?? 5 * 60 * 1000);
    } else if (params.error.code === 'timeout') {
      this.recordModelTimeout(params.providerId, params.modelId);
    }

    if (state.quotaSource === 'unknown') {
      state.quotaSource = 'locally_estimated';
    }

    const entry: UsageEntry = {
      id: `usage_${now}_${Math.random().toString(36).slice(2, 7)}`,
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
      quotaSource: state.quotaSource,
      fallbackUsed: params.fallbackUsed,
      createdAt: nowIso,
    };

    this.usageLog.unshift(entry);
    if (this.usageLog.length > 1000) {
      this.usageLog.length = 1000;
    }

    void this.persistUsageToSupabase(entry);
  }

  private async persistUsageToSupabase(entry: UsageEntry): Promise<void> {
    const admin = getSupabaseAdminClient();
    if (!admin) return;
    // Skip non-UUID test IDs to avoid noisy Postgres syntax errors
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
        quota_source: entry.quotaSource,
        fallback_used: entry.fallbackUsed,
      });
    } catch {
      // Non-fatal if migration hasn't been applied yet or DB offline
    }
  }

  isOnCooldown(providerId: AgentProviderId, now = Date.now()): boolean {
    const state = this.runtimeByProvider.get(providerId);
    if (!state) return false;
    if (state.cooldownUntilMs && state.cooldownUntilMs > now) return true;
    if (state.exhaustedUntilMs && state.exhaustedUntilMs > now) return true;
    return false;
  }

  hasAuthFailure(providerId: AgentProviderId): boolean {
    const state = this.runtimeByProvider.get(providerId);
    return state?.lastErrorCode === 'auth_failed';
  }

  clearCooldown(providerId: AgentProviderId): void {
    const state = this.runtimeByProvider.get(providerId);
    if (!state) return;
    state.cooldownUntilMs = undefined;
    state.exhaustedUntilMs = undefined;
    state.lastError = undefined;
    state.lastErrorCode = undefined;
  }

  getQuotaSnapshot(providerId: AgentProviderId, configured: boolean): ProviderQuotaSnapshot {
    const state = this.runtimeByProvider.get(providerId);
    const now = Date.now();
    if (!configured) {
      return {
        providerId,
        status: 'unknown',
        source: 'unknown',
        updatedAt: state?.updatedAt ?? new Date(now).toISOString(),
      };
    }

    let status: ProviderQuotaSnapshot['status'] = 'available';
    let cooldownUntil: string | undefined;
    if (state?.exhaustedUntilMs && state.exhaustedUntilMs > now) {
      status = 'exhausted';
      cooldownUntil = new Date(state.exhaustedUntilMs).toISOString();
    } else if (state?.cooldownUntilMs && state.cooldownUntilMs > now) {
      status = 'cooldown';
      cooldownUntil = new Date(state.cooldownUntilMs).toISOString();
    }

    return {
      providerId,
      status,
      remainingRequests: state?.remainingRequests,
      remainingTokens: state?.remainingTokens,
      limitRequests: state?.limitRequests,
      limitTokens: state?.limitTokens,
      resetAt: state?.resetAt,
      cooldownUntil,
      source: state?.quotaSource ?? 'locally_estimated',
      updatedAt: state?.updatedAt ?? new Date(now).toISOString(),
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
    const now = Date.now();
    if (state?.lastErrorCode === 'auth_failed') return 'invalid_credentials';
    if (
      (state?.cooldownUntilMs && state.cooldownUntilMs > now) ||
      (state?.exhaustedUntilMs && state.exhaustedUntilMs > now)
    ) {
      return 'rate_limited';
    }
    if (state?.lastTestOk === false) return 'unavailable';
    if (state?.lastTestOk === true) return 'test_passed';
    return 'configured';
  }

  getRuntimeState(providerId: AgentProviderId): ProviderRuntimeState | undefined {
    return this.runtimeByProvider.get(providerId);
  }

  getAverageLatencyMs(providerId: AgentProviderId): number | undefined {
    const entries = this.usageLog.filter(
      (e) => e.providerId === providerId && e.status === 'ok' && e.latencyMs > 0
    );
    if (entries.length > 0) {
      const sample = entries.slice(0, 12);
      return Math.round(sample.reduce((sum, e) => sum + e.latencyMs, 0) / sample.length);
    }
    return this.runtimeByProvider.get(providerId)?.lastLatencyMs;
  }

  getUsageSummary(
    userId: string,
    configuredMap: Map<AgentProviderId, boolean>
  ): AIUsageSummaryResponse {
    const now = new Date();
    const todayPrefix = now.toISOString().slice(0, 10);
    const monthPrefix = now.toISOString().slice(0, 7);

    const userEntries = this.usageLog.filter((e) => e.userId === userId);
    const todayEntries = userEntries.filter((e) => e.createdAt.startsWith(todayPrefix));
    const monthEntries = userEntries.filter((e) => e.createdAt.startsWith(monthPrefix));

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
      todayRequests: todayEntries.length,
      monthRequests: monthEntries.length,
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
    this.modelStateByKey.clear();
    this.disabledByUser.clear();
  }
}

export const sharedQuotaManager = new QuotaManager();
