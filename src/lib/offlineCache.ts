import { createInitialWorkspaceState } from '../data/initialState';
import { WorkspaceState } from '../types/neuralTrack';
import {
  PersistedWorkspacePayload,
  sanitizePersistedPayload,
  sanitizeSettings,
  sanitizeWorkspacePayload,
} from './workspaceSync';
import { idbWorkspaceGet, idbWorkspaceRemove, idbWorkspaceSet } from './workspaceIdb';

const OFFLINE_CACHE_KEY = 'neural_track_offline_pending_v1';
const LOCAL_MIRROR_PREFIX = 'neural_track_workspace_v3_';
const LEGACY_KEYS = ['neural_track_workspace_v2', 'neural_track_workspace_v3'];
const SAFE_UID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

export interface OfflineCacheRecord {
  ownerUid: string | null;
  payload: PersistedWorkspacePayload;
  payloadJson: string;
  queuedAt: number;
  updatedAt: number;
  pendingCount: number;
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  if (val === null || typeof val !== 'object' || Array.isArray(val)) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

function safeJsonParse(raw: string): unknown {
  return JSON.parse(raw, (key, value) => {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return undefined;
    }
    return value;
  });
}

function normalizeOwnerUid(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  return SAFE_UID_PATTERN.test(val) ? val : null;
}

export function hasMeaningfulWorkspaceData(
  candidate: WorkspaceState | PersistedWorkspacePayload | null | undefined
): boolean {
  if (!candidate) return false;
  const base = createInitialWorkspaceState();
  if (
    candidate.priorityTasks.length > 0 ||
    candidate.academicUnits.length > 0 ||
    candidate.academicDeliverables.length > 0 ||
    candidate.studyBlocks.length > 0 ||
    candidate.ventures.length > 0 ||
    candidate.shippedReleases.length > 0 ||
    candidate.clientProjects.length > 0 ||
    candidate.scopeCreepItems.length > 0 ||
    candidate.habits.length > 0 ||
    candidate.lifts.length > 0 ||
    candidate.habitTriggers.length > 0 ||
    candidate.waitlistIdeas.length > 0 ||
    candidate.workHistory.length > 0 ||
    candidate.platformAlarms.length > 0 ||
    candidate.gymRunStreakDays > 0 ||
    candidate.academicsStreakDays > 0 ||
    candidate.focusLockActive
  ) {
    return true;
  }

  const defaultDayMap = new Map(base.trainingDays.map((d) => [d.id, d]));
  const trainingChanged = candidate.trainingDays.some((day) => {
    const def = defaultDayMap.get(day.id);
    if (!def) return true;
    return (
      day.completed ||
      (day.volumeKg ?? 0) > 0 ||
      (day.distanceKm ?? 0) > 0 ||
      day.title !== def.title ||
      day.subtitle !== def.subtitle
    );
  });
  if (trainingChanged) return true;

  if (
    JSON.stringify(sanitizeSettings(candidate.settings)) !==
    JSON.stringify(sanitizeSettings(base.settings))
  ) {
    return true;
  }

  return false;
}

export function isTransientOfflineError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return true;
  }
  const errObj = isPlainRecord(error) ? error : null;
  const code = errObj && typeof errObj.code === 'string' ? errObj.code : '';
  const status = errObj && typeof errObj.status === 'number' ? errObj.status : 0;
  const rawMessage =
    error instanceof Error
      ? error.message
      : errObj && typeof errObj.message === 'string'
      ? errObj.message
      : String(error);
  const msg = rawMessage.toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'aborted' ||
    code === 'resource-exhausted' ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    msg.includes('client is offline') ||
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('load failed') ||
    msg.includes('timeout') ||
    msg.includes('unavailable')
  );
}

