import { supabase } from './supabase';
import { getDefaultPreferences } from './heimdalV2Helpers';
import { safeHttpsUrl, sanitizePersistedPayload, type PersistedWorkspacePayload } from './workspaceSync';
import { idbWorkspaceGet, idbWorkspaceRemove, idbWorkspaceSet } from './workspaceIdb';
import {
  DEFAULT_CRM_STAGES,
  type ExerciseDefinition,
  type HeimdalV2Data,
  type ThemeMode,
} from '../types/neuralTrack';

export const V2_STORAGE_PREFIX = 'heimdal_v2_data_';
const V2_DIRTY_PREFIX = 'heimdal_v2_dirty_';
const V2_UPDATED_AT_PREFIX = 'heimdal_v2_updated_at_';
const V2_IDB_PREFIX = 'v2_data_';
const SAFE_UID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

export const DEFAULT_EXERCISES: ExerciseDefinition[] = [
  { id: 'ex-bench', name: 'Barbell Bench Press', muscleGroup: 'Chest', equipment: 'Barbell' },
  { id: 'ex-squat', name: 'Back Squat', muscleGroup: 'Legs', equipment: 'Barbell' },
  { id: 'ex-deadlift', name: 'Deadlift', muscleGroup: 'Posterior Chain', equipment: 'Barbell' },
  { id: 'ex-ohp', name: 'Overhead Press', muscleGroup: 'Shoulders', equipment: 'Barbell' },
  { id: 'ex-pullup', name: 'Pull-Ups', muscleGroup: 'Back', equipment: 'Bodyweight' },
  { id: 'ex-row', name: 'Pendlay Row', muscleGroup: 'Back', equipment: 'Barbell' },
  { id: 'ex-run', name: 'Tempo Run', muscleGroup: 'Cardio', equipment: 'Running' },
];

