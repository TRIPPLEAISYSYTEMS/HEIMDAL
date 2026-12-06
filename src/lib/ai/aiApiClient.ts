import { resolveAgentApiUrl, type AgentProviderId } from '../agentProviders';
import { supabase } from '../supabase';
import type {
  AIUsageSummaryResponse,
  CompareModelResult,
  ExternalAIShortcut,
  ProviderCatalogEntry,
  RouteSelectionExplanation,
  RoutingMode,
  TaskProfile,
} from './aiTypes';

export interface CatalogResponse {
  providers: ProviderCatalogEntry[];
  externalShortcuts: ExternalAIShortcut[];
  discoveryUpdatedAt?: string;
}

export interface RoutePreviewResponse {
  ok: boolean;
  code?: string;
  message?: string;
  explanation?: RouteSelectionExplanation;
  alternatives?: { providerId: AgentProviderId; modelId: string; displayName: string }[];
}

export async function getAgentAuthHeaders(extraHeaders?: Record<string, string>): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extraHeaders,
  };

  if (supabase) {
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (token) {
        headers.Authorization = `Bearer ${token}`;
        return headers;
      }
    } catch {
      // Fall through cleanly
    }
  }

  headers['X-Heimdal-Guest'] = 'true';
  return headers;
}

export async function authorizedAgentFetch(
  path: string,
  init: RequestInit = {},
  apiBaseUrl?: string
): Promise<Response> {
  const baseHeaders = await getAgentAuthHeaders();
  const mergedHeaders = new Headers(baseHeaders);
  if (init.headers) {
    const incoming = new Headers(init.headers);
    incoming.forEach((val, key) => mergedHeaders.set(key, val));
  }
  return fetch(resolveAgentApiUrl(path, apiBaseUrl), {
    ...init,
    headers: mergedHeaders,
  });
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const json = (await res.json().catch(() => null)) as
    | (T & { error?: string; message?: string })
    | null;
  if (!res.ok) {
    const msg =
      json?.error ||
      json?.message ||
      (res.status === 401 || res.status === 403
        ? 'Sign in with a verified HEIMDAL account to access server AI providers.'
        : `Request failed (HTTP ${res.status}).`);
    throw new Error(msg);
  }
  if (!json) {
    throw new Error('Server returned an empty JSON response.');
  }
  return json as T;
}

export async function fetchAiCatalog(apiBaseUrl?: string): Promise<CatalogResponse> {
  const res = await authorizedAgentFetch('/api/agent/catalog', { method: 'GET' }, apiBaseUrl);
  return parseJsonOrThrow<CatalogResponse>(res);
}

export async function refreshAiCatalog(
  provider?: AgentProviderId,
  apiBaseUrl?: string
): Promise<{
  ok: boolean;
  refreshed: { providerId: AgentProviderId; count: number; ok: boolean; error?: string }[];
  catalog: CatalogResponse;
}> {
  const res = await authorizedAgentFetch(
    '/api/agent/catalog/refresh',
    {
      method: 'POST',
      body: JSON.stringify(provider ? { provider } : {}),
    },
    apiBaseUrl
  );
  return parseJsonOrThrow(res);
}

export async function testAiProvider(
  provider: AgentProviderId,
  model?: string,
  apiBaseUrl?: string
): Promise<{ ok: boolean; latencyMs: number; message: string; errorCode?: string }> {
  const res = await authorizedAgentFetch(
    '/api/agent/providers/test',
    {
      method: 'POST',
      body: JSON.stringify({ provider, model }),
    },
    apiBaseUrl
  );
  return parseJsonOrThrow(res);
}

export async function toggleAiProvider(
  provider: AgentProviderId,
  enabled: boolean,
  apiBaseUrl?: string
): Promise<{ ok: boolean; catalog: CatalogResponse }> {
  const res = await authorizedAgentFetch(
    '/api/agent/providers/toggle',
    {
      method: 'POST',
      body: JSON.stringify({ provider, enabled }),
    },
    apiBaseUrl
  );
  return parseJsonOrThrow(res);
}

export async function configureOllamaEndpoint(
  baseUrl: string,
  apiBaseUrl?: string
): Promise<{
  ok: boolean;
  baseUrl: string;
  testResult?: { ok: boolean; latencyMs: number; message: string };
  catalog: CatalogResponse;
}> {
  const res = await authorizedAgentFetch(
    '/api/agent/ollama/config',
    {
      method: 'POST',
      body: JSON.stringify({ baseUrl }),
    },
    apiBaseUrl
  );
  return parseJsonOrThrow(res);
}

export async function previewAiRoute(
  params: {
    routingMode: RoutingMode;
    taskProfile: TaskProfile;
    provider: AgentProviderId;
    model: string;
    allowPaidFallback?: boolean;
    requiresVision?: boolean;
  },
  apiBaseUrl?: string
): Promise<RoutePreviewResponse> {
  const res = await authorizedAgentFetch(
    '/api/agent/route-preview',
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    apiBaseUrl
  );
  return parseJsonOrThrow(res);
}

export async function compareAiModels(
  params: {
    targets: { providerId: AgentProviderId; modelId: string }[];
    agentId: string;
    agentConfig: unknown;
    workspaceContext: unknown;
    messages: { id: string; role: 'user' | 'assistant' | 'tool'; text: string; attachments?: unknown[] }[];
  },
  apiBaseUrl?: string,
  abortSignal?: AbortSignal
): Promise<{ results: CompareModelResult[] }> {
  const res = await authorizedAgentFetch(
    '/api/agent/compare',
    {
      method: 'POST',
      body: JSON.stringify(params),
      signal: abortSignal,
    },
    apiBaseUrl
  );
  return parseJsonOrThrow(res);
}

export async function fetchAiUsageSummary(apiBaseUrl?: string): Promise<AIUsageSummaryResponse> {
  const res = await authorizedAgentFetch('/api/agent/usage', { method: 'GET' }, apiBaseUrl);
  return parseJsonOrThrow(res);
}

export async function requestLiveVoiceTicket(
  apiBaseUrl?: string
): Promise<{ ticket: string; expiresAt: string }> {
  const res = await authorizedAgentFetch(
    '/api/agent/live/ticket',
    { method: 'POST', body: '{}' },
    apiBaseUrl
  );
  return parseJsonOrThrow(res);
}
