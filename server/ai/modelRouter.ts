import type {
  AgentProviderId,
  FreeTierStatus,
  ModelDescriptor,
  ProviderCatalogEntry,
  RouteSelectionExplanation,
  RoutingMode,
  TaskProfile,
} from '../../src/lib/ai/aiTypes.ts';
import type { QuotaManager } from './quotaManager.ts';

export interface RouteCandidate {
  providerId: AgentProviderId;
  model: ModelDescriptor;
  score: number;
  isLocal: boolean;
}

export interface RoutePlanInput {
  mode: RoutingMode;
  taskProfile: TaskProfile;
  preferredProviderId: AgentProviderId;
  preferredModelId: string;
  allowPaidFallback?: boolean;
  costCeilingUsd?: number;
  requiresVision: boolean;
  requiresStreaming?: boolean;
  catalog: ProviderCatalogEntry[];
  quotaManager: QuotaManager;
  userId?: string;
}

export type RoutePlanResult =
  | {
      ok: true;
      candidates: RouteCandidate[];
      explanation: RouteSelectionExplanation;
    }
  | {
      ok: false;
      code:
        | 'no_provider_configured'
        | 'no_free_model_available'
        | 'manual_model_unavailable'
        | 'unsupported_capability';
      message: string;
      alternatives: { providerId: AgentProviderId; modelId: string; displayName: string }[];
    };

function isStrictlyVerifiedFree(status: FreeTierStatus): boolean {
  return status === 'verified_free';
}

function estimateModelCost(model: ModelDescriptor): number {
  if (isStrictlyVerifiedFree(model.freeTierStatus)) return 0;
  if (
    typeof model.inputPricePerMillion === 'number' &&
    typeof model.outputPricePerMillion === 'number'
  ) {
    return (model.inputPricePerMillion + model.outputPricePerMillion) / 1000;
  }
  // Paid/unknown without explicit pricing exceeds $0 ceiling
  return 1;
}

function scoreCandidate(
  provider: ProviderCatalogEntry,
  model: ModelDescriptor,
  taskProfile: TaskProfile,
  avgLatencyMs: number | undefined,
  isCoolingDown: boolean
): number {
  let score = 0;

  if (isCoolingDown) score -= 60;

  if (model.freeTierStatus === 'verified_free') score += 50;
  else if (model.freeTierStatus === 'free_limited') score += 32;

  if (provider.credentialStatus === 'test_passed') score += 25;
  else if (provider.credentialStatus === 'configured') score += 15;

  if (provider.isLocal) score += 12;
  if (model.supportsTools) score += 8;

  if (taskProfile === 'reasoning') {
    if (model.supportsReasoning) score += 30;
  } else if (taskProfile === 'coding') {
    if (model.supportsCoding) score += 30;
  } else if (taskProfile === 'vision') {
    if (model.supportsVision) score += 35;
  } else if (taskProfile === 'long_context') {
    if ((model.contextWindow ?? 0) >= 128_000) score += 28;
  } else if (taskProfile === 'fast') {
    if (/flash|instant|lightning|8b|mini|fast|lite/i.test(`${model.modelId} ${model.displayName}`)) {
      score += 24;
    }
    if (provider.id === 'groq' || provider.id === 'cerebras') score += 16;
  }

  // Prefer Priority 1 verified providers gently on ties
  if (provider.id === 'gemini') score += 10;
  else if (provider.id === 'groq' || provider.id === 'openrouter') score += 8;
  else if (provider.id === 'cerebras' || provider.id === 'cloudflare') score += 6;

  if (typeof avgLatencyMs === 'number' && avgLatencyMs > 0) {
    if (avgLatencyMs <= 1000) score += 12;
    else if (avgLatencyMs <= 2000) score += 6;
    else score -= Math.min(40, Math.round((avgLatencyMs - 1500) / 200));
  }
  return score;
}