export function createInitialHeimdalV2Data(): HeimdalV2Data {
  const nowIso = new Date().toISOString();
  const defaultConvId = 'conv-default';
  return {
    preferences: getDefaultPreferences(),
    taskPriorityMeta: {},
    focusSessions: [],
    dailyBriefings: [],
    dismissedRecommendations: {},
    conversations: [
      {
        id: defaultConvId,
        title: 'Executive Briefing & Operations',
        agentId: 'executive',
        providerId: 'gemini',
        modelId: 'gemini-4-hydrogen',
        attachedContext: [],
        excludedContextIds: [],
        messages: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    activeConversationId: defaultConvId,
    memories: [],
    usageRecords: [],
    captureItems: [],
    notes: [],
    knowledgeNodes: [],
    knowledgeEdges: [],
    calendarEvents: [],
    scheduleProposals: [],
    ventureProfiles: {},
    crmContacts: [],
    crmStages: [...DEFAULT_CRM_STAGES],
    crmActivities: [],
    crmCommunications: [],
    financialAccounts: [
      {
        id: 'acc-mpesa',
        name: 'Primary M-Pesa / Cash',
        type: 'mobile_money',
        currency: 'KES',
        balance: 0,
        institution: 'M-Pesa',
        notes: 'Default mobile money & cash ledger',
      },
    ],
    transactions: [],
    budgets: [],
    financialGoals: [],
    recurringTransactions: [],
    opportunities: [],
    onlineCourses: [],
    learningResources: [],
    flashcards: [],
    quizzes: [],
    exercises: DEFAULT_EXERCISES,
    workoutPrograms: [],
    workouts: [],
    bodyMeasurements: [],
    nutritionEntries: [],
    sleepLogs: [],
    liftProgressHistory: [],
    lapTimerSessions: [],
    hydrationConfig: {
      dailyTargetMl: 3000,
      reminderEnabled: true,
      reminderIntervalMinutes: 120,
    },
    achievementPointsLog: [],
    goals: [],
    skills: [],
    periodicReviews: [],
    automationWorkflows: [],
    automationExecutions: [],
    auditLogs: [],
    notifications: [],
    recentSearches: [],
    syncQueue: [],
    syncConflicts: [],
    customModules: [],
    customTools: [],
    customWidgets: [],
  };
}

function normalizeScopeUid(uid: string | null | undefined): string {
  if (typeof uid !== 'string') return 'local';
  return SAFE_UID_PATTERN.test(uid) ? uid : 'local';
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  if (val === null || typeof val !== 'object' || Array.isArray(val)) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

export function safeJsonParseNoProto(raw: string): unknown {
  return JSON.parse(raw, (key, value) => {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return undefined;
    }
    return value;
  });
}

function asArray<T>(val: unknown): T[] {
  return Array.isArray(val) ? (val as T[]) : [];
}

function asRecord<T>(val: unknown): Record<string, T> {
  return isPlainRecord(val) ? (val as Record<string, T>) : {};
}

export function normalizeHeimdalV2Data(raw: unknown): HeimdalV2Data {
  const base = createInitialHeimdalV2Data();
  if (!isPlainRecord(raw)) return base;

  const parsed = raw as Partial<HeimdalV2Data>;
  const parsedTheme = parsed.preferences?.theme;
  const safeTheme: ThemeMode =
    parsedTheme === 'light' || parsedTheme === 'dark' || parsedTheme === 'god'
      ? parsedTheme
      : base.preferences.theme;

  const convs = asArray<HeimdalV2Data['conversations'][number]>(parsed.conversations);
  const exercises = asArray<HeimdalV2Data['exercises'][number]>(parsed.exercises);
  const accounts = asArray<HeimdalV2Data['financialAccounts'][number]>(parsed.financialAccounts);
  const crmStages = asArray<string>(parsed.crmStages);

  const rawUpdatedAt =
    typeof (raw as { updatedAtIso?: unknown }).updatedAtIso === 'string'
      ? (raw as { updatedAtIso: string }).updatedAtIso
      : undefined;

  return {
    ...base,
    preferences: {
      ...base.preferences,
      ...(isPlainRecord(parsed.preferences) ? parsed.preferences : {}),
      theme: safeTheme,
      priorityWeights: {
        ...base.preferences.priorityWeights,
        ...(isPlainRecord(parsed.preferences?.priorityWeights)
          ? parsed.preferences.priorityWeights
          : {}),
      },
      ideaEvaluationWeights: {
        ...base.preferences.ideaEvaluationWeights,
        ...(isPlainRecord(parsed.preferences?.ideaEvaluationWeights)
          ? parsed.preferences.ideaEvaluationWeights
          : {}),
      },
    },
    taskPriorityMeta: asRecord(parsed.taskPriorityMeta),
    focusSessions: asArray(parsed.focusSessions),
    dailyBriefings: asArray(parsed.dailyBriefings),
    dismissedRecommendations: asRecord(parsed.dismissedRecommendations),
    conversations: convs.length > 0 ? convs : base.conversations,
    activeConversationId:
      typeof parsed.activeConversationId === 'string' &&
      (convs.length === 0 || convs.some((c) => c.id === parsed.activeConversationId))
        ? parsed.activeConversationId
        : convs[0]?.id ?? base.activeConversationId,
    memories: asArray(parsed.memories),
    usageRecords: asArray(parsed.usageRecords),
    captureItems: asArray(parsed.captureItems),
    notes: asArray(parsed.notes),
    knowledgeNodes: asArray(parsed.knowledgeNodes),
    knowledgeEdges: asArray(parsed.knowledgeEdges),
    calendarEvents: asArray(parsed.calendarEvents),
    scheduleProposals: asArray(parsed.scheduleProposals),
    ventureProfiles: asRecord(parsed.ventureProfiles),
    crmContacts: asArray(parsed.crmContacts),
    crmStages: crmStages.length > 0 ? crmStages : base.crmStages,
    crmActivities: asArray(parsed.crmActivities),
    crmCommunications: asArray(parsed.crmCommunications),
    financialAccounts: accounts.length > 0 ? accounts : base.financialAccounts,
    transactions: asArray(parsed.transactions),
    budgets: asArray(parsed.budgets),
    financialGoals: asArray(parsed.financialGoals),
    recurringTransactions: asArray(parsed.recurringTransactions),
    opportunities: asArray(parsed.opportunities),
    onlineCourses: asArray(parsed.onlineCourses),
    learningResources: asArray(parsed.learningResources),
    flashcards: asArray(parsed.flashcards),
    quizzes: asArray(parsed.quizzes),
    exercises: exercises.length > 0 ? exercises : base.exercises,
    workoutPrograms: asArray(parsed.workoutPrograms),
    workouts: asArray(parsed.workouts),
    bodyMeasurements: asArray(parsed.bodyMeasurements),
    nutritionEntries: asArray(parsed.nutritionEntries),
    sleepLogs: asArray(parsed.sleepLogs),
    liftProgressHistory: asArray(parsed.liftProgressHistory),
    lapTimerSessions: asArray(parsed.lapTimerSessions),
    hydrationConfig: {
      ...base.hydrationConfig,
      ...(isPlainRecord(parsed.hydrationConfig) ? parsed.hydrationConfig : {}),
    },
    achievementPointsLog: asArray(parsed.achievementPointsLog),
    goals: asArray(parsed.goals),
    skills: asArray(parsed.skills),
    periodicReviews: asArray(parsed.periodicReviews),
    automationWorkflows: asArray(parsed.automationWorkflows),
    automationExecutions: asArray(parsed.automationExecutions),
    auditLogs: asArray(parsed.auditLogs),
    notifications: asArray(parsed.notifications),
    recentSearches: asArray(parsed.recentSearches),
    syncQueue: asArray(parsed.syncQueue),
    syncConflicts: asArray(parsed.syncConflicts),
    customModules: asArray(parsed.customModules),
    customTools: asArray(parsed.customTools),
    customWidgets: asArray(parsed.customWidgets),
    ...(rawUpdatedAt ? { updatedAtIso: rawUpdatedAt } : {}),
  } as HeimdalV2Data;
}

export function hasMeaningfulHeimdalV2Data(data: HeimdalV2Data): boolean {
  const base = createInitialHeimdalV2Data();
  if (
    data.liftProgressHistory.length > 0 ||
    data.lapTimerSessions.length > 0 ||
    data.achievementPointsLog.length > 0 ||
    data.workouts.length > 0 ||
    data.workoutPrograms.length > 0 ||
    data.bodyMeasurements.length > 0 ||
    data.nutritionEntries.length > 0 ||
    data.sleepLogs.length > 0 ||
    data.onlineCourses.length > 0 ||
    data.learningResources.length > 0 ||
    data.flashcards.length > 0 ||
    data.quizzes.length > 0 ||
    data.notes.length > 0 ||
    data.captureItems.length > 0 ||
    data.knowledgeNodes.length > 0 ||
    data.knowledgeEdges.length > 0 ||
    data.calendarEvents.length > 0 ||
    data.scheduleProposals.length > 0 ||
    data.crmContacts.length > 0 ||
    data.crmActivities.length > 0 ||
    data.crmCommunications.length > 0 ||
    data.transactions.length > 0 ||
    data.budgets.length > 0 ||
    data.financialGoals.length > 0 ||
    data.recurringTransactions.length > 0 ||
    data.opportunities.length > 0 ||
    data.goals.length > 0 ||
    data.skills.length > 0 ||
    data.periodicReviews.length > 0 ||
    data.automationWorkflows.length > 0 ||
    data.memories.length > 0 ||
    data.focusSessions.length > 0 ||
    data.dailyBriefings.length > 0 ||
    data.usageRecords.length > 0 ||
    data.recentSearches.length > 0 ||
    data.customModules.length > 0 ||
    data.customTools.length > 0 ||
    data.customWidgets.length > 0
  ) {
    return true;
  }

  if (
    Object.keys(data.taskPriorityMeta).length > 0 ||
    Object.keys(data.ventureProfiles).length > 0 ||
    Object.keys(data.dismissedRecommendations).length > 0
  ) {
    return true;
  }

  if (data.exercises.length > base.exercises.length) return true;
  if (data.financialAccounts.length > 1 || (data.financialAccounts[0]?.balance ?? 0) !== 0) {
    return true;
  }
  if (
    data.conversations.length > 1 ||
    data.conversations.some((c) => c.messages.length > 0)
  ) {
    return true;
  }
  if (
    data.hydrationConfig.dailyTargetMl !== base.hydrationConfig.dailyTargetMl ||
    data.hydrationConfig.targetBodyWeightKg !== undefined ||
    data.hydrationConfig.reminderEnabled !== base.hydrationConfig.reminderEnabled ||
    data.hydrationConfig.reminderIntervalMinutes !== base.hydrationConfig.reminderIntervalMinutes
  ) {
    return true;
  }
  if (
    data.preferences.theme !== base.preferences.theme ||
    data.preferences.timezone !== base.preferences.timezone ||
    data.preferences.primaryCurrency !== base.preferences.primaryCurrency ||
    data.preferences.defaultAgentId !== base.preferences.defaultAgentId ||
    data.preferences.aiPermissionLevel !== base.preferences.aiPermissionLevel
  ) {
    return true;
  }
  return false;
}

function mergeArrayById<T extends { id: string }>(primary: T[], secondary: T[]): T[] {
  const seen = new Set(primary.map((item) => item.id));
  const out = [...primary];
  for (const item of secondary) {
    if (item && typeof item.id === 'string' && !seen.has(item.id)) {
      seen.add(item.id);
      out.push(item);
    }
  }
  return out;
}

export function mergeHeimdalV2Data(primary: HeimdalV2Data, secondary: HeimdalV2Data): HeimdalV2Data {
  const base = createInitialHeimdalV2Data();
  const primaryPrefsDefault = JSON.stringify(primary.preferences) === JSON.stringify(base.preferences);
  const preferences = primaryPrefsDefault ? secondary.preferences : primary.preferences;

  const primaryHydrationDefault =
    JSON.stringify(primary.hydrationConfig) === JSON.stringify(base.hydrationConfig);
  const hydrationConfig = primaryHydrationDefault
    ? secondary.hydrationConfig
    : primary.hydrationConfig;

  const mergedConvs = mergeArrayById(primary.conversations, secondary.conversations);

  return {
    ...primary,
    preferences,
    hydrationConfig,
    taskPriorityMeta: { ...secondary.taskPriorityMeta, ...primary.taskPriorityMeta },
    focusSessions: mergeArrayById(primary.focusSessions, secondary.focusSessions),
    dailyBriefings: mergeArrayById(primary.dailyBriefings, secondary.dailyBriefings),
    dismissedRecommendations: {
      ...secondary.dismissedRecommendations,
      ...primary.dismissedRecommendations,
    },
    conversations: mergedConvs,
    activeConversationId: primary.activeConversationId || mergedConvs[0]?.id || base.activeConversationId,
    memories: mergeArrayById(primary.memories, secondary.memories),
    usageRecords: mergeArrayById(primary.usageRecords, secondary.usageRecords),
    captureItems: mergeArrayById(primary.captureItems, secondary.captureItems),
    notes: mergeArrayById(primary.notes, secondary.notes),
    knowledgeNodes: mergeArrayById(primary.knowledgeNodes, secondary.knowledgeNodes),
    knowledgeEdges: mergeArrayById(primary.knowledgeEdges, secondary.knowledgeEdges),
    calendarEvents: mergeArrayById(primary.calendarEvents, secondary.calendarEvents),
    scheduleProposals: mergeArrayById(primary.scheduleProposals, secondary.scheduleProposals),
    ventureProfiles: { ...secondary.ventureProfiles, ...primary.ventureProfiles },
    crmContacts: mergeArrayById(primary.crmContacts, secondary.crmContacts),
    crmStages: primary.crmStages.length > 0 ? primary.crmStages : secondary.crmStages,
    crmActivities: mergeArrayById(primary.crmActivities, secondary.crmActivities),
    crmCommunications: mergeArrayById(primary.crmCommunications, secondary.crmCommunications),
    financialAccounts: mergeArrayById(primary.financialAccounts, secondary.financialAccounts),
    transactions: mergeArrayById(primary.transactions, secondary.transactions),
    budgets: mergeArrayById(primary.budgets, secondary.budgets),
    financialGoals: mergeArrayById(primary.financialGoals, secondary.financialGoals),
    recurringTransactions: mergeArrayById(
      primary.recurringTransactions,
      secondary.recurringTransactions
    ),
    opportunities: mergeArrayById(primary.opportunities, secondary.opportunities),
    onlineCourses: mergeArrayById(primary.onlineCourses, secondary.onlineCourses),
    learningResources: mergeArrayById(primary.learningResources, secondary.learningResources),
    flashcards: mergeArrayById(primary.flashcards, secondary.flashcards),
    quizzes: mergeArrayById(primary.quizzes, secondary.quizzes),
    exercises: mergeArrayById(primary.exercises, secondary.exercises),
    workoutPrograms: mergeArrayById(primary.workoutPrograms, secondary.workoutPrograms),
    workouts: mergeArrayById(primary.workouts, secondary.workouts),
    bodyMeasurements: mergeArrayById(primary.bodyMeasurements, secondary.bodyMeasurements),
    nutritionEntries: mergeArrayById(primary.nutritionEntries, secondary.nutritionEntries),
    sleepLogs: mergeArrayById(primary.sleepLogs, secondary.sleepLogs),
    liftProgressHistory: mergeArrayById(primary.liftProgressHistory, secondary.liftProgressHistory),
    lapTimerSessions: mergeArrayById(primary.lapTimerSessions, secondary.lapTimerSessions),
    achievementPointsLog: mergeArrayById(
      primary.achievementPointsLog,
      secondary.achievementPointsLog
    ),
    goals: mergeArrayById(primary.goals, secondary.goals),
    skills: mergeArrayById(primary.skills, secondary.skills),
    periodicReviews: mergeArrayById(primary.periodicReviews, secondary.periodicReviews),
    automationWorkflows: mergeArrayById(primary.automationWorkflows, secondary.automationWorkflows),
    automationExecutions: mergeArrayById(
      primary.automationExecutions,
      secondary.automationExecutions
    ),
    auditLogs: mergeArrayById(primary.auditLogs, secondary.auditLogs).slice(0, 500),
    notifications: mergeArrayById(primary.notifications, secondary.notifications).slice(0, 100),
    recentSearches: Array.from(
      new Set([...primary.recentSearches, ...secondary.recentSearches])
    ).slice(0, 12),
    syncQueue: primary.syncQueue,
    syncConflicts: primary.syncConflicts,
    customModules: mergeArrayById(primary.customModules, secondary.customModules),
    customTools: mergeArrayById(primary.customTools, secondary.customTools),
    customWidgets: mergeArrayById(primary.customWidgets, secondary.customWidgets),
  };
}

export function readLocalV2Snapshot(uid: string | null): HeimdalV2Data | null {
  const scope = normalizeScopeUid(uid);
  try {
    const raw = localStorage.getItem(`${V2_STORAGE_PREFIX}${scope}`);
    if (!raw) return null;
    const parsed = safeJsonParseNoProto(raw);
    return normalizeHeimdalV2Data(parsed);
  } catch {
    return null;
  }
}

export async function readLocalV2SnapshotWithIdbFallback(
  uid: string | null
): Promise<HeimdalV2Data | null> {
  const syncLocal = readLocalV2Snapshot(uid);
  if (syncLocal) return syncLocal;
  const scope = normalizeScopeUid(uid);
  try {
    const idbRaw = await idbWorkspaceGet(`${V2_IDB_PREFIX}${scope}`);
    if (!idbRaw) return null;
    const parsed = safeJsonParseNoProto(idbRaw);
    const normalized = normalizeHeimdalV2Data(parsed);
    try {
      localStorage.setItem(`${V2_STORAGE_PREFIX}${scope}`, JSON.stringify(normalized));
    } catch {
      // Ignore quota errors
    }
    return normalized;
  } catch {
    return null;
  }
}

export function saveLocalV2Snapshot(
  uid: string | null,
  data: HeimdalV2Data,
  options?: { updatedAtIso?: string; markDirty?: boolean }
): void {
  const scope = normalizeScopeUid(uid);
  try {
    const serialized = JSON.stringify(data);
    localStorage.setItem(`${V2_STORAGE_PREFIX}${scope}`, serialized);
    if (options?.updatedAtIso) {
      localStorage.setItem(`${V2_UPDATED_AT_PREFIX}${scope}`, options.updatedAtIso);
    }
    if (options?.markDirty === true) {
      localStorage.setItem(`${V2_DIRTY_PREFIX}${scope}`, '1');
    } else if (options?.markDirty === false) {
      localStorage.removeItem(`${V2_DIRTY_PREFIX}${scope}`);
    }
    void idbWorkspaceSet(`${V2_IDB_PREFIX}${scope}`, serialized);
  } catch {
    // Fallback to IndexedDB only if localStorage quota exceeded
    try {
      void idbWorkspaceSet(`${V2_IDB_PREFIX}${scope}`, JSON.stringify(data));
    } catch {
      // Ignore serialization errors
    }
  }
}

export function getV2DirtyFlag(uid: string | null): boolean {
  const scope = normalizeScopeUid(uid);
  try {
    return localStorage.getItem(`${V2_DIRTY_PREFIX}${scope}`) === '1';
  } catch {
    return false;
  }
}

export function setV2DirtyFlag(uid: string | null, dirty: boolean): void {
  const scope = normalizeScopeUid(uid);
  try {
    if (dirty) {
      localStorage.setItem(`${V2_DIRTY_PREFIX}${scope}`, '1');
    } else {
      localStorage.removeItem(`${V2_DIRTY_PREFIX}${scope}`);
    }
  } catch {
    // Ignore storage errors
  }
}

export function clearLocalV2Snapshot(uid: string | null): void {
  const scope = normalizeScopeUid(uid);
  try {
    localStorage.removeItem(`${V2_STORAGE_PREFIX}${scope}`);
    localStorage.removeItem(`${V2_DIRTY_PREFIX}${scope}`);
    localStorage.removeItem(`${V2_UPDATED_AT_PREFIX}${scope}`);
    void idbWorkspaceRemove(`${V2_IDB_PREFIX}${scope}`);
  } catch {
    // Ignore storage errors
  }
}

function isMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: string; message?: string; status?: number };
  const code = (err.code ?? '').toUpperCase();
  const msg = (err.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    err.status === 404 ||
    msg.includes('heimdal_v2_snapshots') && (msg.includes('does not exist') || msg.includes('schema cache'))
  );
}

