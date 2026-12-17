import type { AgentProviderId } from '../../src/lib/ai/aiTypes.ts';

export interface StoredUserProviderCredential {
  apiKey?: string;
  secondaryKey?: string;
  baseUrl?: string;
  updatedAt: string;
}

const userCredentialsStore = new Map<string, Map<AgentProviderId, StoredUserProviderCredential>>();

export function maskSecretPreview(rawSecret?: string): string {
  const s = rawSecret?.trim() ?? '';
  if (!s) return '';
  if (s.length <= 4) return '••••';
  if (s.length < 12) return `••••${s.slice(-4)}`;
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}

export function setUserProviderCredential(
  userId: string,
  providerId: AgentProviderId,
  cred: { apiKey?: string; secondaryKey?: string; baseUrl?: string }
): StoredUserProviderCredential | null {
  const apiKey = cred.apiKey?.trim() || undefined;
  const secondaryKey = cred.secondaryKey?.trim() || undefined;
  const baseUrl = cred.baseUrl?.trim() || undefined;

  if (!apiKey && !secondaryKey && !baseUrl) {
    clearUserProviderCredential(userId, providerId);
    return null;
  }

  let map = userCredentialsStore.get(userId);
  if (!map) {
    map = new Map();
    userCredentialsStore.set(userId, map);
  }
  const entry: StoredUserProviderCredential = {
    apiKey,
    secondaryKey,
    baseUrl,
    updatedAt: new Date().toISOString(),
  };
  map.set(providerId, entry);
  return entry;
}

export function getUserProviderCredential(
  userId: string | undefined,
  providerId: AgentProviderId
): StoredUserProviderCredential | undefined {
  if (!userId) return undefined;
  return userCredentialsStore.get(userId)?.get(providerId);
}

export function clearUserProviderCredential(userId: string, providerId: AgentProviderId): void {
  userCredentialsStore.get(userId)?.delete(providerId);
}

export function resetUserProviderCredentialsForTests(): void {
  userCredentialsStore.clear();
}
