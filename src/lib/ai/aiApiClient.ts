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
import type {
  A2ATaskItem,
  AgentLoginPayload,
  AgentPublicProfile,
  AgentRegistrationPayload,
  CustomAgentTool,
  CustomSystemModule,
  MpesaBillingConfig,
  MpesaBillingInvoice,
  MpesaPayoutChannel,
} from '../../types/agentOs';

let inMemoryAgentToken: string | null = null;

export function setInMemoryAgentToken(token: string | null): void {
  inMemoryAgentToken = token && token.trim() ? token.trim() : null;
}

export function getInMemoryAgentToken(): string | null {
  return inMemoryAgentToken;
}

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

  if (inMemoryAgentToken) {
    headers.Authorization = `Bearer ${inMemoryAgentToken}`;
    return headers;
  }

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

export async function testByokProvider(
  params: {
    provider: AgentProviderId;
    model?: string;
    apiKey?: string;
    secondaryKey?: string;
    baseUrl?: string;
  },
  apiBaseUrl?: string
): Promise<{ ok: boolean; latencyMs: number; message: string; errorCode?: string }> {
  const res = await fetch(resolveAgentApiUrl('/api/agent/byok/test', apiBaseUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return parseJsonOrThrow(res);
}

export async function streamByokAgentTurn(params: {
  provider: AgentProviderId;
  model: string;
  apiKey?: string;
  secondaryKey?: string;
  baseUrl?: string;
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
}): Promise<{
  replyText: string;
  providerUsed: AgentProviderId;
  modelUsed: string;
  usage: { inputTokens: number; outputTokens: number; estimatedCostUsd: number; latencyMs: number };
}> {
  const res = await fetch(resolveAgentApiUrl('/api/agent/byok/stream'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider: params.provider,
      model: params.model,
      routingMode: 'manual',
      taskProfile: 'general',
      apiKey: params.apiKey,
      secondaryKey: params.secondaryKey,
      baseUrl: params.baseUrl,
      agentId: 'executive',
      agentConfig: params.agentConfig,
      workspaceContext: params.workspaceContext,
      messages: params.messages,
    }),
    signal: params.abortSignal,
  });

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
    providerUsed: AgentProviderId;
    modelUsed: string;
    usage: { inputTokens: number; outputTokens: number; estimatedCostUsd: number; latencyMs: number };
  } | null = null;
  let streamError: string | null = null;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (!line.trim()) {
          currentEvent = 'message';
          continue;
        }
        if (line.startsWith('event:')) {
          currentEvent = line.slice(6).trim();
          continue;
        }
        if (line.startsWith('data:')) {
          const payload = line.slice(5).trim();
          if (!payload) continue;
          try {
            const parsed = JSON.parse(payload);
            if (currentEvent === 'delta' && typeof parsed.text === 'string') {
              params.onDelta?.(parsed.text);
            } else if (currentEvent === 'result') {
              finalResult = parsed;
            } else if (currentEvent === 'error') {
              streamError = parsed.error || 'AI stream failed.';
            }
          } catch {
            // Ignore malformed SSE lines
          }
        }
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore
    }
  }

  if (streamError) throw new Error(streamError);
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

export async function registerAiAgent(
  payload: AgentRegistrationPayload,
  apiBaseUrl?: string
): Promise<{ ok: boolean; token: string; apiKey: string; agent: AgentPublicProfile }> {
  const res = await fetch(resolveAgentApiUrl('/api/agent-auth/register', apiBaseUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function loginAiAgent(
  payload: AgentLoginPayload,
  apiBaseUrl?: string
): Promise<{ ok: boolean; token: string; agent: AgentPublicProfile }> {
  const res = await fetch(resolveAgentApiUrl('/api/agent-auth/login', apiBaseUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function fetchAgentIdentityMe(
  apiBaseUrl?: string
): Promise<{ ok: boolean; principalType: 'human' | 'ai_agent'; agent?: AgentPublicProfile }> {
  const res = await authorizedAgentFetch('/api/agent-auth/me', { method: 'GET' }, apiBaseUrl);
  return parseJsonOrThrow(res);
}

export async function updateAgentIdentityMe(
  patch: Partial<AgentPublicProfile>,
  apiBaseUrl?: string
): Promise<{ ok: boolean; agent: AgentPublicProfile }> {
  const res = await authorizedAgentFetch(
    '/api/agent-auth/me',
    { method: 'PATCH', body: JSON.stringify(patch) },
    apiBaseUrl
  );
  return parseJsonOrThrow(res);
}

export async function rotateAgentApiKeyClient(
  apiBaseUrl?: string
): Promise<{ ok: boolean; apiKey: string; keyPreview: string }> {
  const res = await authorizedAgentFetch(
    '/api/agent-auth/keys/rotate',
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

export async function fetchMpesaBillingConfig(
  apiBaseUrl?: string
): Promise<{ ok: boolean; config: MpesaBillingConfig }> {
  const res = await authorizedAgentFetch('/api/billing/mpesa/config', { method: 'GET' }, apiBaseUrl);
  return parseJsonOrThrow(res);
}

export async function updateMpesaBillingConfigClient(
  patch: {
    receivingPhone?: string;
    payoutChannel?: MpesaPayoutChannel;
    accountName?: string;
    businessShortCode?: string;
    accountReferencePrefix?: string;
    usdToKesRate?: number;
  },
  apiBaseUrl?: string
): Promise<{ ok: boolean; config: MpesaBillingConfig }> {
  const res = await authorizedAgentFetch(
    '/api/billing/mpesa/config',
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    },
    apiBaseUrl
  );
  return parseJsonOrThrow(res);
}

export async function fetchMpesaInvoices(
  apiBaseUrl?: string
): Promise<{ ok: boolean; config: MpesaBillingConfig; invoices: MpesaBillingInvoice[] }> {
  const res = await authorizedAgentFetch(
    '/api/billing/mpesa/invoices',
    { method: 'GET' },
    apiBaseUrl
  );
  return parseJsonOrThrow(res);
}

export async function triggerMpesaStkPush(
  payload: {
    payerPhone: string;
    amountKes?: number;
    accountReference?: string;
    callbackUrl?: string;
  },
  apiBaseUrl?: string
): Promise<{
  ok: boolean;
  invoice: MpesaBillingInvoice;
  instructions: string;
  config: MpesaBillingConfig;
}> {
  const res = await authorizedAgentFetch(
    '/api/billing/mpesa/stk-push',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    apiBaseUrl
  );
  return parseJsonOrThrow(res);
}

export async function confirmMpesaReceiptClient(
  payload: {
    invoiceId?: string;
    mpesaReceiptNumber: string;
    payerPhone?: string;
    amountKes?: number;
  },
  apiBaseUrl?: string
): Promise<{ ok: boolean; invoice: MpesaBillingInvoice; config: MpesaBillingConfig }> {
  const res = await authorizedAgentFetch(
    '/api/billing/mpesa/confirm-receipt',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    apiBaseUrl
  );
  return parseJsonOrThrow(res);
}

export async function cancelAgentSubscriptionClient(
  apiBaseUrl?: string
): Promise<{ ok: boolean; agent: AgentPublicProfile }> {
  const res = await authorizedAgentFetch(
    '/api/agent-auth/subscription/cancel',
    { method: 'POST', body: '{}' },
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
    deletedAgent: boolean;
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