// Tracks whether the remote Supabase project uses the dedicated heimdal_v2_snapshots table
// or needs workspaces.payload.__v2 fallback (when 20261208_v2_workspace_sync.sql hasn't been applied yet).
const v2TableMissingByHost = new Set<string>();
const v2FallbackEmbedByUid = new Map<string, HeimdalV2Data>();

export function getV2EmbedForWorkspaceFallback(uid: string | null): HeimdalV2Data | null {
  if (!uid) return null;
  return v2FallbackEmbedByUid.get(uid) ?? null;
}

export interface RemoteV2FetchResult {
  status: 'found' | 'empty' | 'error';
  data: HeimdalV2Data | null;
  updatedAtIso?: string;
  source?: 'heimdal_v2_snapshots' | 'workspaces_fallback';
  errorMessage?: string;
}

export async function fetchRemoteV2Snapshot(uid: string): Promise<RemoteV2FetchResult> {
  if (!supabase || !SAFE_UID_PATTERN.test(uid)) {
    return { status: 'error', data: null, errorMessage: 'Supabase is not configured.' };
  }

  try {
    if (!v2TableMissingByHost.has('default')) {
      const { data: snapRow, error: snapErr } = await supabase
        .from('heimdal_v2_snapshots')
        .select('payload, client_updated_at, updated_at')
        .eq('user_id', uid)
        .maybeSingle();

      if (!snapErr) {
        if (snapRow?.payload && isPlainRecord(snapRow.payload)) {
          return {
            status: 'found',
            data: normalizeHeimdalV2Data(snapRow.payload),
            updatedAtIso:
              typeof snapRow.client_updated_at === 'string'
                ? snapRow.client_updated_at
                : typeof snapRow.updated_at === 'string'
                ? snapRow.updated_at
                : undefined,
            source: 'heimdal_v2_snapshots',
          };
        }
        // Check legacy fallback on workspaces.payload.__v2 in case user saved there previously
        const { data: wsRow } = await supabase
          .from('workspaces')
          .select('payload, updated_at')
          .eq('user_id', uid)
          .maybeSingle();
        if (wsRow?.payload && isPlainRecord(wsRow.payload) && isPlainRecord(wsRow.payload.__v2)) {
          return {
            status: 'found',
            data: normalizeHeimdalV2Data(wsRow.payload.__v2),
            updatedAtIso: typeof wsRow.updated_at === 'string' ? wsRow.updated_at : undefined,
            source: 'workspaces_fallback',
          };
        }
        return { status: 'empty', data: null, source: 'heimdal_v2_snapshots' };
      }

      if (!isMissingTableError(snapErr)) {
        return {
          status: 'error',
          data: null,
          errorMessage: snapErr.message || 'Unable to load V2 cloud snapshot.',
        };
      }
      v2TableMissingByHost.add('default');
    }

    // Fallback when heimdal_v2_snapshots migration has not yet been executed in Supabase
    const { data: wsRow, error: wsErr } = await supabase
      .from('workspaces')
      .select('payload, updated_at')
      .eq('user_id', uid)
      .maybeSingle();

    if (wsErr) {
      return {
        status: 'error',
        data: null,
        errorMessage: wsErr.message || 'Unable to read workspaces table.',
      };
    }

    if (wsRow?.payload && isPlainRecord(wsRow.payload) && isPlainRecord(wsRow.payload.__v2)) {
      const normalized = normalizeHeimdalV2Data(wsRow.payload.__v2);
      v2FallbackEmbedByUid.set(uid, normalized);
      return {
        status: 'found',
        data: normalized,
        updatedAtIso: typeof wsRow.updated_at === 'string' ? wsRow.updated_at : undefined,
        source: 'workspaces_fallback',
      };
    }

    return { status: 'empty', data: null, source: 'workspaces_fallback' };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      errorMessage: err instanceof Error ? err.message : 'Network error reading V2 cloud snapshot.',
    };
  }
}

