import type {
  AgentProviderId,
  ProviderError,
  ProviderErrorCode,
} from '../../src/lib/ai/aiTypes.ts';

export class ProviderCallError extends Error {
  readonly details: ProviderError;

  constructor(details: ProviderError) {
    super(details.message);
    this.name = 'ProviderCallError';
    this.details = details;
  }
}

export function sanitizeUpstreamText(rawText: string, maxLen = 240): string {
  if (!rawText) return '';
  return rawText
    .replace(/(Bearer|sk-[a-zA-Z0-9_-]{8,}|AIza[a-zA-Z0-9_-]{12,}|gsk_[a-zA-Z0-9_-]{8,}|hf_[a-zA-Z0-9_-]{8,}|nvapi-[a-zA-Z0-9_-]{8,})/gi, '[REDACTED]')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function parseRetryAfterMs(headerVal: string | null | undefined): number | undefined {
  if (!headerVal) return undefined;
  const trimmed = headerVal.trim();
  if (!trimmed) return undefined;
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 15 * 60 * 1000);
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    return Math.max(1000, Math.min(dateMs - Date.now(), 15 * 60 * 1000));
  }
  return undefined;
}

export function normalizeProviderError(
  providerId: AgentProviderId | string,
  errOrStatus: unknown,
  rawText = '',
  retryAfterHeader?: string | null,
  modelId?: string
): ProviderCallError {
  if (errOrStatus instanceof ProviderCallError) {
    return errOrStatus;
  }

  const retryAfterMs = parseRetryAfterMs(retryAfterHeader);
  const status =
    typeof errOrStatus === 'number'
      ? errOrStatus
      : errOrStatus && typeof errOrStatus === 'object' && 'status' in errOrStatus
      ? Number((errOrStatus as { status?: unknown }).status)
      : undefined;

  const errName =
    errOrStatus && typeof errOrStatus === 'object' && 'name' in errOrStatus
      ? String((errOrStatus as { name?: unknown }).name)
      : '';
  const rawMessage =
    errOrStatus instanceof Error
      ? errOrStatus.message
      : typeof errOrStatus === 'string'
      ? errOrStatus
      : rawText;
  const combined = sanitizeUpstreamText(`${rawMessage} ${rawText}`.trim());
  const lower = combined.toLowerCase();

  if (
    errName === 'AbortError' ||
    lower.includes('aborted') ||
    lower.includes('cancelled by user')
  ) {
    return new ProviderCallError({
      providerId,
      modelId,
      code: 'aborted',
      statusCode: status,
      retryable: false,
      message: 'Generation cancelled.',
    });
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes('invalid api key') ||
    lower.includes('api_key_invalid') ||
    lower.includes('incorrect api key') ||
    lower.includes('unauthorized') ||
    lower.includes('authentication')
  ) {
    return new ProviderCallError({
      providerId,
      modelId,
      code: 'auth_failed',
      statusCode: status ?? 401,
      retryable: false,
      message: `${providerId} authentication failed. Verify the server credential configuration.`,
    });
  }

  if (
    status === 402 ||
    lower.includes('insufficient_quota') ||
    lower.includes('insufficient balance') ||
    lower.includes('credit balance') ||
    lower.includes('free quota exhausted') ||
    lower.includes('daily limit') ||
    lower.includes('neurons limit')
  ) {
    return new ProviderCallError({
      providerId,
      modelId,
      code: 'quota_exhausted',
      statusCode: status ?? 429,
      retryable: true,
      retryAfterMs: retryAfterMs ?? 5 * 60 * 1000,
      message: `${providerId} free quota exhausted${combined ? `: ${combined}` : '.'}`,
    });
  }

  if (
    status === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests')
  ) {
    return new ProviderCallError({
      providerId,
      modelId,
      code: 'rate_limited',
      statusCode: 429,
      retryable: true,
      retryAfterMs: retryAfterMs ?? 60_000,
      message: `${providerId} rate-limited${retryAfterMs ? ` (retry after ${Math.ceil(retryAfterMs / 1000)}s)` : ''}.`,
    });
  }

  if (
    status === 404 ||
    lower.includes('model_not_found') ||
    lower.includes('model not found') ||
    lower.includes('no such model') ||
    lower.includes('is not found for api version')
  ) {
    return new ProviderCallError({
      providerId,
      modelId,
      code: 'model_unavailable',
      statusCode: status ?? 404,
      retryable: true,
      message: `Model "${modelId || 'requested'}" is unavailable on ${providerId}. Refreshing catalogue is recommended.`,
    });
  }

  if (
    errName === 'TimeoutError' ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('etimedout')
  ) {
    const modelLabel = modelId ? ` (${modelId})` : '';
    const detail =
      combined && combined.length > 0 && !/^request timed out$/i.test(combined)
        ? ` ${combined}.`
        : '';
    return new ProviderCallError({
      providerId,
      modelId,
      code: 'timeout',
      statusCode: status ?? 504,
      retryable: true,
      message: `${providerId}${modelLabel} timed out before completing.${detail}`,
    });
  }

  if (
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    lower.includes('econnrefused') ||
    lower.includes('econnreset') ||
    lower.includes('enotfound') ||
    lower.includes('fetch failed') ||
    lower.includes('unavailable')
  ) {
    return new ProviderCallError({
      providerId,
      modelId,
      code: 'network',
      statusCode: status ?? 503,
      retryable: true,
      message: `${providerId} upstream is temporarily unreachable${combined ? `: ${combined}` : '.'}`,
    });
  }

  if (status === 400 || status === 413 || status === 422) {
    const code: ProviderErrorCode =
      lower.includes('vision') || lower.includes('image') || lower.includes('multimodal')
        ? 'unsupported_capability'
        : 'invalid_request';
    return new ProviderCallError({
      providerId,
      modelId,
      code,
      statusCode: status,
      retryable: false,
      message: `${providerId} rejected the request (${status})${combined ? `: ${combined}` : '.'}`,
    });
  }

  return new ProviderCallError({
    providerId,
    modelId,
    code: 'unknown',
    statusCode: status,
    retryable: false,
    message: combined || `${providerId} encountered an unexpected error.`,
  });
}
