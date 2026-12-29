import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAuth } from './AuthContext';
import { createId } from '../lib/id';
import { supabase } from '../lib/supabase';
import {
  authorizedAgentFetch,
  syncServerCustomModule,
  syncServerCustomTool,
} from '../lib/ai/aiApiClient';
import type { SyncHealthStatus } from '../hooks/useWorkspaceSync';
import {
  clearLocalV2Snapshot,
  createInitialHeimdalV2Data,
  fetchRemoteV2Snapshot,
  getV2DirtyFlag,
  hasMeaningfulHeimdalV2Data,
  mergeHeimdalV2Data,
  normalizeHeimdalV2Data,
  readLocalV2Snapshot,
  readLocalV2SnapshotWithIdbFallback,
  saveLocalV2Snapshot,
  setV2DirtyFlag,
  upsertRemoteV2Snapshot,
} from '../lib/v2CloudSync';
import {
  classifyCaptureHeuristic,
  computeSm2NextReview,
  convertToKes,
  detectCalendarConflicts,
  formatTimezoneDateKey,
} from '../lib/heimdalV2Helpers';
import {
  AIChatMessage,
  AIConversation,
  AIMemoryItem,
  AIPermissionLevel,
  AIScheduleProposal,
  AIUsageRecord,
  AchievementPointEntry,
  AgentId,
  AppNotification,
  AuditLogEntry,
  AutomationExecutionRecord,
  AutomationWorkflow,
  BodyMeasurement,
  CRMActivity,
  CRMCommunication,
  CRMContact,
  CalendarEventItem,
  CaptureInputType,
  CaptureItem,
  CustomAgentTool,
  CustomDashboardWidget,
  CustomSystemModule,
  DailyBriefing,
  ExerciseDefinition,
  FinanceBudget,
  FinanceGoal,
  FinanceTransaction,
  FinancialAccount,
  FlashcardItem,
  FocusSessionRecord,
  GoalRecord,
  HeimdalV2Data,
  HydrationConfig,
  KnowledgeEdge,
  KnowledgeNode,
  LapTimerSession,
  LearningResourceRecord,
  LiftProgressEntry,
  CourseModuleItem,
  NoteRecord,
  NutritionEntry,
  OnlineCourseRecord,
  OpportunityRecord,
  PeriodicReviewRecord,
  QuizRecord,
  RecurringTransaction,
  SkillRecord,
  SleepRecoveryLog,
  SyncOperationRecord,
  TaskPriorityMeta,
  ThemeMode,
  UserPreferences,
  VentureExtendedProfile,
  WorkoutProgram,
  WorkoutSessionRecord,
} from '../types/neuralTrack';

export { createInitialHeimdalV2Data };

export interface HeimdalV2SyncHealth {
  status: SyncHealthStatus;
  lastSyncedAt: string | null;
  errorMessage: string | null;
  source?: 'heimdal_v2_snapshots' | 'workspaces_fallback';
}

function readLocalV2(uid: string | null): HeimdalV2Data {
  return readLocalV2Snapshot(uid) ?? createInitialHeimdalV2Data();
}

