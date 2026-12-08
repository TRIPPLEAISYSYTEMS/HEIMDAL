import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialWorkspaceState } from '../data/initialState';
import {
  clearOfflineCache,
  clearUserLocalData,
  getOfflineCache,
  hasMeaningfulWorkspaceData,
  readLocalWorkspaceMirror,
  saveLocalWorkspaceMirror,
  saveOfflineCache,
} from '../lib/offlineCache';
import {
  createInitialHeimdalV2Data,
  hasMeaningfulHeimdalV2Data,
  mergeHeimdalV2Data,
  normalizeHeimdalV2Data,
  parseFullHeimdalBackupJson,
  readLocalV2Snapshot,
  safeJsonParseNoProto,
  saveLocalV2Snapshot,
} from '../lib/v2CloudSync';
import { sanitizeWorkspacePayload } from '../lib/workspaceSync';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  vi.stubGlobal('localStorage', mockStorage);
  return store;
}

describe('Heimdal Persistence, Sync Guard & Backup Protection', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
  });

  it('distinguishes empty initial V1 workspace state from meaningful user data', () => {
    const empty = createInitialWorkspaceState();
    expect(hasMeaningfulWorkspaceData(empty)).toBe(false);

    const withTask = {
      ...createInitialWorkspaceState(),
      priorityTasks: [
        {
          id: 'task-1',
          title: 'Finish Capstone Draft',
          tag: 'Academic' as const,
          duration: '45m',
          completed: false,
          subtasks: [],
          reminders: [],
          attachments: [],
          scratchpad: '',
        },
      ],
    };
    expect(hasMeaningfulWorkspaceData(withTask)).toBe(true);

    const withTraining = createInitialWorkspaceState();
    withTraining.trainingDays[0] = {
      ...withTraining.trainingDays[0],
      completed: true,
      volumeKg: 2400,
    };
    expect(hasMeaningfulWorkspaceData(withTraining)).toBe(true);
  });

  it('distinguishes empty initial V2 state from meaningful lifts, timers, hydration, points, courses, or theme customizations', () => {
    const empty = createInitialHeimdalV2Data();
    expect(hasMeaningfulHeimdalV2Data(empty)).toBe(false);

    const withLift = createInitialHeimdalV2Data();
    withLift.liftProgressHistory.push({
      id: 'lp-1',
      exerciseName: 'Bench Press',
      weightKg: 85,
      sets: 3,
      reps: 5,
      deltaKg: 5,
      isPr: true,
      recordedAt: '2026-12-08T08:00:00Z',
    });
    expect(hasMeaningfulHeimdalV2Data(withLift)).toBe(true);

    const withHydration = createInitialHeimdalV2Data();
    withHydration.hydrationConfig.dailyTargetMl = 3500;
    expect(hasMeaningfulHeimdalV2Data(withHydration)).toBe(true);

    const withTheme = createInitialHeimdalV2Data();
    withTheme.preferences.theme = 'light';
    expect(hasMeaningfulHeimdalV2Data(withTheme)).toBe(true);
  });

  it('normalizes V2 snapshots safely without prototype pollution while preserving custom domain records', () => {
    const rawJson = JSON.stringify({
      preferences: { theme: 'god', timezone: 'Africa/Nairobi', primaryCurrency: 'KES' },
      liftProgressHistory: [
        {
          id: 'lift-log-1',
          exerciseName: 'Squat',
          weightKg: 120,
          sets: 3,
          reps: 5,
          deltaKg: 10,
          isPr: true,
          recordedAt: '2026-12-08T09:00:00Z',
        },
      ],
      lapTimerSessions: [
        {
          id: 'lap-1',
          label: '400m Track',
          totalMs: 74200,
          laps: [{ lapNumber: 1, splitMs: 74200, cumulativeMs: 74200 }],
          recordedAt: '2026-12-08T09:15:00Z',
        },
      ],
      achievementPointsLog: [
        {
          id: 'pts-1',
          category: 'lift',
          title: 'Squat PR',
          points: 50,
          createdAt: '2026-12-08T09:00:00Z',
        },
      ],
      hydrationConfig: {
        dailyTargetMl: 4000,
        targetBodyWeightKg: 78,
        reminderEnabled: true,
        reminderIntervalMinutes: 90,
      },
      onlineCourses: [
        {
          id: 'course-1',
          title: 'Distributed Systems',
          platform: 'MIT OCW',
          category: 'Systems',
          status: 'in_progress',
          completedLessons: 4,
          totalLessons: 16,
          hoursSpent: 6,
          modules: [],
          createdAt: '2026-12-08T08:00:00Z',
          updatedAt: '2026-12-08T08:00:00Z',
        },
      ],
    });

    const maliciousJson = rawJson.slice(0, -1) + ',"__proto__":{"polluted":true}}';
    const parsed = safeJsonParseNoProto(maliciousJson);
    const normalized = normalizeHeimdalV2Data(parsed);

    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
    expect(normalized.preferences.theme).toBe('god');
    expect(normalized.liftProgressHistory).toHaveLength(1);
    expect(normalized.lapTimerSessions).toHaveLength(1);
    expect(normalized.achievementPointsLog[0]?.points).toBe(50);
    expect(normalized.hydrationConfig.targetBodyWeightKg).toBe(78);
    expect(normalized.onlineCourses[0]?.title).toBe('Distributed Systems');
  });

  it('merges guest/local V2 data into remote V2 data without losing remote records', () => {
    const remote = createInitialHeimdalV2Data();
    remote.notes.push({
      id: 'note-remote',
      title: 'Remote Architecture Note',
      content: 'Synced across devices',
      category: 'Research',
      tags: [],
      pinned: true,
      createdAt: '2026-12-07T10:00:00Z',
      updatedAt: '2026-12-07T10:00:00Z',
    });

    const guest = createInitialHeimdalV2Data();
    guest.notes.push(
      {
        id: 'note-remote',
        title: 'Older copy',
        content: 'Should not duplicate remote note id',
        category: 'Other',
        tags: [],
        pinned: false,
        createdAt: '2026-12-06T10:00:00Z',
        updatedAt: '2026-12-06T10:00:00Z',
      },
      {
        id: 'note-guest',
        title: 'Offline Study Note',
        content: 'Captured while signed out',
        category: 'Academic',
        tags: [],
        pinned: false,
        createdAt: '2026-12-08T10:00:00Z',
        updatedAt: '2026-12-08T10:00:00Z',
      }
    );

    const merged = mergeHeimdalV2Data(remote, guest);
    expect(merged.notes).toHaveLength(2);
    expect(merged.notes.find((n) => n.id === 'note-remote')?.title).toBe('Remote Architecture Note');
    expect(merged.notes.find((n) => n.id === 'note-guest')?.title).toBe('Offline Study Note');
  });

  it('round-trips full V1 + V2 backup JSON and rejects invalid backups cleanly', () => {
    const v1State = createInitialWorkspaceState();
    v1State.priorityTasks = [
      {
        id: 'pt-99',
        title: 'Backup Verification Task',
        tag: 'Deep Focus',
        duration: '30m',
        completed: false,
        subtasks: [],
        reminders: [],
        attachments: [],
        scratchpad: '',
      },
    ];
    const v2State = createInitialHeimdalV2Data();
    v2State.onlineCourses.push({
      id: 'oc-99',
      title: 'Rust Async Runtime',
      platform: 'Book / Docs',
      category: 'Online Course',
      status: 'in_progress',
      completedLessons: 2,
      totalLessons: 10,
      hoursSpent: 3,
      modules: [],
      createdAt: '2026-12-08T08:00:00Z',
      updatedAt: '2026-12-08T08:00:00Z',
    });

    const exported = JSON.stringify({
      exportedAt: '2026-12-08T10:00:00Z',
      app: 'Heimdal',
      v1Workspace: sanitizeWorkspacePayload(v1State),
      v2Data: v2State,
    });

    const parsed = parseFullHeimdalBackupJson(exported);
    expect(parsed.v1Payload?.priorityTasks).toHaveLength(1);
    expect(parsed.v1Payload?.priorityTasks[0]?.title).toBe('Backup Verification Task');
    expect(parsed.v2Data?.onlineCourses).toHaveLength(1);
    expect(parsed.v2Data?.onlineCourses[0]?.title).toBe('Rust Async Runtime');

    expect(() => parseFullHeimdalBackupJson('not json')).toThrow('not valid JSON');
    expect(() => parseFullHeimdalBackupJson('{"unrelated":true}')).toThrow(
      'does not match a Heimdal backup'
    );
  });

  it('persists local V1/V2 mirrors cleanly and preserves unsynced offline changes during sign-out cleanup', () => {
    const uid = 'user-abc-123';
    const state = createInitialWorkspaceState();
    state.priorityTasks = [
      {
        id: 'offline-task',
        title: 'Logged offline before reconnect',
        tag: 'Venture',
        duration: '25m',
        completed: false,
        subtasks: [],
        reminders: [],
        attachments: [],
        scratchpad: '',
      },
    ];

    saveLocalWorkspaceMirror(uid, state);
    saveOfflineCache(uid, state);
    const v2 = createInitialHeimdalV2Data();
    v2.achievementPointsLog.push({
      id: 'pts-local',
      category: 'hydration',
      title: 'Daily Hydration',
      points: 30,
      createdAt: '2026-12-08T10:00:00Z',
    });
    saveLocalV2Snapshot(uid, v2, { markDirty: true });

    // Signing out with preserveUnsynced=true keeps unsynced offline edits safe
    clearUserLocalData(uid, true);
    expect(getOfflineCache(uid)?.payload.priorityTasks).toHaveLength(1);
    expect(readLocalWorkspaceMirror(uid)?.priorityTasks).toHaveLength(1);
    expect(readLocalV2Snapshot(uid)?.achievementPointsLog).toHaveLength(1);

    // Once synced and explicitly cleared without preserveUnsynced, clean up caches
    clearOfflineCache(false);
    clearUserLocalData(uid, false);
    expect(getOfflineCache(uid)).toBeNull();
    expect(readLocalWorkspaceMirror(uid)).toBeNull();
  });
});