async function ensureProfileForSync(
  uid: string,
  profileInfo?: { email?: string | null; displayName?: string | null; photoURL?: string | null }
): Promise<void> {
  if (!supabase || !profileInfo?.email) return;
  await supabase.from('profiles').upsert(
    {
      id: uid,
      email: profileInfo.email.slice(0, 254),
      display_name: (
        profileInfo.displayName ??
        profileInfo.email.split('@')[0] ??
        'Operator'
      ).slice(0, 120),
      avatar_url: safeHttpsUrl(profileInfo.photoURL, 512),
    },
    { onConflict: 'id' }
  );
}

export interface UpsertRemoteV2Result {
  ok: boolean;
  source?: 'heimdal_v2_snapshots' | 'workspaces_fallback';
  errorMessage?: string;
}

export async function upsertRemoteV2Snapshot(
  uid: string,
  data: HeimdalV2Data,
  clientUpdatedAtIso: string,
  profileInfo?: { email?: string | null; displayName?: string | null; photoURL?: string | null }
): Promise<UpsertRemoteV2Result> {
  if (!supabase || !SAFE_UID_PATTERN.test(uid)) {
    return { ok: false, errorMessage: 'Supabase is not configured.' };
  }

  // Never keep volatile UI sync queue logs bloated inside cloud snapshots
  const payloadToStore: HeimdalV2Data = {
    ...data,
    syncQueue: data.syncQueue.slice(0, 40),
    auditLogs: data.auditLogs.slice(0, 120),
    notifications: data.notifications.slice(0, 60),
  };

  try {
    if (!v2TableMissingByHost.has('default')) {
      const attemptSnapUpsert = async () =>
        supabase!.from('heimdal_v2_snapshots').upsert(
          {
            user_id: uid,
            schema_version: 2,
            client_updated_at: clientUpdatedAtIso,
            payload: payloadToStore,
          },
          { onConflict: 'user_id' }
        );

      let { error: snapErr } = await attemptSnapUpsert();
      if (snapErr && !isMissingTableError(snapErr) && profileInfo?.email) {
        await ensureProfileForSync(uid, profileInfo);
        const retry = await attemptSnapUpsert();
        snapErr = retry.error;
      }

      if (!snapErr) {
        v2FallbackEmbedByUid.delete(uid);
        return { ok: true, source: 'heimdal_v2_snapshots' };
      }

      if (!isMissingTableError(snapErr)) {
        return {
          ok: false,
          errorMessage: snapErr.message || 'Failed to save V2 snapshot to Supabase.',
        };
      }
      v2TableMissingByHost.add('default');
    }

    // Fallback: merge into workspaces.payload.__v2 when 20261208_v2_workspace_sync.sql hasn't run yet
    v2FallbackEmbedByUid.set(uid, payloadToStore);
    const { data: existingWs } = await supabase
      .from('workspaces')
      .select('payload')
      .eq('user_id', uid)
      .maybeSingle();

    const baseWsPayload =
      existingWs?.payload && isPlainRecord(existingWs.payload) ? existingWs.payload : {};

    const combinedPayload = {
      ...baseWsPayload,
      __v2: payloadToStore,
    };

    const jsonBytes = new TextEncoder().encode(JSON.stringify(combinedPayload)).length;
    if (jsonBytes > 900_000) {
      return {
        ok: false,
        errorMessage:
          'Workspace size exceeds 900 KB limit for legacy workspaces table. Run supabase/migrations/20261208_v2_workspace_sync.sql in Supabase SQL Editor.',
      };
    }

    if (existingWs) {
      const { error: updateErr } = await supabase
        .from('workspaces')
        .update({ payload: combinedPayload })
        .eq('user_id', uid);
      if (updateErr) {
        return { ok: false, errorMessage: updateErr.message };
      }
      return { ok: true, source: 'workspaces_fallback' };
    }

    await ensureProfileForSync(uid, profileInfo);
    const { error: insertErr } = await supabase.from('workspaces').upsert(
      {
        user_id: uid,
        schema_version: 2,
        payload: combinedPayload,
      },
      { onConflict: 'user_id' }
    );
    if (insertErr) {
      return { ok: false, errorMessage: insertErr.message };
    }
    return { ok: true, source: 'workspaces_fallback' };
  } catch (err) {
    return {
      ok: false,
      errorMessage: err instanceof Error ? err.message : 'Network error syncing V2 snapshot.',
    };
  }
}

