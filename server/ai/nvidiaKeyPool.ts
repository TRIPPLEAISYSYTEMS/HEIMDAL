import crypto from 'node:crypto';
import { getUserProviderCredential } from './userProviderCredentials.ts';

const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 60_000;
const DEFAULT_QUOTA_COOLDOWN_MS = 5 * 60_000;
const DEFAULT_AUTH_COOLDOWN_MS = 10 * 60_000;

interface KeyHealthEntry {
  cooldownUntil: number;
  lastErrorCode?: 'rate_limited' | 'quota_exhausted' | 'auth_failed';
}

// Track cooldowns by SHA-256 hash so plaintext API keys are never stored in cooldown state.
const keyHealthMap = new Map<string, KeyHealthEntry>();
let roundRobinCursor = 0;

function hashKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

export function splitApiKeys(rawValue?: string): string[] {
  if (!rawValue) return [];
  return rawValue
    .split(/[\s,;]+/)
    .map((k) => k.trim())
    .filter((k) => k.length > 0);
}

/**
 * Returns deduplicated NVIDIA API keys from overrides, user BYOK credentials,
 * or server env vars (NVIDIA_API_KEY, NVIDIA_API_KEY_2, NVIDIA_API_KEY_3, NVIDIA_API_KEYS).
 * Comma-separated keys are supported in any of those fields.
 */
export function getNvidiaApiKeyPool(userId?: string, apiKeyOverride?: string): string[] {
  const candidates: string[] = [];

  if (apiKeyOverride?.trim()) {
    candidates.push(...splitApiKeys(apiKeyOverride));
  } else {
    const userCred = getUserProviderCredential(userId, 'nvidia');
    if (userCred?.apiKey?.trim()) {
      candidates.push(...splitApiKeys(userCred.apiKey));
    } else {
      candidates.push(
        ...splitApiKeys(process.env.NVIDIA_API_KEY),
        ...splitApiKeys(process.env.NVIDIA_API_KEY_2),
        ...splitApiKeys(process.env.NVIDIA_API_KEY_3),
        ...splitApiKeys(process.env.NVIDIA_API_KEYS)
      );
    }
  }

  return Array.from(new Set(candidates));
}

export function hasAnyNvidiaApiKey(userId?: string): boolean {
  return getNvidiaApiKeyPool(userId).length > 0;
}

export function isNvidiaKeyCoolingDown(rawKey: string, now = Date.now()): boolean {
  const entry = keyHealthMap.get(hashKey(rawKey));
  if (!entry) return false;
  if (entry.cooldownUntil <= now) {
    keyHealthMap.delete(hashKey(rawKey));
    return false;
  }
  return true;
}

export function markNvidiaKeyCooldown(
  rawKey: string,
  code: 'rate_limited' | 'quota_exhausted' | 'auth_failed',
  retryAfterMs?: number,
  now = Date.now()
): void {
  const defaultMs =
    code === 'rate_limited'
      ? DEFAULT_RATE_LIMIT_COOLDOWN_MS
      : code === 'quota_exhausted'
      ? DEFAULT_QUOTA_COOLDOWN_MS
      : DEFAULT_AUTH_COOLDOWN_MS;
  const durationMs =
    typeof retryAfterMs === 'number' && Number.isFinite(retryAfterMs) && retryAfterMs > 0
      ? Math.max(1_000, Math.min(retryAfterMs, 15 * 60_000))
      : defaultMs;
  keyHealthMap.set(hashKey(rawKey), {
    cooldownUntil: now + durationMs,
    lastErrorCode: code,
  });
}

export function markNvidiaKeyHealthy(rawKey: string): void {
  keyHealthMap.delete(hashKey(rawKey));
}

/**
 * Returns healthy keys ordered round-robin so traffic spreads evenly across backup keys.
 * If every key is currently cooling down, returns the key whose cooldown expires soonest last-resort metadata.
 */
export function getOrderedNvidiaKeys(
  userId?: string,
  apiKeyOverride?: string,
  now = Date.now()
): { keys: string[]; allCoolingDown: boolean; soonestRetryMs?: number } {
  const pool = getNvidiaApiKeyPool(userId, apiKeyOverride);
  if (pool.length === 0) {
    return { keys: [], allCoolingDown: false };
  }

  const healthy = pool.filter((k) => !isNvidiaKeyCoolingDown(k, now));
  if (healthy.length > 0) {
    const start = roundRobinCursor % healthy.length;
    roundRobinCursor = (roundRobinCursor + 1) % 1_000_000;
    const rotated = [...healthy.slice(start), ...healthy.slice(0, start)];
    return { keys: rotated, allCoolingDown: false };
  }

  let soonestKey = pool[0];
  let soonestUntil = Infinity;
  for (const k of pool) {
    const entry = keyHealthMap.get(hashKey(k));
    const until = entry?.cooldownUntil ?? now;
    if (until < soonestUntil) {
      soonestUntil = until;
      soonestKey = k;
    }
  }
  return {
    keys: [soonestKey],
    allCoolingDown: true,
    soonestRetryMs: Math.max(0, soonestUntil - now),
  };
}

export function getNvidiaPoolStatus(
  userId?: string,
  now = Date.now()
): { totalKeys: number; healthyKeys: number; coolingKeys: number } {
  const pool = getNvidiaApiKeyPool(userId);
  const healthyKeys = pool.filter((k) => !isNvidiaKeyCoolingDown(k, now)).length;
  return {
    totalKeys: pool.length,
    healthyKeys,
    coolingKeys: pool.length - healthyKeys,
  };
}

export function shouldRotateNvidiaKey(errorCode?: string): boolean {
  return (
    errorCode === 'rate_limited' ||
    errorCode === 'quota_exhausted' ||
    errorCode === 'auth_failed'
  );
}

export function resetNvidiaKeyPoolForTests(): void {
  keyHealthMap.clear();
  roundRobinCursor = 0;
}
