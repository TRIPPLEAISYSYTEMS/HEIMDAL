import type { AgentProviderId, ModelDescriptor } from '../../src/lib/ai/aiTypes.ts';
import { discoverOllamaModels, resolveOllamaEndpoint } from './providers/ollamaProvider.ts';
import {
  getOrderedNvidiaKeys,
  markNvidiaKeyCooldown,
  markNvidiaKeyHealthy,
  shouldRotateNvidiaKey,
} from './nvidiaKeyPool.ts';
import { normalizeProviderError } from './providerErrors.ts';
import { getUserProviderCredential } from './userProviderCredentials.ts';

function inferModelCapabilities(
  modelId: string,
  modality?: string
): {
  supportsVision: boolean;
  supportsReasoning: boolean;
  supportsCoding: boolean;
  supportsTools: boolean;
} {
  const lower = modelId.toLowerCase();
  const supportsVision =
    Boolean(modality && modality.toLowerCase().includes('image')) ||
    /vision|vl|gemini|claude|gemma-3|llama-3\.2-.*-vision|llama-4|pixtral|llava|qwen2\.5-vl/.test(
      lower
    );
  const supportsReasoning = /r1|qwq|reasoner|thinking|o1|deepseek-r1|qwen3/.test(lower);
  const supportsCoding = /coder|codestral|devstral|code|qwen3-coder/.test(lower);
  const supportsTools = !/r1|gemma|whisper|guard|tts|audio/.test(lower);
  return { supportsVision, supportsReasoning, supportsCoding, supportsTools };
}