function parseOfflineRecordRaw(
  raw: string,
  forUid?: string | null
): OfflineCacheRecord | null {
  try {
    const parsed = safeJsonParse(raw);
    if (!isPlainRecord(parsed) || !isPlainRecord(parsed.payload)) {
      return null;
    }
    const ownerUid = normalizeOwnerUid(parsed.ownerUid);
    if (forUid !== undefined && ownerUid !== null && forUid !== ownerUid) {
      return null;
    }
    const sanitizedPayload = sanitizePersistedPayload(parsed.payload);
    const payloadJson = JSON.stringify(sanitizedPayload);
    const now = Date.now();
    return {
      ownerUid,
      payload: sanitizedPayload,
      payloadJson,
      queuedAt:
        typeof parsed.queuedAt === 'number' && Number.isFinite(parsed.queuedAt)
          ? parsed.queuedAt
          : now,
      updatedAt:
        typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt)
          ? parsed.updatedAt
          : now,
      pendingCount:
        typeof parsed.pendingCount === 'number' &&
        Number.isFinite(parsed.pendingCount) &&
        parsed.pendingCount >= 1
          ? Math.min(10000, Math.round(parsed.pendingCount))
          : 1,
    };
  } catch {
    return null;
  }
}

export function getOfflineCache(forUid?: string | null): OfflineCacheRecord | null {
  try {
    const raw = localStorage.getItem(OFFLINE_CACHE_KEY);
    if (!raw) return null;
    return parseOfflineRecordRaw(raw, forUid);
  } catch {
    return null;
  }
}

