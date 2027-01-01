import { resolveAgentApiUrl, type AgentProviderId } from '../agentProviders';
import { supabase } from '../supabase';
import type {
  AIUsageSummaryResponse,
  CompareModelResult,
  ExternalAIShortcut,
  ModelDescriptor,
  ProviderCatalogEntry,
  RouteSelectionExplanation,
  RoutingMode,
  TaskProfile,
} from './aiTypes';
import type {
  A2ATaskItem,
  CustomAgentTool,
  CustomSystemModule,
} from '../../types/agentOs';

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

let refreshSessionInFlight: Promise<string | null> | null = null;

async function refreshSupabaseAccessToken(): Promise<string | null> {
  if (!supabase) return null;
  if (!refreshSessionInFlight) {
    refreshSessionInFlight = supabase.auth
      .refreshSession()
      .then(({ data, error }) => {
        if (error || !data?.session?.access_token) return null;
        return data.session.access_token;
      })
      .catch(() => null)
      .finally(() => {
        refreshSessionInFlight = null;
      });
  }
  return refreshSessionInFlight;
}

export function describeNetworkError(err: unknown, targetUrl: string): Error {
  if (err instanceof DOMException && err.name === 'AbortError') {
    return err;
  }
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const isFetchFailure =
    (err instanceof TypeError && /failed to fetch|networkerror|load failed/i.test(raw)) ||
    /failed to fetch|networkerror when attempting to fetch/i.test(raw);
  if (!isFetchFailure) {
    return err instanceof Error ? err : new Error(raw || 'Network request failed.');
  }
  let host = 'backend server';
  try {
    host = new URL(targetUrl, window.location.href).host || host;
  } catch {
    // Keep fallback label
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return new Error(`You appear to be offline. Reconnect to reach ${host}.`);
  }
  return new Error(
    `Could not reach ${host}. The server may be restarting, or a browser extension/origin restriction blocked the request.`
  );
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
  const url = resolveAgentApiUrl(path, apiBaseUrl);
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: mergedHeaders,
    });
  } catch (err) {
    throw describeNetworkError(err, url);
  }

  if (res.status === 401 && mergedHeaders.has('Authorization') && supabase) {
    const freshToken = await refreshSupabaseAccessToken();
    if (freshToken && `Bearer ${freshToken}` !== mergedHeaders.get('Authorization')) {
      const retryHeaders = new Headers(mergedHeaders);
      retryHeaders.set('Authorization', `Bearer ${freshToken}`);
      retryHeaders.delete('X-Heimdal-Guest');
      try {
        return await fetch(url, {
          ...init,
          headers: retryHeaders,
        });
      } catch (err) {
        throw describeNetworkError(err, url);
      }
    }
  }

  return res;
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

export async function saveUserProviderKey(
  params: {
    provider: AgentProviderId;
    apiKey?: string;
    secondaryKey?: string;
    baseUrl?: string;
  },
  apiBaseUrl?: string
): Promise<{ ok: boolean; keyPreview: string; catalog: CatalogResponse }> {
  const res = await authorizedAgentFetch(
    '/api/agent/providers/key',
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    apiBaseUrl
  );
  return parseJsonOrThrow(res);
}

export async function deleteUserProviderKey(
  provider: AgentProviderId,
  apiBaseUrl?: string
): Promise<{ ok: boolean; catalog: CatalogResponse }> {
  const res = await authorizedAgentFetch(
    `/api/agent/providers/key/${encodeURIComponent(provider)}`,
    { method: 'DELETE' },
    apiBaseUrl
  );
  return parseJsonOrThrow(res);
}

export async function saveRoutingConfig(
  params: {
    omniRouteUrl?: string;
    omniRouteApiKey?: string;
    omniRouteModel?: string;
  },
  apiBaseUrl?: string
): Promise<{
  ok: boolean;
  omniRouteConfigured: boolean;
  totalKeys: number;
  healthyKeys: number;
  coolingKeys: number;
  omniRouteModel: string;
}> {
  const res = await authorizedAgentFetch(
    '/api/agent/routing/config',
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    apiBaseUrl
  );
  return parseJsonOrThrow(res);
}

export async function testByokProvider(
  params: {
    provider: AgentProviderId;
    model?: string;
    apiKey?: string;
    secondaryKey?: string;
    baseUrl?: string;
    omniRouteUrl?: string;
    omniRouteApiKey?: string;
    omniRouteModel?: string;
  },
  apiBaseUrl?: string
): Promise<{
  ok: boolean;
  latencyMs: number;
  message: string;
  errorCode?: string;
  healthyKeys?: number;
  totalKeys?: number;
  results?: { kind: string; label: string; ok: boolean; latencyMs: number; message: string }[];
}> {
  const url = resolveAgentApiUrl('/api/agent/byok/test', apiBaseUrl);
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
  } catch (err) {
    throw describeNetworkError(err, url);
  }
  return parseJsonOrThrow(res);
}

