/**
 * Dual-backed IndexedDB mirror for V1 and V2 workspace snapshots.
 * Survives mobile/desktop localStorage eviction and complements localStorage
 * for zero-data-loss local startup while online Supabase sync hydrates.
 */

const WORKSPACE_DB_NAME = 'heimdal-workspace-storage-v1';
const WORKSPACE_STORE_NAME = 'workspace_kv';

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openWorkspaceDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(WORKSPACE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(WORKSPACE_STORE_NAME)) {
          db.createObjectStore(WORKSPACE_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      req.onblocked = () => resolve(null);
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

export async function idbWorkspaceGet(key: string): Promise<string | null> {
  const db = await openWorkspaceDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(WORKSPACE_STORE_NAME, 'readonly');
      const store = tx.objectStore(WORKSPACE_STORE_NAME);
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

export async function idbWorkspaceSet(key: string, value: string): Promise<void> {
  const db = await openWorkspaceDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(WORKSPACE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(WORKSPACE_STORE_NAME);
      store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function idbWorkspaceRemove(key: string): Promise<void> {
  const db = await openWorkspaceDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(WORKSPACE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(WORKSPACE_STORE_NAME);
      store.delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}
