import { INITIAL_WORKSPACE_STATE } from '../data/initialState';
import { WorkspaceState } from '../types/neuralTrack';
import {
  PersistedWorkspacePayload,
  sanitizePersistedPayload,
  sanitizeSettings,
  sanitizeWorkspaceForFirestore,
} from './workspaceSync';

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

export function isTransientOfflineError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return true;
  }
  const errObj = error as { code?: string; status?: number; message?: string } | null;
  const code = String(errObj?.code ?? '');
  const status = typeof errObj?.status === 'number' ? errObj.status : 0;
  const msg = (
    error instanceof Error
      ? error.message
      : typeof errObj?.message === 'string'
      ? errObj.message
      : String(error)
  ).toLowerCase();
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

export function getOfflineCache(forUid?: string | null): OfflineCacheRecord | null {
  try {
    const raw = localStorage.getItem(OFFLINE_CACHE_KEY);
    if (!raw) return null;
    const parsed = safeJsonParse(raw) as Partial<OfflineCacheRecord> | null;
    if (!parsed || !parsed.payload || typeof parsed.payload !== 'object') {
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

export function saveOfflineCache(
  ownerUid: string | null,
  state: WorkspaceState
): OfflineCacheRecord | null {
  try {
    const safeUid = normalizeOwnerUid(ownerUid);
    const payload = sanitizeWorkspaceForFirestore(state);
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

    localStorage.setItem(OFFLINE_CACHE_KEY, JSON.stringify(record));
    return record;
  } catch {
    return null;
  }
}

export function clearOfflineCache(clearGuestMirror = true): void {
  try {
    localStorage.removeItem(OFFLINE_CACHE_KEY);
    if (clearGuestMirror) {
      localStorage.removeItem(`${LOCAL_MIRROR_PREFIX}local`);
    }
    for (const key of LEGACY_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage cleanup errors
  }
}

export function clearUserLocalData(uid: string): void {
  const safeUid = normalizeOwnerUid(uid);
  if (!safeUid) return;
  try {
    localStorage.removeItem(`${LOCAL_MIRROR_PREFIX}${safeUid}`);
    const existing = getOfflineCache();
    if (existing && existing.ownerUid === safeUid) {
      localStorage.removeItem(OFFLINE_CACHE_KEY);
    }
    for (const key of LEGACY_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage cleanup errors
  }
}

export function saveLocalWorkspaceMirror(uid: string | null, state: WorkspaceState): void {
  try {
    const safeUid = normalizeOwnerUid(uid);
    const key = `${LOCAL_MIRROR_PREFIX}${safeUid ?? 'local'}`;
    const payload = sanitizeWorkspaceForFirestore(state);
    localStorage.setItem(key, JSON.stringify(payload));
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
      ...INITIAL_WORKSPACE_STATE,
      ...sanitized,
    };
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
    ...INITIAL_WORKSPACE_STATE,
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
  const defaultSettingsJson = JSON.stringify(INITIAL_WORKSPACE_STATE.settings);
  const remoteSettingsJson = JSON.stringify(sanitizeSettings(remote.settings));
  const offlineSettings = sanitizeSettings(offline.settings);
  const settings =
    remoteSettingsJson === defaultSettingsJson &&
    JSON.stringify(offlineSettings) !== defaultSettingsJson
      ? offlineSettings
      : remote.settings;

  const growthSeen = new Set(remote.growthHistory.map((g) => g.month));
  const mergedGrowth = [
    ...remote.growthHistory,
    ...offline.growthHistory.filter((g) => !growthSeen.has(g.month)),
  ];

  const defaultDayMap = new Map(INITIAL_WORKSPACE_STATE.trainingDays.map((d) => [d.id, d]));
  const offlineDayMap = new Map(offline.trainingDays.map((d) => [d.id, d]));
  const mergedTrainingDays = remote.trainingDays.map((day) => {
    const offDay = offlineDayMap.get(day.id);
    const defDay = defaultDayMap.get(day.id);
    if (!offDay) return day;
    const offlineChanged =
      offDay.completed ||
      (offDay.volumeLb ?? 0) > 0 ||
      (offDay.distanceKm ?? 0) > 0 ||
      (defDay && (offDay.title !== defDay.title || offDay.subtitle !== defDay.subtitle));
    return offlineChanged ? { ...day, ...offDay } : day;
  });

  const mergedAck = Array.from(
    new Set([...remote.acknowledgedNotifications, ...offline.acknowledgedNotifications])
  );

  const mergedState: WorkspaceState = {
    ...remote,
    settings,
    selectedTaskId: remote.selectedTaskId || offline.selectedTaskId,
    priorityTasks: mergeById(remote.priorityTasks, offline.priorityTasks),
    academicUnits: mergeById(remote.academicUnits, offline.academicUnits),
    studyBlocks: mergeById(remote.studyBlocks, offline.studyBlocks),
    ventures: mergeById(remote.ventures, offline.ventures),
    shippedReleases: mergeById(offline.shippedReleases, remote.shippedReleases),
    growthHistory: mergedGrowth,
    clientProjects: mergeById(remote.clientProjects, offline.clientProjects),
    scopeCreepItems: mergeById(remote.scopeCreepItems, offline.scopeCreepItems),
    smokeFreeDays: Math.max(remote.smokeFreeDays, offline.smokeFreeDays),
    cravingsBeaten: Math.max(remote.cravingsBeaten, offline.cravingsBeaten),
    gymRunStreakDays: Math.max(remote.gymRunStreakDays, offline.gymRunStreakDays),
    academicsStreakDays: Math.max(remote.academicsStreakDays, offline.academicsStreakDays),
    trainingDays: mergedTrainingDays,
    lifts: mergeById(remote.lifts, offline.lifts),
    habitTriggers: mergeById(offline.habitTriggers, remote.habitTriggers),
    waitlistIdeas: mergeById(offline.waitlistIdeas, remote.waitlistIdeas),
    parkedIdeaCount: Math.max(remote.parkedIdeaCount, offline.parkedIdeaCount),
    acknowledgedNotifications: mergedAck,
    workHistory: mergeById(offline.workHistory, remote.workHistory),
  };

  return sanitizeWorkspaceForFirestore(mergedState);
}