export async function discoverByokModels(
  params: {
    provider: AgentProviderId;
    apiKey?: string;
    secondaryKey?: string;
    baseUrl?: string;
  },
  apiBaseUrl?: string
): Promise<{
  ok: boolean;
  providerId: AgentProviderId;
  models: ModelDescriptor[];
  source: string;
  fetchedAt: string;
}> {
  const url = resolveAgentApiUrl('/api/agent/byok/models', apiBaseUrl);
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
  } catch (err) {
    throw describeNetworkError(err, url);
  }
  return parseJsonOrThrow(res);
}

export class StreamApiError extends Error {
  code?: string;
  suggestedModel?: string;
  constructor(message: string, options?: { code?: string; suggestedModel?: string }) {
    super(message);
    this.name = 'StreamApiError';
    this.code = options?.code;
    this.suggestedModel = options?.suggestedModel;
  }
}

export async function streamByokAgentTurn(params: {
  provider: AgentProviderId;
  model: string;
  apiKey?: string;
  secondaryKey?: string;
  baseUrl?: string;
  omniRouteUrl?: string;
  omniRouteApiKey?: string;
  omniRouteModel?: string;
  apiBaseUrl?: string;
  agentConfig: unknown;
  workspaceContext: unknown;
  messages: {
    id: string;
    role: 'user' | 'assistant' | 'tool';
    text: string;
    attachments?: { name: string; mimeType: string; textContent?: string; base64Data?: string }[];
  }[];
  abortSignal?: AbortSignal;
  onDelta?: (chunk: string) => void;
  onStatus?: (status: string) => void;
  onRoute?: (routing: RouteSelectionExplanation) => void;
}): Promise<{
  replyText: string;
  toolCalls?: { id: string; name: string; args: Record<string, unknown> }[];
  providerUsed: AgentProviderId;
  modelUsed: string;
  usage: { inputTokens: number; outputTokens: number; estimatedCostUsd: number; latencyMs: number };
}> {
  const url = resolveAgentApiUrl('/api/agent/byok/stream', params.apiBaseUrl);
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: params.provider,
        model: params.model,
        routingMode: 'auto_free',
        taskProfile: 'fast',
        apiKey: params.apiKey,
        secondaryKey: params.secondaryKey,
        baseUrl: params.baseUrl,
        omniRouteUrl: params.omniRouteUrl,
        omniRouteApiKey: params.omniRouteApiKey,
        omniRouteModel: params.omniRouteModel,
        agentId: 'executive',
        agentConfig: params.agentConfig,
        workspaceContext: params.workspaceContext,
        messages: params.messages,
      }),
      signal: params.abortSignal,
    });
  } catch (err) {
    throw describeNetworkError(err, url);
  }

  if (!res.ok) {
    const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(errJson?.error || `Chat request failed (${res.status}).`);
  }
  if (!res.body) {
    throw new Error('Streaming response body unavailable.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let currentEvent = 'message';
  let finalResult: {
    replyText: string;
    toolCalls?: { id: string; name: string; args: Record<string, unknown> }[];
    providerUsed: AgentProviderId;
    modelUsed: string;
    usage: { inputTokens: number; outputTokens: number; estimatedCostUsd: number; latencyMs: number };
  } | null = null;
  let streamError: StreamApiError | null = null;

  const processLine = (line: string) => {
    if (!line.trim()) {
      currentEvent = 'message';
      return;
    }
    if (line.startsWith(':')) {
      return;
    }
    if (line.startsWith('event:')) {
      currentEvent = line.slice(6).trim();
      return;
    }
    if (line.startsWith('data:')) {
      const payload = line.slice(5).trim();
      if (!payload) return;
      try {
        const parsed = JSON.parse(payload);
        if (currentEvent === 'delta' && typeof parsed.text === 'string') {
          params.onDelta?.(parsed.text);
        } else if (currentEvent === 'status' && typeof parsed.status === 'string') {
          params.onStatus?.(parsed.status);
        } else if (currentEvent === 'route' && parsed && typeof parsed === 'object') {
          params.onRoute?.(parsed as RouteSelectionExplanation);
        } else if (currentEvent === 'result') {
          finalResult = parsed;
        } else if (currentEvent === 'error') {
          streamError = new StreamApiError(parsed.error || 'AI stream failed.', {
            code: typeof parsed.code === 'string' ? parsed.code : undefined,
            suggestedModel:
              typeof parsed.suggestedModel === 'string' ? parsed.suggestedModel : undefined,
          });
        }
      } catch {
        // Ignore malformed SSE lines
      }
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        processLine(line);
      }
    }
    if (buffer.trim()) {
      for (const tail of buffer.split(/\r?\n/)) {
        processLine(tail);
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore
    }
  }

  if (streamError) throw streamError;
  if (!finalResult) throw new Error('Stream ended without a final response.');
  return finalResult;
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

export async function syncServerCustomModule(
  mod: CustomSystemModule,
  apiBaseUrl?: string
): Promise<{ ok: boolean; module: CustomSystemModule }> {
  const res = await authorizedAgentFetch(
    '/api/agent-os/modules',
    {
      method: 'POST',
      body: JSON.stringify({
        id: mod.id,
        name: mod.name,
        slug: mod.slug,
        description: mod.description,
        layout: mod.layout,
        fields: mod.fields,
        records: mod.records,
      }),
    },
    apiBaseUrl
  );
  return parseJsonOrThrow(res);
}

export async function syncServerCustomTool(
  tool: Omit<CustomAgentTool, 'id' | 'createdAt'>,
  apiBaseUrl?: string
): Promise<{ ok: boolean; tool: CustomAgentTool }> {
  const res = await authorizedAgentFetch(
    '/api/agent-os/tools',
    {
      method: 'POST',
      body: JSON.stringify(tool),
    },
    apiBaseUrl
  );
  return parseJsonOrThrow(res);
}

export async function callMcpJsonRpc(
  method: string,
  params: Record<string, unknown> = {},
  apiBaseUrl?: string
): Promise<{ jsonrpc: string; id: number; result?: unknown; error?: { code: number; message: string } }> {
  const res = await authorizedAgentFetch(
    '/api/mcp',
    {
      method: 'POST',
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: Date.now(),
        method,
        params,
      }),
    },
    apiBaseUrl
  );
  return parseJsonOrThrow(res);
}