export interface HeimdalV2ContextValue {
  data: HeimdalV2Data;
  quickCaptureOpen: boolean;
  setQuickCaptureOpen: (open: boolean) => void;
  tutorialOpen: boolean;
  setTutorialOpen: (open: boolean) => void;
  tutorialStepIndex: number;
  setTutorialStepIndex: (idx: number) => void;
  startTutorial: (stepIdx?: number) => void;
  completeTutorial: () => void;
  dismissTutorial: () => void;
  resetTutorial: () => void;
  updatePreferences: (patch: Partial<UserPreferences>) => void;
  setTheme: (theme: ThemeMode) => void;
  setAIPermissionLevel: (level: AIPermissionLevel) => void;
  recordAuditLog: (entry: Omit<AuditLogEntry, 'id' | 'createdAt'>) => void;
  pushNotification: (notif: Omit<AppNotification, 'id' | 'read' | 'createdAt'>) => void;
  markAllNotificationsRead: () => void;
  dismissNotification: (id: string) => void;
  recordRecentSearch: (query: string) => void;
  clearRecentSearches: () => void;
  // Priority & Focus & Briefings
  setTaskPriorityMeta: (taskId: string, patch: Partial<TaskPriorityMeta>) => void;
  addFocusSession: (session: Omit<FocusSessionRecord, 'id'>) => FocusSessionRecord;
  saveBriefing: (briefing: Omit<DailyBriefing, 'id'>) => DailyBriefing;
  setRecommendationState: (id: string, status: 'dismissed' | 'deferred' | 'converted') => void;
  // AI Conversations, Memory & Usage
  createConversation: (agentId?: AgentId, title?: string) => AIConversation;
  setActiveConversation: (id: string) => void;
  renameConversation: (id: string, title: string) => void;
  deleteConversation: (id: string) => void;
  updateConversationMeta: (id: string, patch: Partial<AIConversation>) => void;
  appendMessageToConversation: (convId: string, msg: Omit<AIChatMessage, 'id' | 'createdAt'> & { id?: string }) => string;
  updateMessageInConversation: (convId: string, msgId: string, patch: Partial<AIChatMessage>) => void;
  addMemoryItem: (item: Omit<AIMemoryItem, 'id' | 'createdAt' | 'updatedAt'>) => AIMemoryItem;
  updateMemoryItem: (id: string, patch: Partial<AIMemoryItem>) => void;
  deleteMemoryItem: (id: string) => void;
  logAIUsage: (rec: Omit<AIUsageRecord, 'id' | 'createdAt'>) => void;
  // Universal Capture, Notes & Knowledge Graph
  addCaptureItem: (input: {
    inputType: CaptureInputType;
    title?: string;
    rawContent: string;
    extractedText?: string;
    sourceUrl?: string;
    fileName?: string;
    mimeType?: string;
    sizeBytes?: number;
  }) => CaptureItem;
  updateCaptureItem: (id: string, patch: Partial<CaptureItem>) => void;
  deleteCaptureItem: (id: string) => void;
  addNote: (note: Omit<NoteRecord, 'id' | 'createdAt' | 'updatedAt'>) => NoteRecord;
  updateNote: (id: string, patch: Partial<NoteRecord>) => void;
  deleteNote: (id: string) => void;
  addKnowledgeNode: (node: Omit<KnowledgeNode, 'id'>) => KnowledgeNode;
  addKnowledgeEdge: (sourceId: string, targetId: string, relationship: string) => KnowledgeEdge;
  deleteKnowledgeEdge: (id: string) => void;
  // Calendar & AI Schedule
  addCalendarEvent: (ev: Omit<CalendarEventItem, 'id'>) => { event: CalendarEventItem; conflicts: CalendarEventItem[] };
  updateCalendarEvent: (id: string, patch: Partial<CalendarEventItem>) => void;
  deleteCalendarEvent: (id: string) => void;
  addScheduleProposal: (proposal: Omit<AIScheduleProposal, 'id' | 'createdAt'>) => AIScheduleProposal;
  approveScheduleProposal: (id: string) => void;
  dismissScheduleProposal: (id: string) => void;
  // Ventures Extended
  upsertVentureProfile: (ventureId: string, patch: Partial<VentureExtendedProfile>) => void;
  // CRM
  addCRMContact: (contact: Omit<CRMContact, 'id' | 'createdAt' | 'updatedAt'>) => CRMContact;
  updateCRMContact: (id: string, patch: Partial<CRMContact>) => void;
  deleteCRMContact: (id: string) => void;
  logCRMActivity: (activity: Omit<CRMActivity, 'id' | 'createdAt'>) => void;
  addCRMCommunication: (comm: Omit<CRMCommunication, 'id' | 'createdAt'>) => void;
  updateCRMStages: (stages: string[]) => void;
  // Finance
  addFinancialAccount: (acc: Omit<FinancialAccount, 'id'>) => FinancialAccount;
  deleteFinancialAccount: (id: string) => void;
  addTransaction: (tx: Omit<FinanceTransaction, 'id' | 'createdAt' | 'amountKes'>) => FinanceTransaction;
  updateTransaction: (id: string, patch: Partial<FinanceTransaction>) => void;
  deleteTransaction: (id: string) => void;
  upsertBudget: (budget: Omit<FinanceBudget, 'id'>) => void;
  addFinancialGoal: (goal: Omit<FinanceGoal, 'id'>) => void;
  updateFinancialGoal: (id: string, patch: Partial<FinanceGoal>) => void;
  addRecurringTransaction: (rec: Omit<RecurringTransaction, 'id'>) => void;
  deleteRecurringTransaction: (id: string) => void;
  // Opportunities
  addOpportunity: (opp: Omit<OpportunityRecord, 'id' | 'createdAt' | 'updatedAt'>) => OpportunityRecord;
  updateOpportunity: (id: string, patch: Partial<OpportunityRecord>) => void;
  deleteOpportunity: (id: string) => void;
  // Learning
  addOnlineCourse: (
    course: Omit<OnlineCourseRecord, 'id' | 'createdAt' | 'updatedAt'>
  ) => OnlineCourseRecord;
  updateOnlineCourse: (id: string, patch: Partial<OnlineCourseRecord>) => void;
  deleteOnlineCourse: (id: string) => void;
  addOnlineCourseModule: (courseId: string, title: string, durationMins?: number) => void;
  toggleOnlineCourseModule: (courseId: string, moduleId: string) => void;
  deleteOnlineCourseModule: (courseId: string, moduleId: string) => void;
  incrementCourseProgress: (courseId: string, deltaLessons: number) => void;
  logCourseStudyTime: (courseId: string, minutes: number) => void;
  addLearningResource: (res: Omit<LearningResourceRecord, 'id' | 'createdAt'>) => LearningResourceRecord;
  deleteLearningResource: (id: string) => void;
  addFlashcards: (cards: Omit<FlashcardItem, 'id' | 'easeFactor' | 'intervalDays' | 'repetitions' | 'nextReviewAt'>[]) => void;
  reviewFlashcard: (id: string, quality: 0 | 1 | 2 | 3 | 4 | 5) => void;
  deleteFlashcard: (id: string) => void;
  addQuiz: (quiz: Omit<QuizRecord, 'id' | 'createdAt'>) => QuizRecord;
  recordQuizAttempt: (quizId: string, scorePct: number, weakTopics: string[]) => void;
  // Wellness
  addExercise: (ex: Omit<ExerciseDefinition, 'id'>) => void;
  addWorkoutProgram: (prog: Omit<WorkoutProgram, 'id'>) => void;
  addWorkoutSession: (session: Omit<WorkoutSessionRecord, 'id'>) => WorkoutSessionRecord;
  addBodyMeasurement: (m: Omit<BodyMeasurement, 'id'>) => void;
  addNutritionEntry: (n: Omit<NutritionEntry, 'id'>) => void;
  deleteNutritionEntry: (id: string) => void;
  addSleepLog: (s: Omit<SleepRecoveryLog, 'id'>) => void;
  recordLiftProgress: (
    entry: Omit<LiftProgressEntry, 'id' | 'recordedAt' | 'deltaKg' | 'isPr'> & {
      recordedAt?: string;
      deltaKg?: number;
      isPr?: boolean;
      awardPoints?: boolean;
    }
  ) => LiftProgressEntry;
  saveLapTimerSession: (
    session: Omit<LapTimerSession, 'id' | 'performedAt'> & { performedAt?: string }
  ) => LapTimerSession;
  deleteLapTimerSession: (id: string) => void;
  updateHydrationConfig: (patch: Partial<HydrationConfig>) => void;
  awardAchievementPoints: (
    entry: Omit<AchievementPointEntry, 'id' | 'createdAt'>
  ) => AchievementPointEntry | null;
  // Growth
  addGoal: (g: Omit<GoalRecord, 'id' | 'createdAt'>) => GoalRecord;
  updateGoal: (id: string, patch: Partial<GoalRecord>) => void;
  deleteGoal: (id: string) => void;
  addSkill: (s: Omit<SkillRecord, 'id'>) => void;
  updateSkill: (id: string, patch: Partial<SkillRecord>) => void;
  addPeriodicReview: (r: Omit<PeriodicReviewRecord, 'id' | 'createdAt'>) => void;
  // Automations & Sync
  addAutomationWorkflow: (wf: Omit<AutomationWorkflow, 'id' | 'runCount'>) => AutomationWorkflow;
  updateAutomationWorkflow: (id: string, patch: Partial<AutomationWorkflow>) => void;
  deleteAutomationWorkflow: (id: string) => void;
  triggerAutomationEvent: (eventName: AutomationWorkflow['triggerEvent'], detail?: string) => Promise<number>;
  resolveSyncConflict: (id: string, choice: 'local' | 'remote') => void;
  clearCompletedSyncOps: () => void;
  exportAllV2Json: () => string;
  importAllV2Data: (incoming: unknown) => void;
  // Unlimited System Builder (Custom Modules, Custom Tools, Custom Widgets)
  addCustomModule: (
    mod: Omit<CustomSystemModule, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => CustomSystemModule;
  updateCustomModule: (id: string, patch: Partial<CustomSystemModule>) => void;
  deleteCustomModule: (id: string) => void;
  addCustomModuleRecord: (moduleId: string, record: Record<string, unknown>) => void;
  updateCustomModuleRecord: (
    moduleId: string,
    recordId: string,
    patch: Record<string, unknown>
  ) => void;
  deleteCustomModuleRecord: (moduleId: string, recordId: string) => void;
  addCustomTool: (tool: Omit<CustomAgentTool, 'id' | 'createdAt'>) => CustomAgentTool;
  deleteCustomTool: (id: string) => void;
  addCustomWidget: (
    widget: Omit<CustomDashboardWidget, 'id' | 'createdAt' | 'updatedAt'>
  ) => CustomDashboardWidget;
  updateCustomWidget: (id: string, patch: Partial<CustomDashboardWidget>) => void;
  deleteCustomWidget: (id: string) => void;
  v2SyncHealth: HeimdalV2SyncHealth;
  forceSyncV2Now: () => Promise<boolean>;
}

const HeimdalV2Context = createContext<HeimdalV2ContextValue | null>(null);

export const HeimdalV2Provider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, emailVerified, authReady } = useAuth();
  const uid = user?.uid ?? null;
  const userEmail = user?.email ?? null;
  const userDisplayName = user?.displayName ?? null;
  const userPhotoURL = user?.photoURL ?? null;

  const [data, setDataState] = useState<HeimdalV2Data>(() => readLocalV2(uid));
  const dataRef = useRef<HeimdalV2Data>(data);
  const setData = useCallback<React.Dispatch<React.SetStateAction<HeimdalV2Data>>>((action) => {
    const next =
      typeof action === 'function'
        ? (action as (prev: HeimdalV2Data) => HeimdalV2Data)(dataRef.current)
        : action;
    dataRef.current = next;
    setDataState(next);
  }, []);

  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [tutorialStepIndex, setTutorialStepIndexState] = useState(0);
  const [v2SyncHealth, setV2SyncHealth] = useState<HeimdalV2SyncHealth>({
    status: 'idle',
    lastSyncedAt: null,
    errorMessage: null,
  });

  const hydratedScopeRef = useRef<string | null>(uid);
  const v2CloudHydratedRef = useRef<boolean>(false);
  const applyingRemoteV2Ref = useRef<boolean>(false);
  const lastV2SyncedJsonRef = useRef<string>('');
  const v2SyncTimerRef = useRef<number | null>(null);

  // Hydrate local scope cleanly when uid changes (never overwrite new scope with previous scope's state)
  useEffect(() => {
    v2CloudHydratedRef.current = false;
    lastV2SyncedJsonRef.current = '';
    if (v2SyncTimerRef.current !== null) {
      window.clearTimeout(v2SyncTimerRef.current);
      v2SyncTimerRef.current = null;
    }

    let cancelled = false;
    const syncLocal = readLocalV2Snapshot(uid);
    if (syncLocal) {
      applyingRemoteV2Ref.current = true;
      hydratedScopeRef.current = uid;
      setData(syncLocal);
    } else {
      hydratedScopeRef.current = null;
      void readLocalV2SnapshotWithIdbFallback(uid).then((idbRestored) => {
        if (cancelled) return;
        applyingRemoteV2Ref.current = true;
        hydratedScopeRef.current = uid;
        setData(idbRestored ?? createInitialHeimdalV2Data());
      });
    }

    return () => {
      cancelled = true;
    };
  }, [uid, setData]);

  // Apply theme classes (light, dark, god) to document root + mirror locally with strict scope & overwrite protection
  useEffect(() => {
    const theme = data.preferences.theme;
    if (typeof document !== 'undefined') {
      const isDarkLike = theme === 'dark' || theme === 'god';
      document.documentElement.classList.toggle('dark', isDarkLike);
      document.documentElement.classList.toggle('god-mode', theme === 'god');
      document.documentElement.dataset.theme = theme;
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) {
        meta.setAttribute(
          'content',
          theme === 'god' ? '#030716' : theme === 'dark' ? '#050C1C' : '#E7F0F9'
        );
      }
    }

    if (hydratedScopeRef.current !== uid) return;

    const existingMirror = readLocalV2Snapshot(uid);
    if (
      !hasMeaningfulHeimdalV2Data(data) &&
      existingMirror &&
      hasMeaningfulHeimdalV2Data(existingMirror) &&
      !v2CloudHydratedRef.current
    ) {
      return;
    }

    const serialized = JSON.stringify(data);
    const isRemoteEcho = applyingRemoteV2Ref.current;
    applyingRemoteV2Ref.current = false;
    const changedSinceCloud = serialized !== lastV2SyncedJsonRef.current;
    saveLocalV2Snapshot(uid, data, {
      updatedAtIso: new Date().toISOString(),
      markDirty: !isRemoteEcho && changedSinceCloud && hasMeaningfulHeimdalV2Data(data),
    });
  }, [data, uid]);

  // Initial remote V2 hydration + realtime subscription from Supabase
  useEffect(() => {
    if (!authReady) return;
    if (!uid || !emailVerified || !supabase) {
      v2CloudHydratedRef.current = false;
      setV2SyncHealth((prev) => ({
        ...prev,
        status: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'idle',
        errorMessage: null,
      }));
      return;
    }

    let cancelled = false;
    const client = supabase;

    const applyAndMarkSynced = (
      nextData: HeimdalV2Data,
      source?: 'heimdal_v2_snapshots' | 'workspaces_fallback'
    ) => {
      if (cancelled) return;
      const json = JSON.stringify(nextData);
      lastV2SyncedJsonRef.current = json;
      v2CloudHydratedRef.current = true;
      hydratedScopeRef.current = uid;
      applyingRemoteV2Ref.current = true;
      setData(nextData);
      saveLocalV2Snapshot(uid, nextData, {
        updatedAtIso: new Date().toISOString(),
        markDirty: false,
      });
      setV2SyncHealth({
        status: 'synced',
        lastSyncedAt: new Date().toISOString(),
        errorMessage: null,
        source,
      });
    };

    const hydrateFromCloud = async () => {
      setV2SyncHealth((prev) => ({
        ...prev,
        status: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'syncing',
        errorMessage: null,
      }));

      const localUidData =
        (await readLocalV2SnapshotWithIdbFallback(uid)) ?? createInitialHeimdalV2Data();
      const guestLocalData = await readLocalV2SnapshotWithIdbFallback(null);
      if (cancelled) return;

      const remoteRes = await fetchRemoteV2Snapshot(uid);
      if (cancelled) return;

      const profileInfo = {
        email: userEmail,
        displayName: userDisplayName,
        photoURL: userPhotoURL,
      };

      if (remoteRes.status === 'error') {
        hydratedScopeRef.current = uid;
        setV2SyncHealth((prev) => ({
          ...prev,
          status: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error',
          errorMessage: remoteRes.errorMessage ?? 'Cloud V2 sync unavailable.',
        }));
        return;
      }

      const localHasData = hasMeaningfulHeimdalV2Data(localUidData);
      const localDirty = getV2DirtyFlag(uid);
      const guestHasData = Boolean(guestLocalData && hasMeaningfulHeimdalV2Data(guestLocalData));

      if (remoteRes.status === 'found' && remoteRes.data) {
        let resolved = remoteRes.data;
        let shouldPushMerged = false;

        if (localDirty && localHasData) {
          resolved = mergeHeimdalV2Data(localUidData, resolved);
          shouldPushMerged = true;
        }
        if (guestHasData && guestLocalData) {
          resolved = mergeHeimdalV2Data(resolved, guestLocalData);
          shouldPushMerged = true;
        }

        if (shouldPushMerged) {
          const uploadRes = await upsertRemoteV2Snapshot(
            uid,
            resolved,
            new Date().toISOString(),
            profileInfo
          );
          if (uploadRes.ok && guestHasData) {
            clearLocalV2Snapshot(null);
          }
          if (uploadRes.ok) {
            applyAndMarkSynced(resolved, uploadRes.source);
            return;
          }
          // Even if upload fails temporarily, keep merged data locally and mark dirty
          hydratedScopeRef.current = uid;
          applyingRemoteV2Ref.current = true;
          setData(resolved);
          saveLocalV2Snapshot(uid, resolved, { markDirty: true });
          setV2SyncHealth({
            status: 'error',
            lastSyncedAt: null,
            errorMessage: uploadRes.errorMessage ?? 'Unable to sync merged V2 data.',
          });
          return;
        }

        applyAndMarkSynced(resolved, remoteRes.source);
        return;
      }

      // Remote has no V2 snapshot yet: seed with local account data or guest data if meaningful, else initial defaults
      const seedData = localHasData
        ? localUidData
        : guestHasData && guestLocalData
        ? guestLocalData
        : localUidData;

      // Also check legacy normalized user_preferences row if seedData has default prefs
      let enrichedSeed = seedData;
      if (!localHasData && !guestHasData) {
        try {
          const { data: prefRow } = await client
            .from('user_preferences')
            .select('*')
            .eq('user_id', uid)
            .maybeSingle();
          if (prefRow && typeof prefRow === 'object') {
            const p = prefRow as Record<string, unknown>;
            const t = p.theme;
            enrichedSeed = normalizeHeimdalV2Data({
              ...seedData,
              preferences: {
                ...seedData.preferences,
                ...(t === 'light' || t === 'dark' || t === 'god' ? { theme: t } : {}),
                ...(typeof p.timezone === 'string' ? { timezone: p.timezone } : {}),
                ...(typeof p.primary_currency === 'string'
                  ? { primaryCurrency: p.primary_currency }
                  : {}),
                ...(typeof p.working_hours_start === 'string'
                  ? { workingHoursStart: p.working_hours_start }
                  : {}),
                ...(typeof p.working_hours_end === 'string'
                  ? { workingHoursEnd: p.working_hours_end }
                  : {}),
                ...(typeof p.ai_permission_level === 'number'
                  ? { aiPermissionLevel: p.ai_permission_level }
                  : {}),
                ...(typeof p.default_agent_id === 'string'
                  ? { defaultAgentId: p.default_agent_id }
                  : {}),
              },
            });
          }
        } catch {
          // Non-fatal if user_preferences table isn't provisioned yet
        }
      }

      const seedUpload = await upsertRemoteV2Snapshot(
        uid,
        enrichedSeed,
        new Date().toISOString(),
        profileInfo
      );
      if (cancelled) return;

      if (seedUpload.ok) {
        if (guestHasData) {
          clearLocalV2Snapshot(null);
        }
        applyAndMarkSynced(enrichedSeed, seedUpload.source);
      } else {
        hydratedScopeRef.current = uid;
        setV2SyncHealth({
          status: 'error',
          lastSyncedAt: null,
          errorMessage: seedUpload.errorMessage ?? 'Unable to initialize V2 cloud snapshot.',
        });
      }
    };

    void hydrateFromCloud();

    const channel = client
      .channel(`heimdal-v2:${uid}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'heimdal_v2_snapshots',
          filter: `user_id=eq.${uid}`,
        },
        (change) => {
          if (cancelled || getV2DirtyFlag(uid)) return;
          const nextRow = change.new as { payload?: unknown } | null;
          if (nextRow?.payload && typeof nextRow.payload === 'object') {
            const normalized = normalizeHeimdalV2Data(nextRow.payload);
            const nextJson = JSON.stringify(normalized);
            if (nextJson !== lastV2SyncedJsonRef.current) {
              applyAndMarkSynced(normalized, 'heimdal_v2_snapshots');
            }
          }
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      void client.removeChannel(channel);
    };
  }, [authReady, uid, emailVerified, userEmail, userDisplayName, userPhotoURL, setData]);

  // Debounced full V2 snapshot sync to Supabase whenever hydrated V2 state changes
  useEffect(() => {
    if (!authReady || !uid || !emailVerified || !supabase) return;
    if (hydratedScopeRef.current !== uid) return;
    if (!v2CloudHydratedRef.current) return;

    const serialized = JSON.stringify(data);
    if (serialized === lastV2SyncedJsonRef.current && !getV2DirtyFlag(uid)) {
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setV2SyncHealth((prev) => ({ ...prev, status: 'offline' }));
      return;
    }

    if (v2SyncTimerRef.current !== null) {
      window.clearTimeout(v2SyncTimerRef.current);
    }

    setV2SyncHealth((prev) => ({ ...prev, status: 'syncing', errorMessage: null }));
    const snapshot = data;
    const snapshotJson = serialized;

    v2SyncTimerRef.current = window.setTimeout(async () => {
      v2SyncTimerRef.current = null;
      const res = await upsertRemoteV2Snapshot(
        uid,
        snapshot,
        new Date().toISOString(),
        { email: userEmail, displayName: userDisplayName, photoURL: userPhotoURL }
      );
      if (res.ok) {
        lastV2SyncedJsonRef.current = snapshotJson;
        setV2DirtyFlag(uid, false);
        setV2SyncHealth({
          status: 'synced',
          lastSyncedAt: new Date().toISOString(),
          errorMessage: null,
          source: res.source,
        });
      } else {
        setV2DirtyFlag(uid, true);
        setV2SyncHealth((prev) => ({
          ...prev,
          status: 'error',
          errorMessage: res.errorMessage ?? 'Unable to sync V2 data.',
        }));
      }
    }, 900);

    return () => {
      if (v2SyncTimerRef.current !== null) {
        window.clearTimeout(v2SyncTimerRef.current);
        v2SyncTimerRef.current = null;
      }
    };
  }, [data, authReady, uid, emailVerified, userEmail, userDisplayName, userPhotoURL]);

  // Retry dirty V2 cloud upload when browser reconnects online
  useEffect(() => {
    if (!authReady || !uid || !emailVerified || !supabase) return;
    const onOnline = () => {
      if (!v2CloudHydratedRef.current || !getV2DirtyFlag(uid)) return;
      const snapshot = dataRef.current;
      const snapshotJson = JSON.stringify(snapshot);
      void upsertRemoteV2Snapshot(uid, snapshot, new Date().toISOString(), {
        email: userEmail,
        displayName: userDisplayName,
        photoURL: userPhotoURL,
      }).then((res) => {
        if (res.ok) {
          lastV2SyncedJsonRef.current = snapshotJson;
          setV2DirtyFlag(uid, false);
          setV2SyncHealth({
            status: 'synced',
            lastSyncedAt: new Date().toISOString(),
            errorMessage: null,
            source: res.source,
          });
        }
      });
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [authReady, uid, emailVerified, userEmail, userDisplayName, userPhotoURL]);

  // Also sync normalized user_preferences table when configured & signed in
  useEffect(() => {
    const sb = supabase;
    if (!uid || !emailVerified || !sb || hydratedScopeRef.current !== uid || !v2CloudHydratedRef.current) return;
    const timer = window.setTimeout(() => {
      void sb
        .from('user_preferences')
        .upsert(
          {
            user_id: uid,
            theme: data.preferences.theme,
            timezone: data.preferences.timezone,
            primary_currency: data.preferences.primaryCurrency,
            working_hours_start: data.preferences.workingHoursStart,
            working_hours_end: data.preferences.workingHoursEnd,
            ai_permission_level: data.preferences.aiPermissionLevel,
            default_agent_id: data.preferences.defaultAgentId,
            sidebar_collapsed: data.preferences.sidebarCollapsed,
            priority_weights: data.preferences.priorityWeights,
            idea_evaluation_weights: data.preferences.ideaEvaluationWeights,
          },
          { onConflict: 'user_id' }
        )
        .then(undefined, () => {});
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [data.preferences, uid, emailVerified]);

  const queueSyncOp = useCallback(
    (entityType: string, entityId: string, action: SyncOperationRecord['action']) => {
      const isOnline = typeof navigator === 'undefined' || navigator.onLine;
      const op: SyncOperationRecord = {
        operationId: createId('sync'),
        entityType,
        entityId,
        action,
        timestamp: new Date().toISOString(),
        attempts: isOnline ? 1 : 0,
        status: isOnline ? 'synced' : 'pending',
      };
      setData((prev) => ({
        ...prev,
        syncQueue: [op, ...prev.syncQueue].slice(0, 200),
      }));
    },
    []
  );

  // Flush pending discrete sync ops when coming online
  useEffect(() => {
    const onOnline = () => {
      setData((prev) => ({
        ...prev,
        syncQueue: prev.syncQueue.map((op) =>
          op.status === 'pending'
            ? { ...op, status: 'synced', attempts: op.attempts + 1 }
            : op
        ),
      }));
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);

  const recordAuditLog = useCallback((entry: Omit<AuditLogEntry, 'id' | 'createdAt'>) => {
    const log: AuditLogEntry = {
      ...entry,
      id: createId('audit'),
      createdAt: new Date().toISOString(),
    };
    setData((prev) => ({
      ...prev,
      auditLogs: [log, ...prev.auditLogs].slice(0, 500),
    }));
  }, []);

  const pushNotification = useCallback(
    (notif: Omit<AppNotification, 'id' | 'read' | 'createdAt'>) => {
      const entry: AppNotification = {
        ...notif,
        id: createId('notif'),
        read: false,
        createdAt: new Date().toISOString(),
      };
      setData((prev) => ({
        ...prev,
        notifications: [entry, ...prev.notifications].slice(0, 100),
      }));
    },
    []
  );

  const markAllNotificationsRead = useCallback(() => {
    setData((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
  }, []);

  const dismissNotification = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      notifications: prev.notifications.filter((n) => n.id !== id),
    }));
  }, []);

  const updatePreferences = useCallback((patch: Partial<UserPreferences>) => {
    setData((prev) => ({
      ...prev,
      preferences: { ...prev.preferences, ...patch },
    }));
  }, []);

  const tutorialStorageKey = useMemo(
    () => `heimdal_tutorial_status_${uid ?? 'local'}`,
    [uid]
  );

  const persistTutorialLocal = useCallback(
    (patch: { completed?: boolean; dismissed?: boolean; step?: number }) => {
      try {
        const raw = localStorage.getItem(tutorialStorageKey);
        const current = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
        localStorage.setItem(
          tutorialStorageKey,
          JSON.stringify({ ...current, ...patch })
        );
      } catch {
        // Ignore storage quota errors
      }
    },
    [tutorialStorageKey]
  );

  // Auto-open interactive tutorial for new users who have neither completed nor dismissed it
  useEffect(() => {
    if (!authReady) return;
    let localCompleted = false;
    let localDismissed = false;
    let localStep = 0;
    try {
      const raw = localStorage.getItem(tutorialStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          completed?: boolean;
          dismissed?: boolean;
          step?: number;
        };
        localCompleted = Boolean(parsed.completed);
        localDismissed = Boolean(parsed.dismissed);
        if (typeof parsed.step === 'number') localStep = parsed.step;
      }
    } catch {
      // Ignore parse errors
    }

    const prefCompleted = Boolean(data.preferences.tutorialCompleted);
    const prefDismissed = Boolean(data.preferences.tutorialDismissed);

    if (prefCompleted || prefDismissed || localCompleted || localDismissed) {
      setTutorialOpen(false);
      return;
    }

    const resolvedStep =
      typeof data.preferences.tutorialStepIndex === 'number' && data.preferences.tutorialStepIndex > 0
        ? data.preferences.tutorialStepIndex
        : localStep;
    setTutorialStepIndexState(resolvedStep);
    setTutorialOpen(true);
  }, [
    authReady,
    tutorialStorageKey,
    data.preferences.tutorialCompleted,
    data.preferences.tutorialDismissed,
    data.preferences.tutorialStepIndex,
  ]);

  const setTutorialStepIndex = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, idx);
      setTutorialStepIndexState(clamped);
      persistTutorialLocal({ step: clamped });
      updatePreferences({ tutorialStepIndex: clamped });
    },
    [persistTutorialLocal, updatePreferences]
  );

  const startTutorial = useCallback(
    (stepIdx = 0) => {
      const clamped = Math.max(0, stepIdx);
      setTutorialStepIndexState(clamped);
      persistTutorialLocal({ dismissed: false, step: clamped });
      updatePreferences({ tutorialDismissed: false, tutorialStepIndex: clamped });
      setTutorialOpen(true);
    },
    [persistTutorialLocal, updatePreferences]
  );

  const completeTutorial = useCallback(() => {
    setTutorialOpen(false);
    persistTutorialLocal({ completed: true, dismissed: false, step: 0 });
    updatePreferences({
      tutorialCompleted: true,
      tutorialDismissed: false,
      tutorialStepIndex: 0,
    });
  }, [persistTutorialLocal, updatePreferences]);

  const dismissTutorial = useCallback(() => {
    setTutorialOpen(false);
    persistTutorialLocal({ dismissed: true });
    updatePreferences({ tutorialDismissed: true });
  }, [persistTutorialLocal, updatePreferences]);

  const resetTutorial = useCallback(() => {
    setTutorialStepIndexState(0);
    persistTutorialLocal({ completed: false, dismissed: false, step: 0 });
    updatePreferences({
      tutorialCompleted: false,
      tutorialDismissed: false,
      tutorialStepIndex: 0,
    });
    setTutorialOpen(true);
  }, [persistTutorialLocal, updatePreferences]);

  const setTheme = useCallback((theme: ThemeMode) => {
    setData((prev) => ({
      ...prev,
      preferences: { ...prev.preferences, theme },
    }));
  }, []);

  const setAIPermissionLevel = useCallback(
    (level: AIPermissionLevel) => {
      setData((prev) => ({
        ...prev,
        preferences: { ...prev.preferences, aiPermissionLevel: level },
      }));
      recordAuditLog({
        actor: 'user',
        action: 'ai_permission_changed',
        resourceType: 'preferences',
        permissionLevel: level,
        status: 'success',
        detail: `Changed AI permission ceiling to Level ${level}`,
      });
    },
    [recordAuditLog]
  );

  const recordRecentSearch = useCallback((query: string) => {
    const clean = query.trim();
    if (!clean) return;
    setData((prev) => ({
      ...prev,
      recentSearches: [clean, ...prev.recentSearches.filter((q) => q !== clean)].slice(0, 12),
    }));
  }, []);

  const clearRecentSearches = useCallback(() => {
    setData((prev) => ({ ...prev, recentSearches: [] }));
  }, []);

  const setTaskPriorityMeta = useCallback(
    (taskId: string, patch: Partial<TaskPriorityMeta>) => {
      setData((prev) => {
        const current = prev.taskPriorityMeta[taskId] ?? {
          taskId,
          urgency: 3,
          importance: 3,
          strategicRelevance: 3,
          estimatedMinutes: 30,
          dependencyIds: [],
        };
        return {
          ...prev,
          taskPriorityMeta: {
            ...prev.taskPriorityMeta,
            [taskId]: { ...current, ...patch, taskId },
          },
        };
      });
      queueSyncOp('task_priority', taskId, 'update');
    },
    [queueSyncOp]
  );

  const addFocusSession = useCallback(
    (session: Omit<FocusSessionRecord, 'id'>): FocusSessionRecord => {
      const entry: FocusSessionRecord = { ...session, id: createId('focus') };
      setData((prev) => ({
        ...prev,
        focusSessions: [entry, ...prev.focusSessions].slice(0, 250),
      }));
      queueSyncOp('focus_session', entry.id, 'create');
      return entry;
    },
    [queueSyncOp]
  );

  const saveBriefing = useCallback(
    (briefing: Omit<DailyBriefing, 'id'>): DailyBriefing => {
      const dateKey =
        briefing.dateKey || formatTimezoneDateKey(briefing.timezone || data.preferences.timezone);
      const entry: DailyBriefing = {
        ...briefing,
        dateKey,
        id: createId('briefing'),
      };
      setData((prev) => {
        // Idempotent by (dateKey, period)
        const existingIdx = prev.dailyBriefings.findIndex(
          (b) => b.dateKey === dateKey && b.period === entry.period
        );
        if (existingIdx >= 0) {
          const updated = [...prev.dailyBriefings];
          updated[existingIdx] = { ...entry, id: prev.dailyBriefings[existingIdx].id };
          return { ...prev, dailyBriefings: updated };
        }
        return {
          ...prev,
          dailyBriefings: [entry, ...prev.dailyBriefings].slice(0, 90),
        };
      });
      return entry;
    },
    [data.preferences.timezone]
  );

  const setRecommendationState = useCallback(
    (id: string, status: 'dismissed' | 'deferred' | 'converted') => {
      setData((prev) => ({
        ...prev,
        dismissedRecommendations: {
          ...prev.dismissedRecommendations,
          [id]: {
            id,
            status,
            untilIso:
              status === 'deferred'
                ? new Date(Date.now() + 24 * 3_600_000).toISOString()
                : undefined,
          },
        },
      }));
    },
    []
  );

  // Conversations
  const createConversation = useCallback(
    (agentId: AgentId = 'executive', title = 'New Intelligence Thread'): AIConversation => {
      const now = new Date().toISOString();
      const conv: AIConversation = {
        id: createId('conv'),
        title,
        agentId,
        providerId: 'gemini',
        modelId: 'gemini-4-hydrogen',
        attachedContext: [],
        excludedContextIds: [],
        messages: [],
        createdAt: now,
        updatedAt: now,
      };
      setData((prev) => ({
        ...prev,
        conversations: [conv, ...prev.conversations],
        activeConversationId: conv.id,
      }));
      return conv;
    },
    []
  );

  const setActiveConversation = useCallback((id: string) => {
    setData((prev) => ({ ...prev, activeConversationId: id }));
  }, []);

  const renameConversation = useCallback((id: string, title: string) => {
    const clean = title.trim();
    if (!clean) return;
    setData((prev) => ({
      ...prev,
      conversations: prev.conversations.map((c) =>
        c.id === id ? { ...c, title: clean, updatedAt: new Date().toISOString() } : c
      ),
    }));
  }, []);

  const deleteConversation = useCallback((id: string) => {
    setData((prev) => {
      const remaining = prev.conversations.filter((c) => c.id !== id);
      const nextList =
        remaining.length > 0
          ? remaining
          : [createInitialHeimdalV2Data().conversations[0]];
      const nextActive =
        prev.activeConversationId === id ? nextList[0].id : prev.activeConversationId;
      return {
        ...prev,
        conversations: nextList,
        activeConversationId: nextActive,
      };
    });
  }, []);

  const updateConversationMeta = useCallback((id: string, patch: Partial<AIConversation>) => {
    setData((prev) => ({
      ...prev,
      conversations: prev.conversations.map((c) =>
        c.id === id ? { ...c, ...patch, updatedAt: new Date().toISOString() } : c
      ),
    }));
  }, []);

  const appendMessageToConversation = useCallback(
    (
      convId: string,
      msg: Omit<AIChatMessage, 'id' | 'createdAt'> & { id?: string }
    ): string => {
      const msgId = msg.id || createId('msg');
      const full: AIChatMessage = {
        ...msg,
        id: msgId,
        createdAt: new Date().toISOString(),
      };
      setData((prev) => ({
        ...prev,
        conversations: prev.conversations.map((c) =>
          c.id === convId
            ? {
                ...c,
                messages: [...c.messages, full],
                updatedAt: new Date().toISOString(),
              }
            : c
        ),
      }));
      return msgId;
    },
    []
  );

  const updateMessageInConversation = useCallback(
    (convId: string, msgId: string, patch: Partial<AIChatMessage>) => {
      setData((prev) => ({
        ...prev,
        conversations: prev.conversations.map((c) =>
          c.id === convId
            ? {
                ...c,
                messages: c.messages.map((m) => (m.id === msgId ? { ...m, ...patch } : m)),
              }
            : c
        ),
      }));
    },
    []
  );

  const addMemoryItem = useCallback(
    (item: Omit<AIMemoryItem, 'id' | 'createdAt' | 'updatedAt'>): AIMemoryItem => {
      const now = new Date().toISOString();
      const entry: AIMemoryItem = {
        ...item,
        id: createId('mem'),
        createdAt: now,
        updatedAt: now,
      };
      setData((prev) => ({
        ...prev,
        memories: [entry, ...prev.memories],
      }));
      recordAuditLog({
        actor: 'user',
        action: 'ai_memory_created',
        resourceType: 'ai_memory',
        resourceId: entry.id,
        status: 'success',
        detail: `Saved memory "${entry.title}" (${entry.category})`,
      });
      return entry;
    },
    [recordAuditLog]
  );

  const updateMemoryItem = useCallback((id: string, patch: Partial<AIMemoryItem>) => {
    setData((prev) => ({
      ...prev,
      memories: prev.memories.map((m) =>
        m.id === id ? { ...m, ...patch, updatedAt: new Date().toISOString() } : m
      ),
    }));
  }, []);

  const deleteMemoryItem = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      memories: prev.memories.filter((m) => m.id !== id),
    }));
  }, []);

  const logAIUsage = useCallback((rec: Omit<AIUsageRecord, 'id' | 'createdAt'>) => {
    const entry: AIUsageRecord = {
      ...rec,
      id: createId('usage'),
      createdAt: new Date().toISOString(),
    };
    setData((prev) => ({
      ...prev,
      usageRecords: [entry, ...prev.usageRecords].slice(0, 500),
    }));
  }, []);

  // Capture, Notes, Knowledge Graph
  const addCaptureItem = useCallback(
    (input: {
      inputType: CaptureInputType;
      title?: string;
      rawContent: string;
      extractedText?: string;
      sourceUrl?: string;
      fileName?: string;
      mimeType?: string;
      sizeBytes?: number;
    }): CaptureItem => {
      const now = new Date().toISOString();
      const textForClassification = input.extractedText || input.rawContent || input.title || '';
      const cls = classifyCaptureHeuristic(textForClassification, input.inputType);
      const item: CaptureItem = {
        id: createId('cap'),
        inputType: input.inputType,
        title:
          input.title?.trim() ||
          input.fileName ||
          textForClassification.split('\n')[0]?.slice(0, 72) ||
          'Captured Item',
        rawContent: input.rawContent,
        extractedText: input.extractedText ?? input.rawContent,
        sourceUrl: input.sourceUrl,
        fileName: input.fileName,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        aiCategory: cls.category,
        aiConfidence: cls.confidence,
        needsClarification: cls.needsClarification,
        clarificationQuestion: cls.clarificationQuestion,
        suggestedTags: cls.tags,
        suggestedAction: cls.suggestedAction,
        status: 'suggested',
        createdAt: now,
        updatedAt: now,
      };
      setData((prev) => ({
        ...prev,
        captureItems: [item, ...prev.captureItems],
      }));
      queueSyncOp('capture_item', item.id, 'create');
      return item;
    },
    [queueSyncOp]
  );

  const updateCaptureItem = useCallback((id: string, patch: Partial<CaptureItem>) => {
    setData((prev) => ({
      ...prev,
      captureItems: prev.captureItems.map((c) =>
        c.id === id ? { ...c, ...patch, updatedAt: new Date().toISOString() } : c
      ),
    }));
  }, []);

  const deleteCaptureItem = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      captureItems: prev.captureItems.filter((c) => c.id !== id),
    }));
  }, []);

  const addNote = useCallback(
    (note: Omit<NoteRecord, 'id' | 'createdAt' | 'updatedAt'>): NoteRecord => {
      const now = new Date().toISOString();
      const entry: NoteRecord = { ...note, id: createId('note'), createdAt: now, updatedAt: now };
      setData((prev) => ({
        ...prev,
        notes: [entry, ...prev.notes],
        knowledgeNodes: [
          ...prev.knowledgeNodes,
          {
            id: `kn-${entry.id}`,
            entityType: 'note',
            label: entry.title,
            summary: entry.content.slice(0, 120),
            moduleRoute: 'knowledge',
            refId: entry.id,
          },
        ],
      }));
      queueSyncOp('note', entry.id, 'create');
      return entry;
    },
    [queueSyncOp]
  );

  const updateNote = useCallback((id: string, patch: Partial<NoteRecord>) => {
    setData((prev) => ({
      ...prev,
      notes: prev.notes.map((n) =>
        n.id === id ? { ...n, ...patch, updatedAt: new Date().toISOString() } : n
      ),
    }));
  }, []);

  const deleteNote = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      notes: prev.notes.filter((n) => n.id !== id),
    }));
  }, []);

  const addKnowledgeNode = useCallback((node: Omit<KnowledgeNode, 'id'>): KnowledgeNode => {
    const entry: KnowledgeNode = { ...node, id: createId('kn') };
    setData((prev) => ({
      ...prev,
      knowledgeNodes: [...prev.knowledgeNodes, entry],
    }));
    return entry;
  }, []);

  const addKnowledgeEdge = useCallback(
    (sourceId: string, targetId: string, relationship: string): KnowledgeEdge => {
      const edge: KnowledgeEdge = {
        id: createId('ke'),
        sourceId,
        targetId,
        relationship: relationship.trim() || 'related_to',
      };
      setData((prev) => ({
        ...prev,
        knowledgeEdges: [...prev.knowledgeEdges, edge],
      }));
      return edge;
    },
    []
  );

  const deleteKnowledgeEdge = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      knowledgeEdges: prev.knowledgeEdges.filter((e) => e.id !== id),
    }));
  }, []);

  // Calendar
  const addCalendarEvent = useCallback(
    (ev: Omit<CalendarEventItem, 'id'>) => {
      const event: CalendarEventItem = { ...ev, id: createId('cal') };
      let conflicts: CalendarEventItem[] = [];
      setData((prev) => {
        conflicts = detectCalendarConflicts(ev.startIso, ev.endIso, prev.calendarEvents);
        return {
          ...prev,
          calendarEvents: [...prev.calendarEvents, event].sort(
            (a, b) => new Date(a.startIso).getTime() - new Date(b.startIso).getTime()
          ),
        };
      });
      queueSyncOp('calendar_event', event.id, 'create');
      return { event, conflicts };
    },
    [queueSyncOp]
  );

  const updateCalendarEvent = useCallback((id: string, patch: Partial<CalendarEventItem>) => {
    setData((prev) => ({
      ...prev,
      calendarEvents: prev.calendarEvents.map((ev) => (ev.id === id ? { ...ev, ...patch } : ev)),
    }));
  }, []);

  const deleteCalendarEvent = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      calendarEvents: prev.calendarEvents.filter((ev) => ev.id !== id),
    }));
  }, []);

  const addScheduleProposal = useCallback(
    (proposal: Omit<AIScheduleProposal, 'id' | 'createdAt'>): AIScheduleProposal => {
      const entry: AIScheduleProposal = {
        ...proposal,
        id: createId('schedprop'),
        createdAt: new Date().toISOString(),
      };
      setData((prev) => ({
        ...prev,
        scheduleProposals: [entry, ...prev.scheduleProposals].slice(0, 20),
      }));
      return entry;
    },
    []
  );

  const approveScheduleProposal = useCallback((id: string) => {
    setData((prev) => {
      const prop = prev.scheduleProposals.find((p) => p.id === id);
      if (!prop || prop.status !== 'pending') return prev;
      const newEvents = prop.blocks.map((b) => ({
        ...b,
        id: createId('cal'),
        source: 'heimdal' as const,
      }));
      return {
        ...prev,
        calendarEvents: [...prev.calendarEvents, ...newEvents].sort(
          (a, b) => new Date(a.startIso).getTime() - new Date(b.startIso).getTime()
        ),
        scheduleProposals: prev.scheduleProposals.map((p) =>
          p.id === id ? { ...p, status: 'approved' } : p
        ),
      };
    });
  }, []);

  const dismissScheduleProposal = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      scheduleProposals: prev.scheduleProposals.map((p) =>
        p.id === id ? { ...p, status: 'dismissed' } : p
      ),
    }));
  }, []);

  // Venture Profiles
  const upsertVentureProfile = useCallback(
    (ventureId: string, patch: Partial<VentureExtendedProfile>) => {
      setData((prev) => {
        const current: VentureExtendedProfile = prev.ventureProfiles[ventureId] ?? {
          ventureId,
          industry: '',
          stage: 'Active',
          website: '',
          location: 'Nairobi, Kenya',
          currency: prev.preferences.primaryCurrency,
          targetMarket: '',
          productsServices: '',
          status: 'active',
          financialPeriods: [],
          teamMembers: [],
          risks: [],
          goals: [],
          meetings: [],
          strategicNotes: '',
        };
        return {
          ...prev,
          ventureProfiles: {
            ...prev.ventureProfiles,
            [ventureId]: { ...current, ...patch, ventureId },
          },
        };
      });
      queueSyncOp('venture_profile', ventureId, 'update');
    },
    [queueSyncOp]
  );

  // CRM
  const addCRMContact = useCallback(
    (contact: Omit<CRMContact, 'id' | 'createdAt' | 'updatedAt'>): CRMContact => {
      const now = new Date().toISOString();
      const entry: CRMContact = {
        ...contact,
        id: createId('crm'),
        createdAt: now,
        updatedAt: now,
      };
      setData((prev) => ({
        ...prev,
        crmContacts: [entry, ...prev.crmContacts],
        crmActivities: [
          {
            id: createId('act'),
            contactId: entry.id,
            type: 'stage_change',
            summary: `Added contact in stage "${entry.stage}"`,
            createdAt: now,
          },
          ...prev.crmActivities,
        ],
      }));
      queueSyncOp('crm_contact', entry.id, 'create');
      return entry;
    },
    [queueSyncOp]
  );

  const updateCRMContact = useCallback((id: string, patch: Partial<CRMContact>) => {
    const now = new Date().toISOString();
    setData((prev) => {
      const existing = prev.crmContacts.find((c) => c.id === id);
      const nextActivities =
        existing && patch.stage && patch.stage !== existing.stage
          ? [
              {
                id: createId('act'),
                contactId: id,
                type: 'stage_change' as const,
                summary: `Moved pipeline stage from "${existing.stage}" → "${patch.stage}"`,
                createdAt: now,
              },
              ...prev.crmActivities,
            ]
          : prev.crmActivities;
      return {
        ...prev,
        crmContacts: prev.crmContacts.map((c) =>
          c.id === id ? { ...c, ...patch, updatedAt: now } : c
        ),
        crmActivities: nextActivities,
      };
    });
  }, []);

  const deleteCRMContact = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      crmContacts: prev.crmContacts.filter((c) => c.id !== id),
    }));
  }, []);

  const logCRMActivity = useCallback((activity: Omit<CRMActivity, 'id' | 'createdAt'>) => {
    const now = new Date().toISOString();
    const entry: CRMActivity = { ...activity, id: createId('act'), createdAt: now };
    setData((prev) => ({
      ...prev,
      crmActivities: [entry, ...prev.crmActivities],
      crmContacts: prev.crmContacts.map((c) =>
        c.id === activity.contactId ? { ...c, lastContactedAt: now } : c
      ),
    }));
  }, []);

  const addCRMCommunication = useCallback((comm: Omit<CRMCommunication, 'id' | 'createdAt'>) => {
    const now = new Date().toISOString();
    const entry: CRMCommunication = { ...comm, id: createId('comm'), createdAt: now };
    setData((prev) => ({
      ...prev,
      crmCommunications: [entry, ...prev.crmCommunications],
    }));
  }, []);

  const updateCRMStages = useCallback((stages: string[]) => {
    const clean = stages.map((s) => s.trim()).filter(Boolean);
    if (clean.length === 0) return;
    setData((prev) => ({ ...prev, crmStages: clean }));
  }, []);

  // Finance
  const addFinancialAccount = useCallback(
    (acc: Omit<FinancialAccount, 'id'>): FinancialAccount => {
      const entry: FinancialAccount = { ...acc, id: createId('facc') };
      setData((prev) => ({
        ...prev,
        financialAccounts: [...prev.financialAccounts, entry],
      }));
      return entry;
    },
    []
  );

  const deleteFinancialAccount = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      financialAccounts: prev.financialAccounts.filter((a) => a.id !== id),
    }));
  }, []);

  const addTransaction = useCallback(
    (tx: Omit<FinanceTransaction, 'id' | 'createdAt' | 'amountKes'>): FinanceTransaction => {
      const amountKes = convertToKes(tx.amount, tx.currency);
      const entry: FinanceTransaction = {
        ...tx,
        amountKes,
        id: createId('tx'),
        createdAt: new Date().toISOString(),
      };
      setData((prev) => {
        const nextAccounts = prev.financialAccounts.map((acc) => {
          if (acc.id === tx.accountId) {
            const delta =
              tx.type === 'income' || tx.type === 'refund'
                ? tx.amount
                : -tx.amount;
            return { ...acc, balance: Math.round((acc.balance + delta) * 100) / 100 };
          }
          if (tx.type === 'transfer' && tx.targetAccountId && acc.id === tx.targetAccountId) {
            return { ...acc, balance: Math.round((acc.balance + tx.amount) * 100) / 100 };
          }
          return acc;
        });
        return {
          ...prev,
          financialAccounts: nextAccounts,
          transactions: [entry, ...prev.transactions],
        };
      });
      queueSyncOp('transaction', entry.id, 'create');
      return entry;
    },
    [queueSyncOp]
  );

  const updateTransaction = useCallback((id: string, patch: Partial<FinanceTransaction>) => {
    setData((prev) => ({
      ...prev,
      transactions: prev.transactions.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
  }, []);

  const deleteTransaction = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      transactions: prev.transactions.filter((t) => t.id !== id),
    }));
  }, []);

  const upsertBudget = useCallback((budget: Omit<FinanceBudget, 'id'>) => {
    setData((prev) => {
      const idx = prev.budgets.findIndex(
        (b) => b.category === budget.category && b.monthKey === budget.monthKey
      );
      if (idx >= 0) {
        const next = [...prev.budgets];
        next[idx] = { ...next[idx], ...budget };
        return { ...prev, budgets: next };
      }
      return { ...prev, budgets: [...prev.budgets, { ...budget, id: createId('bdg') }] };
    });
  }, []);

  const addFinancialGoal = useCallback((goal: Omit<FinanceGoal, 'id'>) => {
    setData((prev) => ({
      ...prev,
      financialGoals: [...prev.financialGoals, { ...goal, id: createId('fgoal') }],
    }));
  }, []);

  const updateFinancialGoal = useCallback((id: string, patch: Partial<FinanceGoal>) => {
    setData((prev) => ({
      ...prev,
      financialGoals: prev.financialGoals.map((g) => (g.id === id ? { ...g, ...patch } : g)),
    }));
  }, []);

  const addRecurringTransaction = useCallback((rec: Omit<RecurringTransaction, 'id'>) => {
    setData((prev) => ({
      ...prev,
      recurringTransactions: [...prev.recurringTransactions, { ...rec, id: createId('rtx') }],
    }));
  }, []);

  const deleteRecurringTransaction = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      recurringTransactions: prev.recurringTransactions.filter((r) => r.id !== id),
    }));
  }, []);

  // Opportunities
  const addOpportunity = useCallback(
    (opp: Omit<OpportunityRecord, 'id' | 'createdAt' | 'updatedAt'>): OpportunityRecord => {
      const now = new Date().toISOString();
      const entry: OpportunityRecord = {
        ...opp,
        id: createId('opp'),
        createdAt: now,
        updatedAt: now,
      };
      setData((prev) => ({ ...prev, opportunities: [entry, ...prev.opportunities] }));
      queueSyncOp('opportunity', entry.id, 'create');
      return entry;
    },
    [queueSyncOp]
  );

  const updateOpportunity = useCallback((id: string, patch: Partial<OpportunityRecord>) => {
    setData((prev) => ({
      ...prev,
      opportunities: prev.opportunities.map((o) =>
        o.id === id ? { ...o, ...patch, updatedAt: new Date().toISOString() } : o
      ),
    }));
  }, []);

  const deleteOpportunity = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      opportunities: prev.opportunities.filter((o) => o.id !== id),
    }));
  }, []);

  // Learning
  const addOnlineCourse = useCallback(
    (course: Omit<OnlineCourseRecord, 'id' | 'createdAt' | 'updatedAt'>): OnlineCourseRecord => {
      const now = new Date().toISOString();
      const totalLessons = Math.max(0, Math.round(course.totalLessons || 0));
      const completedLessons = Math.max(
        0,
        totalLessons > 0 ? Math.min(totalLessons, Math.round(course.completedLessons || 0)) : Math.round(course.completedLessons || 0)
      );
      const inferredStatus: OnlineCourseRecord['status'] =
        course.status ??
        (totalLessons > 0 && completedLessons >= totalLessons
          ? 'completed'
          : completedLessons > 0
          ? 'in_progress'
          : 'not_started');

      const entry: OnlineCourseRecord = {
        ...course,
        id: createId('ocrs'),
        totalLessons,
        completedLessons,
        hoursSpent: Math.max(0, Math.round((course.hoursSpent || 0) * 100) / 100),
        status: inferredStatus,
        modules: Array.isArray(course.modules) ? course.modules : [],
        createdAt: now,
        updatedAt: now,
      };
      setData((prev) => ({ ...prev, onlineCourses: [entry, ...prev.onlineCourses] }));
      queueSyncOp('online_course', entry.id, 'create');
      return entry;
    },
    [queueSyncOp]
  );

  const updateOnlineCourse = useCallback((id: string, patch: Partial<OnlineCourseRecord>) => {
    setData((prev) => ({
      ...prev,
      onlineCourses: prev.onlineCourses.map((c) => {
        if (c.id !== id) return c;
        const nextTotal =
          patch.totalLessons !== undefined ? Math.max(0, Math.round(patch.totalLessons)) : c.totalLessons;
        const rawCompleted =
          patch.completedLessons !== undefined ? Math.max(0, Math.round(patch.completedLessons)) : c.completedLessons;
        const nextCompleted = nextTotal > 0 ? Math.min(nextTotal, rawCompleted) : rawCompleted;
        return {
          ...c,
          ...patch,
          totalLessons: nextTotal,
          completedLessons: nextCompleted,
          hoursSpent:
            patch.hoursSpent !== undefined
              ? Math.max(0, Math.round(patch.hoursSpent * 100) / 100)
              : c.hoursSpent,
          updatedAt: new Date().toISOString(),
        };
      }),
    }));
  }, []);

  const deleteOnlineCourse = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      onlineCourses: prev.onlineCourses.filter((c) => c.id !== id),
    }));
  }, []);

  const addOnlineCourseModule = useCallback(
    (courseId: string, title: string, durationMins?: number) => {
      const trimmed = title.trim();
      if (!trimmed) return;
      const newMod: CourseModuleItem = {
        id: createId('cmod'),
        title: trimmed,
        completed: false,
        ...(durationMins && durationMins > 0 ? { durationMins: Math.round(durationMins) } : {}),
      };
      setData((prev) => ({
        ...prev,
        onlineCourses: prev.onlineCourses.map((c) =>
          c.id === courseId
            ? {
                ...c,
                modules: [...c.modules, newMod],
                updatedAt: new Date().toISOString(),
              }
            : c
        ),
      }));
    },
    []
  );

  const toggleOnlineCourseModule = useCallback((courseId: string, moduleId: string) => {
    setData((prev) => ({
      ...prev,
      onlineCourses: prev.onlineCourses.map((c) => {
        if (c.id !== courseId) return c;
        const nextModules = c.modules.map((m) =>
          m.id === moduleId ? { ...m, completed: !m.completed } : m
        );
        const doneCount = nextModules.filter((m) => m.completed).length;
        const allDone = nextModules.length > 0 && doneCount === nextModules.length;
        const syncLessons =
          c.totalLessons === c.modules.length || c.totalLessons === 0
            ? {
                completedLessons: doneCount,
                totalLessons: nextModules.length,
              }
            : {};
        const nextStatus: OnlineCourseRecord['status'] = allDone
          ? 'completed'
          : doneCount > 0 && c.status === 'not_started'
          ? 'in_progress'
          : c.status;
        return {
          ...c,
          ...syncLessons,
          modules: nextModules,
          status: nextStatus,
          updatedAt: new Date().toISOString(),
        };
      }),
    }));
  }, []);

  const deleteOnlineCourseModule = useCallback((courseId: string, moduleId: string) => {
    setData((prev) => ({
      ...prev,
      onlineCourses: prev.onlineCourses.map((c) =>
        c.id === courseId
          ? {
              ...c,
              modules: c.modules.filter((m) => m.id !== moduleId),
              updatedAt: new Date().toISOString(),
            }
          : c
      ),
    }));
  }, []);

  const incrementCourseProgress = useCallback((courseId: string, deltaLessons: number) => {
    setData((prev) => ({
      ...prev,
      onlineCourses: prev.onlineCourses.map((c) => {
        if (c.id !== courseId) return c;
        const rawNext = Math.max(0, c.completedLessons + deltaLessons);
        const nextCompleted = c.totalLessons > 0 ? Math.min(c.totalLessons, rawNext) : rawNext;
        let nextStatus = c.status;
        if (c.totalLessons > 0 && nextCompleted >= c.totalLessons) {
          nextStatus = 'completed';
        } else if (nextCompleted > 0 && (c.status === 'not_started' || c.status === 'completed')) {
          nextStatus = 'in_progress';
        } else if (nextCompleted === 0 && c.status !== 'paused') {
          nextStatus = 'not_started';
        }
        return {
          ...c,
          completedLessons: nextCompleted,
          status: nextStatus,
          updatedAt: new Date().toISOString(),
        };
      }),
    }));
  }, []);

  const logCourseStudyTime = useCallback((courseId: string, minutes: number) => {
    if (!Number.isFinite(minutes) || minutes <= 0) return;
    setData((prev) => ({
      ...prev,
      onlineCourses: prev.onlineCourses.map((c) => {
        if (c.id !== courseId) return c;
        const addedHours = minutes / 60;
        return {
          ...c,
          hoursSpent: Math.round((c.hoursSpent + addedHours) * 100) / 100,
          status: c.status === 'not_started' ? 'in_progress' : c.status,
          updatedAt: new Date().toISOString(),
        };
      }),
    }));
  }, []);

  const addLearningResource = useCallback(
    (res: Omit<LearningResourceRecord, 'id' | 'createdAt'>): LearningResourceRecord => {
      const entry: LearningResourceRecord = {
        ...res,
        id: createId('lres'),
        createdAt: new Date().toISOString(),
      };
      setData((prev) => ({ ...prev, learningResources: [entry, ...prev.learningResources] }));
      return entry;
    },
    []
  );

  const deleteLearningResource = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      learningResources: prev.learningResources.filter((r) => r.id !== id),
    }));
  }, []);

  const addFlashcards = useCallback(
    (
      cards: Omit<
        FlashcardItem,
        'id' | 'easeFactor' | 'intervalDays' | 'repetitions' | 'nextReviewAt'
      >[]
    ) => {
      const nowIso = new Date().toISOString();
      const entries: FlashcardItem[] = cards.map((c) => ({
        ...c,
        id: createId('fc'),
        easeFactor: 2.5,
        intervalDays: 0,
        repetitions: 0,
        nextReviewAt: nowIso,
      }));
      setData((prev) => ({ ...prev, flashcards: [...entries, ...prev.flashcards] }));
    },
    []
  );

  const reviewFlashcard = useCallback((id: string, quality: 0 | 1 | 2 | 3 | 4 | 5) => {
    setData((prev) => ({
      ...prev,
      flashcards: prev.flashcards.map((card) => {
        if (card.id !== id) return card;
        const sm2 = computeSm2NextReview(card, quality);
        return { ...card, ...sm2 };
      }),
    }));
  }, []);

  const deleteFlashcard = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      flashcards: prev.flashcards.filter((c) => c.id !== id),
    }));
  }, []);

  const addQuiz = useCallback((quiz: Omit<QuizRecord, 'id' | 'createdAt'>): QuizRecord => {
    const entry: QuizRecord = {
      ...quiz,
      id: createId('quiz'),
      createdAt: new Date().toISOString(),
    };
    setData((prev) => ({ ...prev, quizzes: [entry, ...prev.quizzes] }));
    return entry;
  }, []);

  const recordQuizAttempt = useCallback(
    (quizId: string, scorePct: number, weakTopics: string[]) => {
      setData((prev) => ({
        ...prev,
        quizzes: prev.quizzes.map((q) =>
          q.id === quizId ? { ...q, lastScorePct: scorePct, weakTopics } : q
        ),
      }));
    },
    []
  );

  // Wellness
  const awardAchievementPoints = useCallback(
    (entry: Omit<AchievementPointEntry, 'id' | 'createdAt'>): AchievementPointEntry | null => {
      if (entry.points <= 0) return null;
      const created: AchievementPointEntry = {
        ...entry,
        id: createId('achpts'),
        createdAt: new Date().toISOString(),
      };
      setData((prev) => {
        if (
          entry.sourceKey &&
          prev.achievementPointsLog.some((existing) => existing.sourceKey === entry.sourceKey)
        ) {
          return prev;
        }
        return {
          ...prev,
          achievementPointsLog: [created, ...prev.achievementPointsLog].slice(0, 500),
        };
      });
      return created;
    },
    []
  );

  const recordLiftProgress = useCallback(
    (
      entry: Omit<LiftProgressEntry, 'id' | 'recordedAt' | 'deltaKg' | 'isPr'> & {
        recordedAt?: string;
        deltaKg?: number;
        isPr?: boolean;
        awardPoints?: boolean;
      }
    ): LiftProgressEntry => {
      const createdAt = entry.recordedAt ?? new Date().toISOString();
      const targetName = entry.exerciseName.trim();
      let createdEntry: LiftProgressEntry = {
        id: createId('liftp'),
        liftId: entry.liftId,
        exerciseName: targetName,
        weightKg: entry.weightKg,
        sets: entry.sets,
        reps: entry.reps,
        deltaKg: entry.deltaKg ?? 0,
        isPr: entry.isPr ?? false,
        note: entry.note,
        recordedAt: createdAt,
      };

      setData((prev) => {
        const matching = prev.liftProgressHistory.filter(
          (item) => item.exerciseName.trim().toLowerCase() === targetName.toLowerCase()
        );
        const latest = matching[matching.length - 1];
        const prevMax = matching.reduce((m, item) => Math.max(m, item.weightKg), 0);
        const deltaKg =
          entry.deltaKg !== undefined
            ? entry.deltaKg
            : latest
            ? Math.round((entry.weightKg - latest.weightKg) * 10) / 10
            : 0;
        const isPr =
          entry.isPr !== undefined
            ? entry.isPr
            : matching.length > 0 && entry.weightKg > prevMax;

        createdEntry = {
          ...createdEntry,
          deltaKg,
          isPr,
        };

        let nextPoints = prev.achievementPointsLog;
        if (entry.awardPoints !== false) {
          let pts = 0;
          let title = '';
          if (matching.length === 0) {
            pts = 15;
            title = `Started Strength Tracking: ${targetName} (${entry.weightKg} kg)`;
          } else if (isPr) {
            pts = 35;
            title = `New Lift PR: ${targetName} (${entry.weightKg} kg)`;
          } else if (deltaKg > 0) {
            pts = 20;
            title = `Strength Gain: ${targetName} (+${deltaKg} kg to ${entry.weightKg} kg)`;
          }
          if (pts > 0) {
            nextPoints = [
              {
                id: createId('achpts'),
                category: 'lift' as const,
                title,
                points: pts,
                detail: `${entry.sets}×${entry.reps} logged`,
                createdAt,
              },
              ...prev.achievementPointsLog,
            ].slice(0, 500);
          }
        }

        return {
          ...prev,
          liftProgressHistory: [...prev.liftProgressHistory, createdEntry].slice(-500),
          achievementPointsLog: nextPoints,
        };
      });

      return createdEntry;
    },
    []
  );

  const saveLapTimerSession = useCallback(
    (
      session: Omit<LapTimerSession, 'id' | 'performedAt'> & { performedAt?: string }
    ): LapTimerSession => {
      const performedAt = session.performedAt ?? new Date().toISOString();
      const entry: LapTimerSession = {
        ...session,
        id: createId('lapsess'),
        performedAt,
      };
      setData((prev) => ({
        ...prev,
        lapTimerSessions: [entry, ...prev.lapTimerSessions].slice(0, 200),
        achievementPointsLog: [
          {
            id: createId('achpts'),
            category: 'lap_timer' as const,
            title: `Completed Lap Session: ${entry.label}`,
            points: 25,
            detail: `${entry.laps.length} lap${entry.laps.length === 1 ? '' : 's'} recorded`,
            createdAt: performedAt,
          },
          ...prev.achievementPointsLog,
        ].slice(0, 500),
      }));
      return entry;
    },
    []
  );

  const deleteLapTimerSession = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      lapTimerSessions: prev.lapTimerSessions.filter((s) => s.id !== id),
    }));
  }, []);

  const updateHydrationConfig = useCallback((patch: Partial<HydrationConfig>) => {
    setData((prev) => ({
      ...prev,
      hydrationConfig: {
        ...prev.hydrationConfig,
        ...patch,
      },
    }));
  }, []);

  const addExercise = useCallback((ex: Omit<ExerciseDefinition, 'id'>) => {
    setData((prev) => ({
      ...prev,
      exercises: [...prev.exercises, { ...ex, id: createId('ex'), isCustom: true }],
    }));
  }, []);

  const addWorkoutProgram = useCallback((prog: Omit<WorkoutProgram, 'id'>) => {
    setData((prev) => ({
      ...prev,
      workoutPrograms: [...prev.workoutPrograms, { ...prog, id: createId('wprog') }],
    }));
  }, []);

  const addWorkoutSession = useCallback(
    (session: Omit<WorkoutSessionRecord, 'id'>): WorkoutSessionRecord => {
      const entry: WorkoutSessionRecord = { ...session, id: createId('wo') };
      const prCount = entry.sets.filter((s) => s.isPr).length;
      const pts = 25 + prCount * 25;
      setData((prev) => ({
        ...prev,
        workouts: [entry, ...prev.workouts],
        achievementPointsLog: [
          {
            id: createId('achpts'),
            category: 'workout' as const,
            title: `Workout Logged: ${entry.title}`,
            points: pts,
            detail: `${entry.totalVolumeKg.toLocaleString()} kg volume${prCount > 0 ? ` · ${prCount} PR bonus` : ''}`,
            createdAt: entry.performedAt,
          },
          ...prev.achievementPointsLog,
        ].slice(0, 500),
      }));
      queueSyncOp('workout', entry.id, 'create');
      return entry;
    },
    [queueSyncOp]
  );

  const addBodyMeasurement = useCallback((m: Omit<BodyMeasurement, 'id'>) => {
    const nowIso = new Date().toISOString();
    setData((prev) => ({
      ...prev,
      bodyMeasurements: [{ ...m, id: createId('body') }, ...prev.bodyMeasurements],
      achievementPointsLog: [
        {
          id: createId('achpts'),
          category: 'body_weight' as const,
          title: `Body Weight Logged: ${m.weightKg.toFixed(1)} kg`,
          points: 15,
          detail: m.bodyFatPct ? `${m.bodyFatPct}% body fat` : m.date,
          createdAt: nowIso,
        },
        ...prev.achievementPointsLog,
      ].slice(0, 500),
    }));
  }, []);

  const addNutritionEntry = useCallback((n: Omit<NutritionEntry, 'id'>) => {
    const nowIso = new Date().toISOString();
    setData((prev) => {
      const entry: NutritionEntry = { ...n, id: createId('nutr') };
      const nextEntries = [entry, ...prev.nutritionEntries];
      let nextPoints = prev.achievementPointsLog;

      if (n.waterMl > 0) {
        nextPoints = [
          {
            id: createId('achpts'),
            category: 'hydration',
            title: `Hydration Logged: +${n.waterMl} ml`,
            points: 10,
            detail: n.foodName,
            createdAt: nowIso,
          },
          ...nextPoints,
        ];

        const dailyTotalWater = nextEntries
          .filter((item) => item.date === n.date)
          .reduce((sum, item) => sum + Math.max(0, item.waterMl || 0), 0);
        const target = Math.max(500, prev.hydrationConfig.dailyTargetMl || 3000);
        const goalSourceKey = `hydration-goal-${n.date}`;
        if (
          dailyTotalWater >= target &&
          !nextPoints.some((p) => p.sourceKey === goalSourceKey)
        ) {
          nextPoints = [
            {
              id: createId('achpts'),
              category: 'hydration',
              title: `Daily Water Goal Completed (${target} ml)`,
              points: 40,
              detail: `${dailyTotalWater} ml hydrated on ${n.date}`,
              sourceKey: goalSourceKey,
              createdAt: nowIso,
            },
            ...nextPoints,
          ];
        }
      }

      return {
        ...prev,
        nutritionEntries: nextEntries,
        achievementPointsLog: nextPoints.slice(0, 500),
      };
    });
  }, []);

  const deleteNutritionEntry = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      nutritionEntries: prev.nutritionEntries.filter((n) => n.id !== id),
    }));
  }, []);

  const addSleepLog = useCallback((s: Omit<SleepRecoveryLog, 'id'>) => {
    const nowIso = new Date().toISOString();
    setData((prev) => ({
      ...prev,
      sleepLogs: [{ ...s, id: createId('sleep') }, ...prev.sleepLogs],
      achievementPointsLog: [
        {
          id: createId('achpts'),
          category: 'sleep' as const,
          title: `Recovery Logged: ${s.hoursSlept}h (${s.qualityScore}/10)`,
          points: 10,
          detail: s.date,
          createdAt: nowIso,
        },
        ...prev.achievementPointsLog,
      ].slice(0, 500),
    }));
  }, []);

  // Growth
  const addGoal = useCallback((g: Omit<GoalRecord, 'id' | 'createdAt'>): GoalRecord => {
    const entry: GoalRecord = { ...g, id: createId('goal'), createdAt: new Date().toISOString() };
    setData((prev) => ({ ...prev, goals: [entry, ...prev.goals] }));
    return entry;
  }, []);

  const updateGoal = useCallback((id: string, patch: Partial<GoalRecord>) => {
    setData((prev) => ({
      ...prev,
      goals: prev.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)),
    }));
  }, []);

  const deleteGoal = useCallback((id: string) => {
    setData((prev) => ({ ...prev, goals: prev.goals.filter((g) => g.id !== id) }));
  }, []);

  const addSkill = useCallback((s: Omit<SkillRecord, 'id'>) => {
    setData((prev) => ({ ...prev, skills: [{ ...s, id: createId('skill') }, ...prev.skills] }));
  }, []);

  const updateSkill = useCallback((id: string, patch: Partial<SkillRecord>) => {
    setData((prev) => ({
      ...prev,
      skills: prev.skills.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  }, []);

  const addPeriodicReview = useCallback((r: Omit<PeriodicReviewRecord, 'id' | 'createdAt'>) => {
    setData((prev) => ({
      ...prev,
      periodicReviews: [
        { ...r, id: createId('rev'), createdAt: new Date().toISOString() },
        ...prev.periodicReviews,
      ],
    }));
  }, []);

  // Automations & Sync
  const addAutomationWorkflow = useCallback(
    (wf: Omit<AutomationWorkflow, 'id' | 'runCount'>): AutomationWorkflow => {
      const entry: AutomationWorkflow = { ...wf, id: createId('wf'), runCount: 0 };
      setData((prev) => ({
        ...prev,
        automationWorkflows: [entry, ...prev.automationWorkflows],
      }));
      return entry;
    },
    []
  );

  const updateAutomationWorkflow = useCallback(
    (id: string, patch: Partial<AutomationWorkflow>) => {
      setData((prev) => ({
        ...prev,
        automationWorkflows: prev.automationWorkflows.map((w) =>
          w.id === id ? { ...w, ...patch } : w
        ),
      }));
    },
    []
  );

  const deleteAutomationWorkflow = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      automationWorkflows: prev.automationWorkflows.filter((w) => w.id !== id),
    }));
  }, []);

  const triggerAutomationEvent = useCallback(
    async (
      eventName: AutomationWorkflow['triggerEvent'],
      detail = ''
    ): Promise<number> => {
      const matching = data.automationWorkflows.filter(
        (w) => w.enabled && w.triggerEvent === eventName
      );
      if (matching.length === 0) return 0;

      const now = new Date();
      let executed = 0;

      for (const wf of matching) {
        // Duplicate / recursion safeguard (prevent re-trigger within 5s with identical detail)
        const idempotencyKey = `${wf.id}:${eventName}:${detail.slice(0, 60)}`;
        const recentDup = data.automationExecutions.find(
          (ex) =>
            ex.idempotencyKey === idempotencyKey &&
            now.getTime() - new Date(ex.executedAt).getTime() < 5000
        );
        if (recentDup) {
          const skipLog: AutomationExecutionRecord = {
            id: createId('aexec'),
            workflowId: wf.id,
            workflowName: wf.name,
            triggerEvent: eventName,
            idempotencyKey,
            status: 'skipped_duplicate',
            detail: 'Skipped duplicate trigger inside 5s recursion guard.',
            executedAt: now.toISOString(),
          };
          setData((prev) => ({
            ...prev,
            automationExecutions: [skipLog, ...prev.automationExecutions].slice(0, 200),
          }));
          continue;
        }

        let status: AutomationExecutionRecord['status'] = 'succeeded';
        let execDetail = detail || `Executed ${wf.actionType}`;

        if (wf.actionType === 'trigger_n8n') {
          try {
            const resp = await authorizedAgentFetch('/api/integrations/n8n/trigger', {
              method: 'POST',
              body: JSON.stringify({
                workflowId: wf.id,
                webhookUrl: wf.n8nWebhookUrl,
                event: eventName,
                payload: { detail, timestamp: now.toISOString() },
              }),
            });
            const body = (await resp.json().catch(() => ({}))) as { error?: string; ok?: boolean; statusText?: string };
            if (!resp.ok || !body.ok) {
              status = 'failed';
              execDetail = body.error || `HTTP ${resp.status}`;
            } else {
              execDetail = body.statusText || 'Dispatched to n8n webhook';
            }
          } catch (err) {
            status = 'failed';
            execDetail = err instanceof Error ? err.message : 'Network error calling n8n proxy';
          }
        } else if (wf.actionType === 'create_notification') {
          pushNotification({
            title: `Automation: ${wf.name}`,
            message: wf.actionConfig.message || detail || `Triggered by ${eventName}`,
            category: 'automation',
            severity: 'info',
            route: 'automations',
          });
        }

        const rec: AutomationExecutionRecord = {
          id: createId('aexec'),
          workflowId: wf.id,
          workflowName: wf.name,
          triggerEvent: eventName,
          idempotencyKey,
          status,
          detail: execDetail,
          executedAt: now.toISOString(),
        };
        setData((prev) => ({
          ...prev,
          automationExecutions: [rec, ...prev.automationExecutions].slice(0, 200),
          automationWorkflows: prev.automationWorkflows.map((w) =>
            w.id === wf.id
              ? { ...w, runCount: w.runCount + 1, lastRunAt: now.toISOString() }
              : w
          ),
        }));
        executed += 1;
      }

      return executed;
    },
    [data.automationWorkflows, data.automationExecutions, pushNotification]
  );

  const resolveSyncConflict = useCallback((id: string, choice: 'local' | 'remote') => {
    setData((prev) => ({
      ...prev,
      syncConflicts: prev.syncConflicts.map((c) =>
        c.id === id ? { ...c, resolved: choice } : c
      ),
    }));
  }, []);

  const clearCompletedSyncOps = useCallback(() => {
    setData((prev) => ({
      ...prev,
      syncQueue: prev.syncQueue.filter((op) => op.status !== 'synced'),
    }));
  }, []);

  const exportAllV2Json = useCallback(() => JSON.stringify(data, null, 2), [data]);

  const importAllV2Data = useCallback(
    (incoming: unknown) => {
      const normalized = normalizeHeimdalV2Data(incoming);
      hydratedScopeRef.current = uid;
      setData(normalized);
      saveLocalV2Snapshot(uid, normalized, {
        updatedAtIso: new Date().toISOString(),
        markDirty: true,
      });
    },
    [setData, uid]
  );

  // Unlimited Agent System Builder (Custom Modules, Custom Tools, Custom Widgets)
  const addCustomModule = useCallback(
    (
      mod: Omit<CustomSystemModule, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
    ): CustomSystemModule => {
      const now = new Date().toISOString();
      const safeSlug =
        mod.slug
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, '-')
          .replace(/^-+|-+$/g, '') || `module-${Date.now()}`;
      const entry: CustomSystemModule = {
        ...mod,
        id: mod.id || createId('cmod'),
        slug: safeSlug,
        createdAt: now,
        updatedAt: now,
      };
      setData((prev) => ({
        ...prev,
        customModules: [entry, ...prev.customModules.filter((m) => m.id !== entry.id)],
      }));
      if (uid) {
        void syncServerCustomModule(entry).catch(() => {});
      }
      recordAuditLog({
        actor: 'agent',
        action: 'custom_module_created',
        resourceType: 'custom_module',
        resourceId: entry.id,
        status: 'success',
        detail: `Designed & built module "${entry.name}" (${entry.fields.length} fields · ${entry.layout})`,
      });
      return entry;
    },
    [recordAuditLog, uid]
  );

  const updateCustomModule = useCallback(
    (id: string, patch: Partial<CustomSystemModule>) => {
      const now = new Date().toISOString();
      let updatedModule: CustomSystemModule | null = null;
      setData((prev) => ({
        ...prev,
        customModules: prev.customModules.map((m) => {
          if (m.id !== id) return m;
          updatedModule = { ...m, ...patch, updatedAt: now };
          return updatedModule;
        }),
      }));
      if (uid && updatedModule) {
        void syncServerCustomModule(updatedModule).catch(() => {});
      }
    },
    [uid]
  );

  const deleteCustomModule = useCallback(
    (id: string) => {
      setData((prev) => ({
        ...prev,
        customModules: prev.customModules.filter((m) => m.id !== id),
      }));
      if (uid) {
        void authorizedAgentFetch(`/api/agent-os/modules/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        }).catch(() => {});
      }
    },
    [uid]
  );

  const addCustomModuleRecord = useCallback(
    (moduleId: string, record: Record<string, unknown>) => {
      const now = new Date().toISOString();
      const recWithId = {
        id: typeof record.id === 'string' && record.id ? record.id : createId('crec'),
        createdAt: now,
        ...record,
      };
      let updatedModule: CustomSystemModule | null = null;
      setData((prev) => ({
        ...prev,
        customModules: prev.customModules.map((m) => {
          if (m.id !== moduleId) return m;
          updatedModule = {
            ...m,
            records: [recWithId, ...m.records],
            updatedAt: now,
          };
          return updatedModule;
        }),
      }));
      if (uid && updatedModule) {
        void syncServerCustomModule(updatedModule).catch(() => {});
      }
    },
    [uid]
  );

  const updateCustomModuleRecord = useCallback(
    (moduleId: string, recordId: string, patch: Record<string, unknown>) => {
      const now = new Date().toISOString();
      let updatedModule: CustomSystemModule | null = null;
      setData((prev) => ({
        ...prev,
        customModules: prev.customModules.map((m) => {
          if (m.id !== moduleId) return m;
          updatedModule = {
            ...m,
            records: m.records.map((r) =>
              String(r.id) === recordId ? { ...r, ...patch, updatedAt: now } : r
            ),
            updatedAt: now,
          };
          return updatedModule;
        }),
      }));
      if (uid && updatedModule) {
        void syncServerCustomModule(updatedModule).catch(() => {});
      }
    },
    [uid]
  );

  const deleteCustomModuleRecord = useCallback(
    (moduleId: string, recordId: string) => {
      const now = new Date().toISOString();
      let updatedModule: CustomSystemModule | null = null;
      setData((prev) => ({
        ...prev,
        customModules: prev.customModules.map((m) => {
          if (m.id !== moduleId) return m;
          updatedModule = {
            ...m,
            records: m.records.filter((r) => String(r.id) !== recordId),
            updatedAt: now,
          };
          return updatedModule;
        }),
      }));
      if (uid && updatedModule) {
        void syncServerCustomModule(updatedModule).catch(() => {});
      }
    },
    [uid]
  );

  const addCustomTool = useCallback(
    (tool: Omit<CustomAgentTool, 'id' | 'createdAt'>): CustomAgentTool => {
      const safeName =
        tool.name
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_]+/g, '_')
          .replace(/^_+|_+$/g, '') || `custom_tool_${Date.now()}`;
      const entry: CustomAgentTool = {
        ...tool,
        name: safeName,
        id: createId('ctool'),
        createdAt: new Date().toISOString(),
      };
      setData((prev) => ({
        ...prev,
        customTools: [entry, ...prev.customTools],
      }));
      if (uid) {
        void syncServerCustomTool({
          name: entry.name,
          description: entry.description,
          parametersSchema: entry.parametersSchema,
          actionType: entry.actionType,
          targetModuleSlug: entry.targetModuleSlug,
        }).catch(() => {});
      }
      recordAuditLog({
        actor: 'agent',
        action: 'custom_tool_published',
        resourceType: 'custom_tool',
        resourceId: entry.id,
        status: 'success',
        detail: `Published custom tool "${entry.name}" (${entry.actionType})`,
      });
      return entry;
    },
    [recordAuditLog, uid]
  );

  const deleteCustomTool = useCallback(
    (id: string) => {
      setData((prev) => ({
        ...prev,
        customTools: prev.customTools.filter((t) => t.id !== id),
      }));
      if (uid) {
        void authorizedAgentFetch(`/api/agent-os/tools/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        }).catch(() => {});
      }
    },
    [uid]
  );

  const addCustomWidget = useCallback(
    (
      widget: Omit<CustomDashboardWidget, 'id' | 'createdAt' | 'updatedAt'>
    ): CustomDashboardWidget => {
      const now = new Date().toISOString();
      const entry: CustomDashboardWidget = {
        ...widget,
        id: createId('cwid'),
        createdAt: now,
        updatedAt: now,
      };
      setData((prev) => ({
        ...prev,
        customWidgets: [entry, ...prev.customWidgets],
      }));
      return entry;
    },
    []
  );

  const updateCustomWidget = useCallback(
    (id: string, patch: Partial<CustomDashboardWidget>) => {
      const now = new Date().toISOString();
      setData((prev) => ({
        ...prev,
        customWidgets: prev.customWidgets.map((w) =>
          w.id === id ? { ...w, ...patch, updatedAt: now } : w
        ),
      }));
    },
    []
  );

  const deleteCustomWidget = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      customWidgets: prev.customWidgets.filter((w) => w.id !== id),
    }));
  }, []);

  const forceSyncV2Now = useCallback(async (): Promise<boolean> => {
    if (!supabase || !uid || !emailVerified) return false;
    setV2SyncHealth((prev) => ({ ...prev, status: 'syncing', errorMessage: null }));
    const snapshot = dataRef.current;
    const res = await upsertRemoteV2Snapshot(uid, snapshot, new Date().toISOString(), {
      email: userEmail,
      displayName: userDisplayName,
      photoURL: userPhotoURL,
    });
    if (res.ok) {
      lastV2SyncedJsonRef.current = JSON.stringify(snapshot);
      v2CloudHydratedRef.current = true;
      setV2DirtyFlag(uid, false);
      setV2SyncHealth({
        status: 'synced',
        lastSyncedAt: new Date().toISOString(),
        errorMessage: null,
        source: res.source,
      });
      return true;
    }
    setV2SyncHealth((prev) => ({
      ...prev,
      status: 'error',
      errorMessage: res.errorMessage ?? 'Manual V2 sync failed.',
    }));
    return false;
  }, [emailVerified, uid, userDisplayName, userEmail, userPhotoURL]);

  const value = useMemo<HeimdalV2ContextValue>(
    () => ({
      data,
      quickCaptureOpen,
      setQuickCaptureOpen,
      tutorialOpen,
      setTutorialOpen,
      tutorialStepIndex,
      setTutorialStepIndex,
      startTutorial,
      completeTutorial,
      dismissTutorial,
      resetTutorial,
      updatePreferences,
      setTheme,
      setAIPermissionLevel,
      recordAuditLog,
      pushNotification,
      markAllNotificationsRead,
      dismissNotification,
      recordRecentSearch,
      clearRecentSearches,
      setTaskPriorityMeta,
      addFocusSession,
      saveBriefing,
      setRecommendationState,
      createConversation,
      setActiveConversation,
      renameConversation,
      deleteConversation,
      updateConversationMeta,
      appendMessageToConversation,
      updateMessageInConversation,
      addMemoryItem,
      updateMemoryItem,
      deleteMemoryItem,
      logAIUsage,
      addCaptureItem,
      updateCaptureItem,
      deleteCaptureItem,
      addNote,
      updateNote,
      deleteNote,
      addKnowledgeNode,
      addKnowledgeEdge,
      deleteKnowledgeEdge,
      addCalendarEvent,
      updateCalendarEvent,
      deleteCalendarEvent,
      addScheduleProposal,
      approveScheduleProposal,
      dismissScheduleProposal,
      upsertVentureProfile,
      addCRMContact,
      updateCRMContact,
      deleteCRMContact,
      logCRMActivity,
      addCRMCommunication,
      updateCRMStages,
      addFinancialAccount,
      deleteFinancialAccount,
      addTransaction,
      updateTransaction,
      deleteTransaction,
      upsertBudget,
      addFinancialGoal,
      updateFinancialGoal,
      addRecurringTransaction,
      deleteRecurringTransaction,
      addOpportunity,
      updateOpportunity,
      deleteOpportunity,
      addOnlineCourse,
      updateOnlineCourse,
      deleteOnlineCourse,
      addOnlineCourseModule,
      toggleOnlineCourseModule,
      deleteOnlineCourseModule,
      incrementCourseProgress,
      logCourseStudyTime,
      addLearningResource,
      deleteLearningResource,
      addFlashcards,
      reviewFlashcard,
      deleteFlashcard,
      addQuiz,
      recordQuizAttempt,
      addExercise,
      addWorkoutProgram,
      addWorkoutSession,
      addBodyMeasurement,
      addNutritionEntry,
      deleteNutritionEntry,
      addSleepLog,
      recordLiftProgress,
      saveLapTimerSession,
      deleteLapTimerSession,
      updateHydrationConfig,
      awardAchievementPoints,
      addGoal,
      updateGoal,
      deleteGoal,
      addSkill,
      updateSkill,
      addPeriodicReview,
      addAutomationWorkflow,
      updateAutomationWorkflow,
      deleteAutomationWorkflow,
      triggerAutomationEvent,
      resolveSyncConflict,
      clearCompletedSyncOps,
      exportAllV2Json,
      importAllV2Data,
      addCustomModule,
      updateCustomModule,
      deleteCustomModule,
      addCustomModuleRecord,
      updateCustomModuleRecord,
      deleteCustomModuleRecord,
      addCustomTool,
      deleteCustomTool,
      addCustomWidget,
      updateCustomWidget,
      deleteCustomWidget,
      v2SyncHealth,
      forceSyncV2Now,
    }),
    [
      data,
      quickCaptureOpen,
      tutorialOpen,
      tutorialStepIndex,
      setTutorialStepIndex,
      startTutorial,
      completeTutorial,
      dismissTutorial,
      resetTutorial,
      updatePreferences,
      setTheme,
      setAIPermissionLevel,
      recordAuditLog,
      pushNotification,
      markAllNotificationsRead,
      dismissNotification,
      recordRecentSearch,
      clearRecentSearches,
      setTaskPriorityMeta,
      addFocusSession,
      saveBriefing,
      setRecommendationState,
      createConversation,
      setActiveConversation,
      renameConversation,
      deleteConversation,
      updateConversationMeta,
      appendMessageToConversation,
      updateMessageInConversation,
      addMemoryItem,
      updateMemoryItem,
      deleteMemoryItem,
      logAIUsage,
      addCaptureItem,
      updateCaptureItem,
      deleteCaptureItem,
      addNote,
      updateNote,
      deleteNote,
      addKnowledgeNode,
      addKnowledgeEdge,
      deleteKnowledgeEdge,
      addCalendarEvent,
      updateCalendarEvent,
      deleteCalendarEvent,
      addScheduleProposal,
      approveScheduleProposal,
      dismissScheduleProposal,
      upsertVentureProfile,
      addCRMContact,
      updateCRMContact,
      deleteCRMContact,
      logCRMActivity,
      addCRMCommunication,
      updateCRMStages,
      addFinancialAccount,
      deleteFinancialAccount,
      addTransaction,
      updateTransaction,
      deleteTransaction,
      upsertBudget,
      addFinancialGoal,
      updateFinancialGoal,
      addRecurringTransaction,
      deleteRecurringTransaction,
      addOpportunity,
      updateOpportunity,
      deleteOpportunity,
      addOnlineCourse,
      updateOnlineCourse,
      deleteOnlineCourse,
      addOnlineCourseModule,
      toggleOnlineCourseModule,
      deleteOnlineCourseModule,
      incrementCourseProgress,
      logCourseStudyTime,
      addLearningResource,
      deleteLearningResource,
      addFlashcards,
      reviewFlashcard,
      deleteFlashcard,
      addQuiz,
      recordQuizAttempt,
      addExercise,
      addWorkoutProgram,
      addWorkoutSession,
      addBodyMeasurement,
      addNutritionEntry,
      deleteNutritionEntry,
      addSleepLog,
      recordLiftProgress,
      saveLapTimerSession,
      deleteLapTimerSession,
      updateHydrationConfig,
      awardAchievementPoints,
      addGoal,
      updateGoal,
      deleteGoal,
      addSkill,
      updateSkill,
      addPeriodicReview,
      addAutomationWorkflow,
      updateAutomationWorkflow,
      deleteAutomationWorkflow,
      triggerAutomationEvent,
      resolveSyncConflict,
      clearCompletedSyncOps,
      exportAllV2Json,
      importAllV2Data,
      addCustomModule,
      updateCustomModule,
      deleteCustomModule,
      addCustomModuleRecord,
      updateCustomModuleRecord,
      deleteCustomModuleRecord,
      addCustomTool,
      deleteCustomTool,
      addCustomWidget,
      updateCustomWidget,
      deleteCustomWidget,
      v2SyncHealth,
      forceSyncV2Now,
    ]
  );

  return <HeimdalV2Context.Provider value={value}>{children}</HeimdalV2Context.Provider>;
};

export function useHeimdalV2() {
  const ctx = useContext(HeimdalV2Context);
  if (!ctx) {
    throw new Error('useHeimdalV2 must be used within a HeimdalV2Provider');
  }
  return ctx;
}
