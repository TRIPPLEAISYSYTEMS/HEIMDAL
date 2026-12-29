import type { ProviderError, RoutingMode } from '../../src/lib/ai/aiTypes.ts';

export function shouldAttemptRetrySameModel(
  error: ProviderError,
  attemptIndex: number
): boolean {
  if (attemptIndex >= 1) return false;
  if (error.code === 'aborted') return false;
  if (error.code === 'auth_failed') return false;
  if (error.code === 'timeout') return false;
  if (error.code === 'invalid_request' || error.code === 'unsupported_capability') {
    return false;
  }
  return error.code === 'network';
}

export function shouldFallbackToAnotherCandidate(
  mode: RoutingMode,
  error: ProviderError,
  hasEmittedStreamDelta: boolean
): boolean {
  if (mode === 'manual') return false;
  if (hasEmittedStreamDelta) return false;
  if (
    error.code === 'aborted' ||
    error.code === 'invalid_request' ||
    error.code === 'unsupported_capability'
  ) {
    return false;
  }
  return (
    error.code === 'rate_limited' ||
    error.code === 'quota_exhausted' ||
    error.code === 'model_unavailable' ||
    error.code === 'timeout' ||
    error.code === 'network' ||
    error.code === 'auth_failed'
  );
}
