import { afterEach, describe, expect, it, vi } from 'vitest';
import { persistentAuthStorage, readStoredSupabaseSession } from '../lib/authStorage';

function setupEnv(options: { withNative?: boolean } = {}) {
  const localMap = new Map<string, string>();
  const nativeMap = new Map<string, string>();

  const localStorage: Storage = {
    get length() {
      return localMap.size;
    },
    clear() {
      localMap.clear();
    },
    getItem(key: string) {
      return localMap.has(key) ? localMap.get(key)! : null;
    },
    key(index: number) {
      return Array.from(localMap.keys())[index] ?? null;
    },
    removeItem(key: string) {
      localMap.delete(key);
    },
    setItem(key: string, value: string) {
      localMap.set(key, String(value));
    },
  };

  const heimdalNative = options.withNative
    ? {
        getAuthItem: vi.fn((k: string) => (nativeMap.has(k) ? nativeMap.get(k)! : null)),
        setAuthItem: vi.fn((k: string, v: string) => {
          nativeMap.set(k, v);
          return true;
        }),
        removeAuthItem: vi.fn((k: string) => {
          nativeMap.delete(k);
          return true;
        }),
      }
    : undefined;

  vi.stubGlobal('window', {
    localStorage,
    ...(heimdalNative ? { HeimdalNative: heimdalNative } : {}),
  });

  return { localMap, nativeMap, heimdalNative };
}

describe('persistentAuthStorage (Android Keystore AuthVault + localStorage)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('mirrors writes and deletes across localStorage and native Android vault', async () => {
    const key = 'sb-test-auth-token';
    const sessionJson = JSON.stringify({
      access_token: 'acc-1',
      refresh_token: 'ref-1',
      expires_at: 2_000_000_000,
      user: { id: 'u-1', email: 'test@example.com' },
    });
    const { localMap, nativeMap, heimdalNative } = setupEnv({ withNative: true });

    await persistentAuthStorage.setItem(key, sessionJson);
    expect(localMap.get(key)).toBe(sessionJson);
    expect(nativeMap.get(key)).toBe(sessionJson);

    await persistentAuthStorage.removeItem(key);
    expect(localMap.has(key)).toBe(false);
    expect(nativeMap.has(key)).toBe(false);
    expect(heimdalNative?.removeAuthItem).toHaveBeenCalledWith(key);
  });

  it('recovers session from native Android vault when WebView localStorage is wiped', async () => {
    const key = 'sb-recover-auth-token';
    const sessionJson = JSON.stringify({
      access_token: 'acc-2',
      refresh_token: 'ref-2',
      expires_at: 2_000_000_100,
      user: { id: 'u-2', email: 'recover@example.com' },
    });
    const { localMap, nativeMap } = setupEnv({ withNative: true });
    nativeMap.set(key, sessionJson);

    const recovered = await readStoredSupabaseSession(key);
    expect(recovered?.refresh_token).toBe('ref-2');
    expect(localMap.get(key)).toBe(sessionJson);
  });

  it('prefers newer rotated session stored in native Android vault over stale localStorage', async () => {
    const key = 'sb-newer-auth-token';
    const stale = JSON.stringify({
      access_token: 'acc-old',
      refresh_token: 'ref-old',
      expires_at: 1_900_000_000,
      user: { id: 'u-3' },
    });
    const newer = JSON.stringify({
      access_token: 'acc-new',
      refresh_token: 'ref-new',
      expires_at: 1_900_003_600,
      user: { id: 'u-3' },
    });
    const { localMap, nativeMap } = setupEnv({ withNative: true });
    localMap.set(key, stale);
    nativeMap.set(key, newer);

    const result = await persistentAuthStorage.getItem(key);
    expect(result).toBe(newer);
    expect(localMap.get(key)).toBe(newer);
  });

  it('backfills native Android vault when upgrading from localStorage-only APK', async () => {
    const key = 'sb-migrate-auth-token';
    const sessionJson = JSON.stringify({
      access_token: 'acc-mig',
      refresh_token: 'ref-mig',
      expires_at: 2_000_000_200,
      user: { id: 'u-4' },
    });
    const { localMap, nativeMap } = setupEnv({ withNative: true });
    localMap.set(key, sessionJson);

    const result = await persistentAuthStorage.getItem(key);
    expect(result).toBe(sessionJson);
    expect(nativeMap.get(key)).toBe(sessionJson);
  });
});