export async function refreshOpenRouterCatalog(apiKeyOverride?: string): Promise<{
  models: ModelDescriptor[];
  source: string;
}> {
  const apiKey = apiKeyOverride?.trim() || process.env.OPENROUTER_API_KEY?.trim();
  const headers: Record<string, string> = {};
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const res = await fetch('https://openrouter.ai/api/v1/models', {
    headers,
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    throw normalizeProviderError('openrouter', res.status, await res.text().catch(() => ''));
  }
  const json = (await res.json()) as {
    data?: {
      id?: string;
      name?: string;
      context_length?: number;
      architecture?: { modality?: string };
      pricing?: { prompt?: string; completion?: string };
      supported_parameters?: string[];
    }[];
  };
  const nowIso = new Date().toISOString();
  const discovered: ModelDescriptor[] = [];

  for (const item of json.data ?? []) {
    const id = item.id?.trim();
    if (!id) continue;
    const promptPrice = Number(item.pricing?.prompt ?? 'NaN');
    const completionPrice = Number(item.pricing?.completion ?? 'NaN');
    const isZeroCost =
      id.endsWith(':free') ||
      (Number.isFinite(promptPrice) &&
        Number.isFinite(completionPrice) &&
        promptPrice === 0 &&
        completionPrice === 0);

    // Keep verified free models + curated popular frontier options accurately classified
    if (!isZeroCost && discovered.length > 60) continue;

    const caps = inferModelCapabilities(id, item.architecture?.modality);
    const hasToolsParam = Array.isArray(item.supported_parameters)
      ? item.supported_parameters.includes('tools')
      : caps.supportsTools;

    discovered.push({
      providerId: 'openrouter',
      modelId: id,
      displayName: item.name?.trim() || id,
      freeTierStatus: isZeroCost
        ? 'verified_free'
        : Number.isFinite(promptPrice) && promptPrice > 0
        ? 'paid'
        : 'unknown',
      supportsStreaming: true,
      supportsTools: hasToolsParam,
      supportsVision: caps.supportsVision,
      supportsReasoning: caps.supportsReasoning,
      supportsCoding: caps.supportsCoding,
      contextWindow:
        typeof item.context_length === 'number' && item.context_length > 0
          ? item.context_length
          : undefined,
      inputPricePerMillion: Number.isFinite(promptPrice)
        ? Number((promptPrice * 1_000_000).toFixed(4))
        : undefined,
      outputPricePerMillion: Number.isFinite(completionPrice)
        ? Number((completionPrice * 1_000_000).toFixed(4))
        : undefined,
      lastVerifiedAt: nowIso,
      sourceUrl: 'https://openrouter.ai/api/v1/models',
      discoverySource: 'live_api',
      isAvailable: true,
      tierHint: isZeroCost ? 'Verified Free' : 'Paid Route',
    });
  }

  // Sort verified free models first so they surface prominently in the picker and library
  discovered.sort((a, b) => {
    if (a.freeTierStatus === 'verified_free' && b.freeTierStatus !== 'verified_free') return -1;
    if (b.freeTierStatus === 'verified_free' && a.freeTierStatus !== 'verified_free') return 1;
    return a.displayName.localeCompare(b.displayName);
  });

  return {
    models: discovered.slice(0, 80),
    source: 'https://openrouter.ai/api/v1/models',
  };
}

export async function refreshGroqCatalog(apiKeyOverride?: string): Promise<{
  models: ModelDescriptor[];
  source: string;
}> {
  const apiKey = apiKeyOverride?.trim() || process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw normalizeProviderError('groq', 401, 'GROQ_API_KEY is not configured.');
  }
  const res = await fetch('https://api.groq.com/openai/v1/models', {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    throw normalizeProviderError('groq', res.status, await res.text().catch(() => ''));
  }
  const json = (await res.json()) as {
    data?: { id?: string; active?: boolean; context_window?: number }[];
  };
  const nowIso = new Date().toISOString();
  const models: ModelDescriptor[] = (json.data ?? [])
    .filter((m) => {
      const id = (m.id || '').toLowerCase();
      if (!id || m.active === false) return false;
      return !/whisper|tts|playai|guard|prompt-guard|orpheus/.test(id);
    })
    .map((m) => {
      const id = m.id!;
      const caps = inferModelCapabilities(id);
      return {
        providerId: 'groq' as const,
        modelId: id,
        displayName: `${id} (Groq)`,
        freeTierStatus: 'verified_free' as const,
        supportsStreaming: true,
        supportsTools: caps.supportsTools,
        supportsVision: caps.supportsVision,
        supportsReasoning: caps.supportsReasoning,
        supportsCoding: caps.supportsCoding,
        contextWindow: m.context_window,
        inputPricePerMillion: 0,
        outputPricePerMillion: 0,
        lastVerifiedAt: nowIso,
        sourceUrl: 'https://api.groq.com/openai/v1/models',
        discoverySource: 'live_api' as const,
        isAvailable: true,
        tierHint: 'Free Tier · LPU',
      };
    });

  return { models, source: 'https://api.groq.com/openai/v1/models' };
}

export async function refreshCerebrasCatalog(apiKeyOverride?: string): Promise<{
  models: ModelDescriptor[];
  source: string;
}> {
  const apiKey = apiKeyOverride?.trim() || process.env.CEREBRAS_API_KEY?.trim();
  if (!apiKey) {
    throw normalizeProviderError('cerebras', 401, 'CEREBRAS_API_KEY is not configured.');
  }
  const res = await fetch('https://api.cerebras.ai/v1/models', {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    throw normalizeProviderError('cerebras', res.status, await res.text().catch(() => ''));
  }
  const json = (await res.json()) as { data?: { id?: string }[] };
  const nowIso = new Date().toISOString();
  const models: ModelDescriptor[] = (json.data ?? [])
    .filter((m) => Boolean(m.id))
    .map((m) => {
      const id = m.id!;
      const caps = inferModelCapabilities(id);
      return {
        providerId: 'cerebras' as const,
        modelId: id,
        displayName: `${id} (Cerebras)`,
        freeTierStatus: 'verified_free' as const,
        supportsStreaming: true,
        supportsTools: caps.supportsTools,
        supportsVision: caps.supportsVision,
        supportsReasoning: caps.supportsReasoning,
        supportsCoding: caps.supportsCoding,
        contextWindow: 128000,
        inputPricePerMillion: 0,
        outputPricePerMillion: 0,
        lastVerifiedAt: nowIso,
        sourceUrl: 'https://api.cerebras.ai/v1/models',
        discoverySource: 'live_api' as const,
        isAvailable: true,
        tierHint: 'Free Tier · Cerebras',
      };
    });

  return { models, source: 'https://api.cerebras.ai/v1/models' };
}

export async function refreshNvidiaCatalog(
  apiKeyOverride?: string,
  userId?: string
): Promise<{
  models: ModelDescriptor[];
  source: string;
}> {
  const { keys } = getOrderedNvidiaKeys(userId, apiKeyOverride);
  if (keys.length === 0) {
    throw normalizeProviderError('nvidia', 401, 'NVIDIA_API_KEY is not configured.');
  }

  let res: Response | null = null;
  let lastError: unknown = null;
  for (const apiKey of keys) {
    const attempt = await fetch('https://integrate.api.nvidia.com/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(12_000),
    });
    if (attempt.ok) {
      markNvidiaKeyHealthy(apiKey);
      res = attempt;
      break;
    }
    const errText = await attempt.text().catch(() => '');
    const normalized = normalizeProviderError(
      'nvidia',
      attempt.status,
      errText,
      attempt.headers.get('retry-after')
    );
    lastError = normalized;
    if (shouldRotateNvidiaKey(normalized.details.code)) {
      markNvidiaKeyCooldown(
        apiKey,
        normalized.details.code as 'rate_limited' | 'quota_exhausted' | 'auth_failed',
        normalized.details.retryAfterMs
      );
      continue;
    }
    throw normalized;
  }

  if (!res) {
    throw lastError ?? normalizeProviderError('nvidia', 429, 'All NVIDIA API keys are rate limited.');
  }
  const json = (await res.json()) as {
    data?: { id?: string; owned_by?: string }[];
  };
  const nowIso = new Date().toISOString();
  const models: ModelDescriptor[] = (json.data ?? [])
    .filter((m) => {
      const id = (m.id || '').toLowerCase();
      if (!id) return false;
      return !/embed|rerank|guard|safety|whisper|tts|audio|asr|parakeet|riva|parse|ocr|deplot|kosmos|neva|paligemma|reward/.test(
        id
      );
    })
    .map((m) => {
      const id = m.id!;
      const caps = inferModelCapabilities(id);
      return {
        providerId: 'nvidia' as const,
        modelId: id,
        displayName: `${id} (NIM)`,
        freeTierStatus: 'free_limited' as const,
        supportsStreaming: true,
        supportsTools: caps.supportsTools,
        supportsVision: caps.supportsVision,
        supportsReasoning: caps.supportsReasoning,
        supportsCoding: caps.supportsCoding,
        lastVerifiedAt: nowIso,
        sourceUrl: 'https://integrate.api.nvidia.com/v1/models',
        discoverySource: 'live_api' as const,
        isAvailable: true,
        tierHint: 'NVIDIA NIM',
      };
    });

  // Surface widely used chat/reasoning families first
  models.sort((a, b) => {
    const rank = (id: string) =>
      /llama-3\.3|llama-4|deepseek-r1|deepseek-v3|nemotron.*ultra|qwen.*instruct/i.test(id) ? 0 : 1;
    const diff = rank(a.modelId) - rank(b.modelId);
    return diff !== 0 ? diff : a.modelId.localeCompare(b.modelId);
  });

  return {
    models: models.slice(0, 80),
    source: 'https://integrate.api.nvidia.com/v1/models',
  };
}

export async function discoverModelsForProvider(
  providerId: AgentProviderId,
  userId?: string
): Promise<{ models: ModelDescriptor[]; source: string } | null> {
  const userCred = getUserProviderCredential(userId, providerId);
  if (providerId === 'openrouter') return refreshOpenRouterCatalog(userCred?.apiKey);
  if (providerId === 'groq') return refreshGroqCatalog(userCred?.apiKey);
  if (providerId === 'cerebras') return refreshCerebrasCatalog(userCred?.apiKey);
  if (providerId === 'nvidia') return refreshNvidiaCatalog(userCred?.apiKey, userId);
  if (providerId === 'ollama') {
    const endpoint = userCred?.baseUrl || resolveOllamaEndpoint(userId);
    if (!endpoint) {
      throw normalizeProviderError('ollama', 401, 'OLLAMA_BASE_URL is not configured.');
    }
    const models = await discoverOllamaModels(endpoint);
    return { models, source: `${endpoint}/api/tags` };
  }
  return null;
}