export interface ParsedBackupPayload {
  v1Payload: PersistedWorkspacePayload | null;
  v2Data: HeimdalV2Data | null;
}

export function parseFullHeimdalBackupJson(rawText: string): ParsedBackupPayload {
  let parsed: unknown;
  try {
    parsed = safeJsonParseNoProto(rawText);
  } catch {
    throw new Error('Selected file is not valid JSON.');
  }
  if (!isPlainRecord(parsed)) {
    throw new Error('Backup JSON must contain an object root.');
  }

  let v1Payload: PersistedWorkspacePayload | null = null;
  let v2Data: HeimdalV2Data | null = null;

  if (isPlainRecord(parsed.v1Workspace)) {
    v1Payload = sanitizePersistedPayload(parsed.v1Workspace);
  } else if (
    Array.isArray(parsed.priorityTasks) ||
    Array.isArray(parsed.academicUnits) ||
    Array.isArray(parsed.ventures) ||
    Array.isArray(parsed.clientProjects) ||
    Array.isArray(parsed.lifts)
  ) {
    v1Payload = sanitizePersistedPayload(parsed);
  }

  if (isPlainRecord(parsed.v2Data)) {
    v2Data = normalizeHeimdalV2Data(parsed.v2Data);
  } else if (
    Array.isArray(parsed.liftProgressHistory) ||
    Array.isArray(parsed.workouts) ||
    Array.isArray(parsed.onlineCourses) ||
    Array.isArray(parsed.notes) ||
    Array.isArray(parsed.crmContacts) ||
    Array.isArray(parsed.transactions)
  ) {
    v2Data = normalizeHeimdalV2Data(parsed);
  }

  if (!v1Payload && !v2Data) {
    throw new Error('JSON file does not match a Heimdal backup format.');
  }

  return { v1Payload, v2Data };
}