export async function getOfflineCacheWithIdbFallback(
  forUid?: string | null
): Promise<OfflineCacheRecord | null> {
  const syncRec = getOfflineCache(forUid);
  if (syncRec) return syncRec;
  try {
    const idbRaw = await idbWorkspaceGet(OFFLINE_CACHE_KEY);
    if (!idbRaw) return null;
    const parsed = parseOfflineRecordRaw(idbRaw, forUid);
    if (parsed) {
      try {
        localStorage.setItem(OFFLINE_CACHE_KEY, idbRaw);
      } catch {
        // Ignore quota errors
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveOfflineCache(
  ownerUid: string | null,
  state: WorkspaceState
): OfflineCacheRecord | null {
  try {
    const safeUid = normalizeOwnerUid(ownerUid);
    const payload = sanitizeWorkspacePayload(state);
    const payloadJson = JSON.stringify(payload);
    const existing = getOfflineCache();

    if (existing && existing.ownerUid === safeUid && existing.payloadJson === payloadJson) {
      return existing;
    }

    const now = Date.now();
    const record: OfflineCacheRecord = {
      ownerUid: safeUid,
      payload,
      payloadJson,
      queuedAt: existing && existing.ownerUid === safeUid ? existing.queuedAt : now,
      updatedAt: now,
      pendingCount:
        existing && existing.ownerUid === safeUid ? existing.pendingCount + 1 : 1,
    };

    const serialized = JSON.stringify(record);
    localStorage.setItem(OFFLINE_CACHE_KEY, serialized);
    void idbWorkspaceSet(OFFLINE_CACHE_KEY, serialized);
    return record;
  } catch {
    return null;
  }
}

export function clearOfflineCache(clearGuestMirror = false): void {
  try {
    localStorage.removeItem(OFFLINE_CACHE_KEY);
    void idbWorkspaceRemove(OFFLINE_CACHE_KEY);
    if (clearGuestMirror) {
      localStorage.removeItem(`${LOCAL_MIRROR_PREFIX}local`);
      void idbWorkspaceRemove(`${LOCAL_MIRROR_PREFIX}local`);
    }
    for (const key of LEGACY_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage cleanup errors
  }
}

export function clearUserLocalData(uid: string | null, preserveUnsynced = true): void {
  const safeUid = normalizeOwnerUid(uid);
  try {
    const existingPending = getOfflineCache();
    const hasUnsyncedForUser =
      preserveUnsynced &&
      existingPending &&
      (existingPending.ownerUid === safeUid || existingPending.ownerUid === null) &&
      hasMeaningfulWorkspaceData(existingPending.payload);

    if (safeUid && !hasUnsyncedForUser) {
      localStorage.removeItem(`${LOCAL_MIRROR_PREFIX}${safeUid}`);
      void idbWorkspaceRemove(`${LOCAL_MIRROR_PREFIX}${safeUid}`);
      localStorage.removeItem(`heimdal_agent_chat_v2_${safeUid}`);
    }
    if (!preserveUnsynced) {
      localStorage.removeItem('heimdal_agent_chat_v2_local');
      localStorage.removeItem('heimdal_agent_chat_v1');
      localStorage.removeItem('heimdal_agent_chat_pending_v2');
    }
    if (!hasUnsyncedForUser && existingPending && (existingPending.ownerUid === safeUid || existingPending.ownerUid === null)) {
      localStorage.removeItem(OFFLINE_CACHE_KEY);
      void idbWorkspaceRemove(OFFLINE_CACHE_KEY);
    }
    for (const key of LEGACY_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage cleanup errors
  }
}

export function purgeAllHeimdalBrowserData(uid?: string | null): void {
  clearUserLocalData(uid ?? null, false);
  clearOfflineCache(true);

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const keysToDelete: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (!k) continue;
        if (
          k.startsWith('heimdal') ||
          k.startsWith('neural_track') ||
          (uid && k.includes(uid))
        ) {
          keysToDelete.push(k);
        }
      }
      for (const k of keysToDelete) {
        window.localStorage.removeItem(k);
      }
    }
  } catch {
    // Ignore localStorage cleanup errors
  }

  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.clear();
    }
  } catch {
    // Ignore sessionStorage cleanup errors
  }

  if (uid) {
    const safeUid = normalizeOwnerUid(uid);
    if (safeUid) {
      void idbWorkspaceRemove(`v2_data_${safeUid}`);
    }
  }
  void idbWorkspaceRemove('v2_data_local');
}

export function saveLocalWorkspaceMirror(uid: string | null, state: WorkspaceState): void {
  try {
    const safeUid = normalizeOwnerUid(uid);
    const key = `${LOCAL_MIRROR_PREFIX}${safeUid ?? 'local'}`;
    const payload = sanitizeWorkspacePayload(state);
    const serialized = JSON.stringify(payload);
    localStorage.setItem(key, serialized);
    void idbWorkspaceSet(key, serialized);
  } catch {
    // Ignore storage quota errors
  }
}

export function readLocalWorkspaceMirror(uid: string | null): WorkspaceState | null {
  try {
    const safeUid = normalizeOwnerUid(uid);
    const key = `${LOCAL_MIRROR_PREFIX}${safeUid ?? 'local'}`;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = safeJsonParse(raw);
    const sanitized = sanitizePersistedPayload(parsed);
    return {
      ...createInitialWorkspaceState(),
      ...sanitized,
    };
  } catch {
    return null;
  }
}

export async function readLocalWorkspaceMirrorWithIdbFallback(
  uid: string | null
): Promise<WorkspaceState | null> {
  const syncMirror = readLocalWorkspaceMirror(uid);
  if (syncMirror) return syncMirror;
  try {
    const safeUid = normalizeOwnerUid(uid);
    const key = `${LOCAL_MIRROR_PREFIX}${safeUid ?? 'local'}`;
    const idbRaw = await idbWorkspaceGet(key);
    if (!idbRaw) return null;
    const parsed = safeJsonParse(idbRaw);
    const sanitized = sanitizePersistedPayload(parsed);
    const restored = {
      ...createInitialWorkspaceState(),
      ...sanitized,
    };
    try {
      localStorage.setItem(key, JSON.stringify(sanitized));
    } catch {
      // Ignore quota errors
    }
    return restored;
  } catch {
    return null;
  }
}

export function stateFromPayload(
  payload: PersistedWorkspacePayload,
  prevUI: Pick<WorkspaceState, 'drawerOpen' | 'tunnelVisionOpen' | 'settingsOpen'>
): WorkspaceState {
  const sanitized = sanitizePersistedPayload(payload);
  return {
    ...createInitialWorkspaceState(),
    ...sanitized,
    drawerOpen: prevUI.drawerOpen,
    tunnelVisionOpen: prevUI.tunnelVisionOpen,
    settingsOpen: prevUI.settingsOpen,
  };
}

function mergeById<T extends { id: string }>(remoteList: T[], offlineList: T[]): T[] {
  const seen = new Set(remoteList.map((item) => item.id));
  const merged = [...remoteList];
  for (const item of offlineList) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  return merged;
}

export function mergeOfflinePayloadWithRemote(
  remote: WorkspaceState,
  offline: PersistedWorkspacePayload
): PersistedWorkspacePayload {
  const base = createInitialWorkspaceState();
  const defaultSettingsJson = JSON.stringify(base.settings);
  const remoteSettingsJson = JSON.stringify(sanitizeSettings(remote.settings));
  const offlineSettings = sanitizeSettings(offline.settings);
  const settings =
    remoteSettingsJson === defaultSettingsJson &&
    JSON.stringify(offlineSettings) !== defaultSettingsJson
      ? offlineSettings
      : remote.settings;

  const defaultDayMap = new Map(base.trainingDays.map((d) => [d.id, d]));
  const offlineDayMap = new Map(offline.trainingDays.map((d) => [d.id, d]));
  const mergedTrainingDays = remote.trainingDays.map((day) => {
    const offDay = offlineDayMap.get(day.id);
    const defDay = defaultDayMap.get(day.id);
    if (!offDay) return day;
    const offlineChanged =
      offDay.completed ||
      (offDay.volumeKg ?? 0) > 0 ||
      (offDay.distanceKm ?? 0) > 0 ||
      (defDay && (offDay.title !== defDay.title || offDay.subtitle !== defDay.subtitle));
    return offlineChanged ? { ...day, ...offDay } : day;
  });

  const mergedAck = Array.from(
    new Set([...remote.acknowledgedNotifications, ...offline.acknowledgedNotifications])
  );

  const mergedWaitlist = mergeById(offline.waitlistIdeas, remote.waitlistIdeas);

  const mergedState: WorkspaceState = {
    ...remote,
    settings,
    selectedTaskId: remote.selectedTaskId || offline.selectedTaskId,
    priorityTasks: mergeById(remote.priorityTasks, offline.priorityTasks),
    academicUnits: mergeById(remote.academicUnits, offline.academicUnits),
    academicDeliverables: mergeById(remote.academicDeliverables, offline.academicDeliverables),
    studyBlocks: mergeById(remote.studyBlocks, offline.studyBlocks),
    ventures: mergeById(remote.ventures, offline.ventures),
    shippedReleases: mergeById(offline.shippedReleases, remote.shippedReleases),
    clientProjects: mergeById(remote.clientProjects, offline.clientProjects),
    scopeCreepItems: mergeById(remote.scopeCreepItems, offline.scopeCreepItems),
    habits: mergeById(offline.habits, remote.habits),
    gymRunStreakDays: Math.max(remote.gymRunStreakDays, offline.gymRunStreakDays),
    academicsStreakDays: Math.max(remote.academicsStreakDays, offline.academicsStreakDays),
    trainingDays: mergedTrainingDays,
    lifts: mergeById(remote.lifts, offline.lifts),
    habitTriggers: mergeById(offline.habitTriggers, remote.habitTriggers),
    waitlistIdeas: mergedWaitlist,
    parkedIdeaCount: mergedWaitlist.filter((i) => !i.promoted).length,
    acknowledgedNotifications: mergedAck,
    workHistory: mergeById(offline.workHistory, remote.workHistory),
    platformAlarms: mergeById(remote.platformAlarms, offline.platformAlarms),
  };

  return sanitizeWorkspacePayload(mergedState);
}