export function selectRoutePlan(input: RoutePlanInput): RoutePlanResult {
  const configuredProviders = input.catalog.filter((p) => p.configured && p.enabled);

  if (configuredProviders.length === 0) {
    return {
      ok: false,
      code: 'no_provider_configured',
      message:
        'No AI providers are configured yet. Open Connections to configure a server API key (e.g. GEMINI_API_KEY, OPENROUTER_API_KEY, GROQ_API_KEY) or a local Ollama endpoint.',
      alternatives: [],
    };
  }

  // Gather eligible alternatives for clear user messaging on failures
  const availableAlternatives = configuredProviders
    .filter(
      (p) =>
        !input.quotaManager.isOnCooldown(p.id) &&
        !input.quotaManager.hasAuthFailure(p.id)
    )
    .flatMap((p) =>
      p.models
        .filter((m) => m.isAvailable && (!input.requiresVision || m.supportsVision))
        .slice(0, 2)
        .map((m) => ({
          providerId: p.id,
          modelId: m.modelId,
          displayName: m.displayName,
        }))
    )
    .slice(0, 6);

  if (input.mode === 'manual') {
    const provider = input.catalog.find((p) => p.id === input.preferredProviderId);
    if (!provider || !provider.configured) {
      return {
        ok: false,
        code: 'manual_model_unavailable',
        message: `${provider?.name ?? input.preferredProviderId} is not configured. Configure its server credentials or switch to Auto Free.`,
        alternatives: availableAlternatives,
      };
    }
    if (!provider.enabled) {
      return {
        ok: false,
        code: 'manual_model_unavailable',
        message: `${provider.name} is currently disabled in Connections. Enable it or select another model.`,
        alternatives: availableAlternatives,
      };
    }
    if (input.quotaManager.isOnCooldown(provider.id)) {
      const snap = input.quotaManager.getQuotaSnapshot(provider.id, true);
      return {
        ok: false,
        code: 'manual_model_unavailable',
        message: `${provider.name} is currently in a rate-limit cooldown${snap.cooldownUntil ? ` until ${new Date(snap.cooldownUntil).toLocaleTimeString()}` : ''}. In Manual mode HEIMDAL will not silently switch models — choose an alternative or switch to Auto Free.`,
        alternatives: availableAlternatives,
      };
    }

    const foundModel =
      provider.models.find((m) => m.modelId === input.preferredModelId) ??
      provider.models[0];

    if (!foundModel) {
      return {
        ok: false,
        code: 'manual_model_unavailable',
        message: `Model "${input.preferredModelId}" was not found for ${provider.name}.`,
        alternatives: availableAlternatives,
      };
    }
    if (!foundModel.isAvailable) {
      return {
        ok: false,
        code: 'manual_model_unavailable',
        message: `Model "${foundModel.displayName}" is marked unavailable upstream. Refresh the catalogue or choose another model.`,
        alternatives: availableAlternatives,
      };
    }
    if (input.requiresVision && !foundModel.supportsVision) {
      return {
        ok: false,
        code: 'unsupported_capability',
        message: `"${foundModel.displayName}" on ${provider.name} does not support image/vision attachments. Remove image attachments or choose a vision-capable model (e.g. Gemini 4 Hydrogen).`,
        alternatives: availableAlternatives,
      };
    }

    return {
      ok: true,
      candidates: [{ providerId: provider.id, model: foundModel, score: 100, isLocal: provider.isLocal }],
      explanation: {
        mode: 'manual',
        taskProfile: input.taskProfile,
        selectedProviderId: provider.id,
        selectedModelId: foundModel.modelId,
        reason: `Manual selection: ${provider.name} · ${foundModel.displayName}`,
        fallbackUsed: false,
        candidateCount: 1,
        excludedReasons: [],
      },
    };
  }

  const effectiveCeiling =
    input.mode === 'auto_free'
      ? 0
      : input.allowPaidFallback
      ? input.costCeilingUsd ?? 10
      : 0;

  const excludedReasons: string[] = [];
  const eligible: RouteCandidate[] = [];

  for (const provider of configuredProviders) {
    if (input.quotaManager.hasAuthFailure(provider.id)) {
      excludedReasons.push(`${provider.name}: authentication error`);
      continue;
    }
    if (input.quotaManager.isOnCooldown(provider.id)) {
      excludedReasons.push(`${provider.name}: rate-limit/quota cooldown active`);
      continue;
    }

    const avgLatency = input.quotaManager.getAverageLatencyMs(provider.id);

    for (const model of provider.models) {
      if (!model.isAvailable) {
        excludedReasons.push(`${model.modelId}: unavailable`);
        continue;
      }
      if (input.requiresStreaming && !model.supportsStreaming) {
        continue;
      }
      if (input.requiresVision && !model.supportsVision) {
        continue;
      }

      if (input.mode === 'auto_free') {
        if (!isStrictlyVerifiedFree(model.freeTierStatus)) {
          continue;
        }
      } else {
        // auto_best: respect cost ceiling (default $0 unless paid opt-in enabled)
        if (!isStrictlyVerifiedFree(model.freeTierStatus)) {
          if (effectiveCeiling <= 0 || model.freeTierStatus === 'unknown') {
            continue;
          }
          if (model.freeTierStatus !== 'free_limited' && estimateModelCost(model) > effectiveCeiling) {
            continue;
          }
        }
      }

      const modelLatency =
        input.quotaManager.getModelAverageLatencyMs(provider.id, model.modelId) ?? avgLatency;
      const modelCooling = input.quotaManager.isModelCoolingDown(provider.id, model.modelId);
      eligible.push({
        providerId: provider.id,
        model,
        score: scoreCandidate(provider, model, input.taskProfile, modelLatency, modelCooling),
        isLocal: provider.isLocal,
      });
    }
  }

  eligible.sort((a, b) => b.score - a.score);

  if (eligible.length === 0) {
    const freeHint =
      input.mode === 'auto_free' || effectiveCeiling === 0
        ? 'No verified free model is currently eligible (check provider keys, active cooldowns, or attachment capability requirements). Paid/unknown models are never selected silently.'
        : 'No configured model matched the current capability and cost constraints.';
    return {
      ok: false,
      code: 'no_free_model_available',
      message: freeHint,
      alternatives: [],
    };
  }

  // Deduplicate so fallback tries diverse providers before repeating same provider
  const ordered: RouteCandidate[] = [];
  const seenProviders = new Set<AgentProviderId>();
  const deferred: RouteCandidate[] = [];
  for (const cand of eligible) {
    if (!seenProviders.has(cand.providerId)) {
      seenProviders.add(cand.providerId);
      ordered.push(cand);
    } else {
      deferred.push(cand);
    }
  }
  ordered.push(...deferred);

  const top = ordered[0];
  const topProvider = input.catalog.find((p) => p.id === top.providerId);
  const modeLabel = input.mode === 'auto_free' ? 'Auto Free' : 'Auto Best ($0 ceiling)';
  const reason = `${modeLabel} selected ${topProvider?.name ?? top.providerId} · ${top.model.displayName} (${top.model.freeTierStatus}, profile: ${input.taskProfile}).`;

  return {
    ok: true,
    candidates: ordered,
    explanation: {
      mode: input.mode,
      taskProfile: input.taskProfile,
      selectedProviderId: top.providerId,
      selectedModelId: top.model.modelId,
      reason,
      fallbackUsed: false,
      candidateCount: ordered.length,
      excludedReasons: excludedReasons.slice(0, 6),
    },
  };
}
