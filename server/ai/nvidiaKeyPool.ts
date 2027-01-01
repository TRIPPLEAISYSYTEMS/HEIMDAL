import {
  collectNvidiaKeys,
  getComboStatus,
  getOrderedHealthyNvidiaKeys,
  isKeyCoolingDown,
  markKeyCooldown,
  markKeyHealthy,
  resetComboRouterForTests,
} from './comboRouter.ts';
import { splitRoutingApiKeys } from '../../src/lib/ai/routingKeyBundle.ts';

/**
 * Thin compatibility facade delegating to comboRouter's single SHA-256 health map.
 * No duplicate cooldown state or round-robin cursors exist.
 */
export function splitApiKeys(rawValue?: string): string[] {
  return splitRoutingApiKeys(rawValue);
}

export function getNvidiaApiKeyPool(userId?: string, apiKeyOverride?: string): string[] {
  return collectNvidiaKeys(userId, apiKeyOverride);
}

export function hasAnyNvidiaApiKey(userId?: string): boolean {
  return collectNvidiaKeys(userId).length > 0;
}

export function isNvidiaKeyCoolingDown(rawKey: string, now = Date.now()): boolean {
  return isKeyCoolingDown(rawKey, now);
}

export function markNvidiaKeyCooldown(
  rawKey: string,
  code: 'rate_limited' | 'quota_exhausted' | 'auth_failed' | 'timeout',
  retryAfterMs?: number,
  now = Date.now()
): void {
  markKeyCooldown(rawKey, code, retryAfterMs, now);
}

export function markNvidiaKeyHealthy(rawKey: string): void {
  markKeyHealthy(rawKey);
}

export function getOrderedNvidiaKeys(
  userId?: string,
  apiKeyOverride?: string,
  now = Date.now()
): { keys: string[]; allCoolingDown: boolean; soonestRetryMs?: number } {
  return getOrderedHealthyNvidiaKeys(userId, apiKeyOverride, now);
}

export function getNvidiaPoolStatus(
  userId?: string,
  now = Date.now()
): { totalKeys: number; healthyKeys: number; coolingKeys: number } {
  const status = getComboStatus(userId, now);
  return {
    totalKeys: status.totalKeys,
    healthyKeys: status.healthyKeys,
    coolingKeys: status.coolingKeys,
  };
}

export function shouldRotateNvidiaKey(errorCode?: string): boolean {
  return (
    errorCode === 'rate_limited' ||
    errorCode === 'quota_exhausted' ||
    errorCode === 'auth_failed' ||
    errorCode === 'timeout'
  );
}

export function resetNvidiaKeyPoolForTests(): void {
  resetComboRouterForTests();
}
