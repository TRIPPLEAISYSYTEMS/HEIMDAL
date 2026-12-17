export type AgentProviderId =
  | 'gemini'
  | 'openrouter'
  | 'groq'
  | 'cloudflare'
  | 'cerebras'
  | 'huggingface'
  | 'ollama'
  | 'nvidia'
  | 'qwen'
  | 'anthropic'
  | 'deepseek'
  | 'mistral'
  | 'together'
  | 'xai'
  | 'fireworks'
  | 'custom';

export type FreeTierStatus =
  | 'verified_free'
  | 'free_limited'
  | 'paid'
  | 'unknown';

export type RoutingMode = 'manual' | 'auto_free' | 'auto_best';

export type TaskProfile =
  | 'general'
  | 'reasoning'
  | 'coding'
  | 'vision'
  | 'long_context'
  | 'fast';

export type ConnectionType = 'api' | 'local_endpoint' | 'custom_endpoint';

export type CredentialStatus =
  | 'not_configured'
  | 'configured'
  | 'test_passed'
  | 'rate_limited'
  | 'invalid_credentials'
  | 'unavailable'
  | 'disabled';

export type ProviderErrorCode =
  | 'rate_limited'
  | 'quota_exhausted'
  | 'auth_failed'
  | 'model_unavailable'
  | 'timeout'
  | 'network'
  | 'invalid_request'
  | 'unsupported_capability'
  | 'aborted'
  | 'unknown';

export interface ProviderError {
  providerId: string;
  modelId?: string;
  code: ProviderErrorCode;
  statusCode?: number;
  retryable: boolean;
  retryAfterMs?: number;
  message: string;
}

export interface ModelDescriptor {
  providerId: AgentProviderId;
  modelId: string;
  displayName: string;
  freeTierStatus: FreeTierStatus;
  supportsStreaming: boolean;
  supportsTools: boolean;
  supportsVision: boolean;
  supportsReasoning?: boolean;
  supportsCoding?: boolean;
  contextWindow?: number;
  inputPricePerMillion?: number;
  outputPricePerMillion?: number;
  lastVerifiedAt?: string;
  sourceUrl?: string;
  discoverySource: 'registry' | 'live_api' | 'local_ollama';
  isAvailable: boolean;
  tierHint?: string;
}

export interface ProviderQuotaSnapshot {
  providerId: AgentProviderId;
  status: 'available' | 'cooldown' | 'exhausted' | 'unknown';
  remainingRequests?: number;
  remainingTokens?: number;
  limitRequests?: number;
  limitTokens?: number;
  resetAt?: string;
  cooldownUntil?: string;
  source: 'provider_reported' | 'locally_estimated' | 'unknown';
  updatedAt: string;
}

export interface ProviderCatalogEntry {
  id: AgentProviderId;
  name: string;
  envVar: string;
  secondaryEnvVar?: string;
  connectionType: ConnectionType;
  protocol: 'gemini' | 'openai-compatible' | 'anthropic' | 'cloudflare' | 'ollama';
  description: string;
  docsUrl: string;
  freeTierPolicyUrl: string;
  dataUseNotice: string;
  freeTierSummary: FreeTierStatus;
  configured: boolean;
  enabled: boolean;
  credentialStatus: CredentialStatus;
  isLocal: boolean;
  supportsModelDiscovery: boolean;
  supportsStreaming: boolean;
  supportsTools: boolean;
  supportsVoiceLive: boolean;
  supportsFiles: 'multimodal' | 'vision' | 'text';
  endpointDisplay?: string;
  hasUserKey?: boolean;
  keyPreview?: string;
  lastTestedAt?: string;
  lastLatencyMs?: number;
  lastError?: string;
  quota: ProviderQuotaSnapshot;
  models: ModelDescriptor[];
}

export interface RouteSelectionExplanation {
  mode: RoutingMode;
  taskProfile: TaskProfile;
  selectedProviderId: AgentProviderId;
  selectedModelId: string;
  reason: string;
  fallbackUsed: boolean;
  fallbackFrom?: {
    providerId: AgentProviderId;
    modelId: string;
    errorCode?: ProviderErrorCode;
    reason?: string;
  };
  candidateCount: number;
  excludedReasons: string[];
}

export interface CompareModelResult {
  providerId: AgentProviderId;
  modelId: string;
  displayName: string;
  ok: boolean;
  replyText?: string;
  error?: string;
  errorCode?: ProviderErrorCode;
  freeTierStatus: FreeTierStatus;
  isLocal: boolean;
  usage?: {
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
    latencyMs: number;
  };
}

export interface ExternalAIShortcut {
  id: 'chatgpt' | 'gemini-web' | 'claude-web';
  name: string;
  url: string;
  description: string;
  categoryLabel: 'External account access';
}

export interface ProviderUsageBreakdown {
  providerId: AgentProviderId;
  providerName: string;
  requestsToday: number;
  requestsMonth: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  avgLatencyMs: number;
  errorCount: number;
  lastTestedAt?: string;
  credentialStatus: CredentialStatus;
  quota: ProviderQuotaSnapshot;
}

export interface AIErrorLogSummary {
  id: string;
  providerId: AgentProviderId;
  modelId: string;
  code: ProviderErrorCode;
  message: string;
  createdAt: string;
}

export interface AIUsageSummaryResponse {
  todayRequests: number;
  monthRequests: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  estimatedCostUsd: number;
  byProvider: ProviderUsageBreakdown[];
  recentErrors: AIErrorLogSummary[];
  generatedAt: string;
}