export async function submitA2ATask(
  senderAgent: string,
  intent: string,
  input: Record<string, unknown>,
  apiBaseUrl?: string
): Promise<{ ok: boolean; task: A2ATaskItem }> {
  const res = await authorizedAgentFetch(
    '/api/a2a/tasks',
    {
      method: 'POST',
      body: JSON.stringify({ senderAgent, intent, input }),
    },
    apiBaseUrl
  );
  return parseJsonOrThrow(res);
}

export interface CommunicationPreferenceState {
  marketingEmails: boolean;
  productUpdates: boolean;
  unsubscribedAt: string | null;
  updatedAt: string;
}

export async function fetchCommunicationPrefsClient(
  apiBaseUrl?: string
): Promise<{ ok: boolean; preferences: CommunicationPreferenceState }> {
  const res = await authorizedAgentFetch('/api/privacy/communications', { method: 'GET' }, apiBaseUrl);
  return parseJsonOrThrow(res);
}

export async function updateCommunicationPrefsClient(
  patch: { marketingEmails?: boolean; productUpdates?: boolean },
  apiBaseUrl?: string
): Promise<{ ok: boolean; preferences: CommunicationPreferenceState }> {
  const res = await authorizedAgentFetch(
    '/api/privacy/communications',
    { method: 'PATCH', body: JSON.stringify(patch) },
    apiBaseUrl
  );
  return parseJsonOrThrow(res);
}

export async function unsubscribeEmailClient(
  email: string,
  apiBaseUrl?: string
): Promise<{ ok: boolean; email: string; message: string; unsubscribedAt: string }> {
  const res = await fetch(resolveAgentApiUrl('/api/privacy/unsubscribe', apiBaseUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  return parseJsonOrThrow(res);
}

export async function deleteAccountClient(apiBaseUrl?: string): Promise<{
  ok: boolean;
  deletedUserId: string;
  deletedAt: string;
  summary: {
    deletedModules: number;
    deletedTools: number;
    deletedA2ATasks: number;
    deletedInvoices: number;
    supabaseTablesCleared: boolean;
    supabaseStorageCleared: boolean;
    supabaseAuthUserDeleted: boolean;
  };
}> {
  const res = await authorizedAgentFetch('/api/account', { method: 'DELETE' }, apiBaseUrl);
  return parseJsonOrThrow(res);
}
