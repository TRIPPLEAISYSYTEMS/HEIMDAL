import type { SupportedStorage } from '@supabase/supabase-js';

const AUTH_DB_NAME = 'heimdal-auth-storage-v1';
const AUTH_STORE_NAME = 'auth_kv';
const STORAGE_PREFIX = 'heimdal-auth:';

const memoryFallback = new Map<string, string>();
let dbPromise: Promise<IDBDatabase | null> | null = null;
let persistenceRequested = false;

function openAuthDatabase(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = indexedDB.open(AUTH_DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(AUTH_STORE_NAME)) {
          db.createObjectStore(AUTH_STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      request.onblocked = () => resolve(null);
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

async function idbGet(key: string): Promise<string | null> {
  const db = await openAuthDatabase();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(AUTH_STORE_NAME, 'readonly');
      const store = tx.objectStore(AUTH_STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        resolve(typeof req.result === 'string' ? req.result : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet(key: string, value: string): Promise<void> {
  const db = await openAuthDatabase();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(AUTH_STORE_NAME, 'readwrite');
      const store = tx.objectStore(AUTH_STORE_NAME);
      store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbRemove(key: string): Promise<void> {
  const db = await openAuthDatabase();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(AUTH_STORE_NAME, 'readwrite');
      const store = tx.objectStore(AUTH_STORE_NAME);
      store.delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

function safeLocalGet(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeLocalSet(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore Safari private-mode / quota errors; IndexedDB + memory still persist
  }
}

function safeLocalRemove(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Dual-backed Supabase auth storage adapter:
 * - Reads fast from localStorage / memory first, falling back seamlessly to IndexedDB
 *   if mobile Safari / Chrome evicted localStorage.
 * - Mirrors every write & deletion to localStorage + IndexedDB + memory.
 */
export const persistentAuthStorage: SupportedStorage = {
  isServer: typeof window === 'undefined',
  async getItem(key: string): Promise<string | null> {
    const localVal = safeLocalGet(key);
    if (localVal !== null) {
      memoryFallback.set(key, localVal);
      // Lazily backfill IndexedDB for users migrating from localStorage-only sessions
      void idbSet(`${STORAGE_PREFIX}${key}`, localVal);
      return localVal;
    }

    const memVal = memoryFallback.get(key) ?? null;
    if (memVal !== null) {
      safeLocalSet(key, memVal);
      return memVal;
    }

    const idbVal = await idbGet(`${STORAGE_PREFIX}${key}`);
    if (idbVal !== null) {
      memoryFallback.set(key, idbVal);
      safeLocalSet(key, idbVal);
      return idbVal;
    }

    return null;
  },

  async setItem(key: string, value: string): Promise<void> {
    memoryFallback.set(key, value);
    safeLocalSet(key, value);
    await idbSet(`${STORAGE_PREFIX}${key}`, value);
  },

  async removeItem(key: string): Promise<void> {
    memoryFallback.delete(key);
    safeLocalRemove(key);
    await idbRemove(`${STORAGE_PREFIX}${key}`);
  },
};

/**
 * Ask the browser (when supported, e.g., Android Chrome / installed PWA) to treat
 * origin storage as persistent so sessions and offline caches are not evicted.
 */
export function requestBrowserPersistentStorage(): void {
  if (persistenceRequested || typeof navigator === 'undefined') return;
  persistenceRequested = true;
  try {
    const storageApi = navigator.storage as
      | (StorageManager & { persist?: () => Promise<boolean>; persisted?: () => Promise<boolean> })
      | undefined;
    if (!storageApi || typeof storageApi.persist !== 'function') return;
    void (async () => {
      try {
        const already =
          typeof storageApi.persisted === 'function' ? await storageApi.persisted() : false;
        if (!already) {
          await storageApi.persist?.();
        }
      } catch {
        // Ignore browsers blocking persist() prompts
      }
    })();
  } catch {
    // Ignore unsupported storage manager
  }
}

export interface StoredSupabaseSessionSnapshot {
  access_token?: string;
  refresh_token?: string;
  expires_at?: number;
  user?: unknown;
}

/**
 * Reads a persisted Supabase session from localStorage/IndexedDB directly.
 * Used as an offline/transient-network fallback when mobile devices wake up without connectivity.
 */
export async function readStoredSupabaseSession(
  storageKey: string
): Promise<StoredSupabaseSessionSnapshot | null> {
  if (!storageKey) return null;
  try {
    const raw = await persistentAuthStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const record = parsed as StoredSupabaseSessionSnapshot;
    if (
      typeof record.access_token === 'string' &&
      typeof record.refresh_token === 'string' &&
      record.user &&
      typeof record.user === 'object'
    ) {
      return record;
    }
    return null;
  } catch {
    return null;
  }
}
