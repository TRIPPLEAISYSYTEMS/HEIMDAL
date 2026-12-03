import { AttachmentItem } from '../types/neuralTrack';
import { createId } from './id';

const DB_NAME = 'heimdal_attachments_v1';
const DB_VERSION = 1;
const STORE_NAME = 'files';

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024; // 25 MB per local file
export const ATTACHMENT_FILE_ACCEPT =
  '.pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.md,.json,.rtf,image/*,video/*,audio/*';

const BLOCKED_EXTENSIONS = new Set([
  'html',
  'htm',
  'xhtml',
  'js',
  'mjs',
  'cjs',
  'vbs',
  'vbe',
  'exe',
  'dll',
  'bat',
  'cmd',
  'sh',
  'msi',
  'scr',
  'ps1',
]);

const MEDIA_EXTENSIONS = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'avif',
  'bmp',
  'ico',
  'mp4',
  'webm',
  'mov',
  'm4v',
  'ogg',
  'mp3',
  'wav',
  'm4a',
  'flac',
  'aac',
]);

export interface StoredAttachmentRecord {
  storageKey: string;
  blob: Blob;
  name: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: number;
}

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  if (idx <= 0 || idx === name.length - 1) return '';
  return name.slice(idx + 1).toLowerCase();
}

export function formatFileBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function classifyAttachmentType(mimeType: string, fileName: string): 'media' | 'file' {
  const normalizedMime = mimeType.toLowerCase();
  if (
    normalizedMime.startsWith('image/') ||
    normalizedMime.startsWith('video/') ||
    normalizedMime.startsWith('audio/')
  ) {
    return 'media';
  }
  const ext = getFileExtension(fileName);
  if (MEDIA_EXTENSIONS.has(ext)) {
    return 'media';
  }
  return 'file';
}

export function validateUploadFile(file: File): { ok: true } | { ok: false; reason: string } {
  if (!file || !file.name) {
    return { ok: false, reason: 'Invalid file selected.' };
  }
  if (file.size <= 0) {
    return { ok: false, reason: `"${file.name}" is empty (0 bytes).` };
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return {
      ok: false,
      reason: `"${file.name}" exceeds the ${formatFileBytes(MAX_ATTACHMENT_BYTES)} limit.`,
    };
  }
  const ext = getFileExtension(file.name);
  const mime = (file.type || '').toLowerCase();
  if (
    BLOCKED_EXTENSIONS.has(ext) ||
    mime === 'text/html' ||
    mime === 'application/javascript' ||
    mime === 'text/javascript' ||
    mime === 'application/x-msdownload'
  ) {
    return {
      ok: false,
      reason: `"${file.name}" has an unsupported or executable file type.`,
    };
  }
  return { ok: true };
}

export function normalizeExternalUrl(raw: string, maxLen = 512): string {
  const trimmed = raw.trim().slice(0, maxLen);
  if (!trimmed) return '';

  // Reject explicit unsafe schemes before normalizing
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(trimmed);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    if (scheme !== 'http' && scheme !== 'https') {
      return '';
    }
  }

  const candidate = schemeMatch ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    if (!parsed.hostname) return '';
    return parsed.toString().slice(0, maxLen);
  } catch {
    return '';
  }
}

export function buildAttachmentFromFile(file: File): {
  item: Omit<AttachmentItem, 'id'>;
  storageKey: string;
} {
  const storageKey = createId('blob');
  const mimeType = file.type || 'application/octet-stream';
  const type = classifyAttachmentType(mimeType, file.name);
  const ext = getFileExtension(file.name).toUpperCase();
  const sizeLabel = formatFileBytes(file.size);
  return {
    storageKey,
    item: {
      name: file.name.slice(0, 200),
      meta: ext ? `${ext} · ${sizeLabel}` : sizeLabel,
      type,
      mimeType: mimeType.slice(0, 120),
      sizeBytes: file.size,
      storageKey,
    },
  };
}

function openAttachmentDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'storageKey' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open attachment storage'));
  });
}

export async function saveAttachmentBlob(storageKey: string, file: File): Promise<boolean> {
  try {
    const db = await openAttachmentDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record: StoredAttachmentRecord = {
        storageKey,
        blob: file,
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        createdAt: Date.now(),
      };
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to save file'));
      tx.onabort = () => reject(tx.error ?? new Error('Save transaction aborted'));
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function getAttachmentBlob(
  storageKey: string
): Promise<StoredAttachmentRecord | null> {
  if (!storageKey) return null;
  try {
    const db = await openAttachmentDb();
    const record = await new Promise<StoredAttachmentRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(storageKey);
      req.onsuccess = () => {
        resolve((req.result as StoredAttachmentRecord | undefined) ?? null);
      };
      req.onerror = () => reject(req.error ?? new Error('Failed to load file'));
    });
    db.close();
    return record;
  } catch {
    return null;
  }
}

export async function deleteAttachmentBlob(storageKey?: string): Promise<void> {
  if (!storageKey) return;
  try {
    const db = await openAttachmentDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(storageKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to delete file'));
    });
    db.close();
  } catch {
    // Ignore storage cleanup errors
  }
}

export async function deleteAttachmentBlobs(attachments?: AttachmentItem[]): Promise<void> {
  if (!attachments || attachments.length === 0) return;
  const keys = attachments.map((a) => a.storageKey).filter((k): k is string => Boolean(k));
  if (keys.length === 0) return;
  try {
    const db = await openAttachmentDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const key of keys) {
        store.delete(key);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to delete files'));
    });
    db.close();
  } catch {
    // Ignore storage cleanup errors
  }
}

export async function clearAllAttachmentBlobs(): Promise<void> {
  try {
    const db = await openAttachmentDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to clear attachments'));
    });
    db.close();
  } catch {
    // Ignore storage cleanup errors
  }
}
