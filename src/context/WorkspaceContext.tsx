import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import { setRuntimeAgentBaseUrl } from '../lib/agentProviders';
import {
  WorkspaceState,
  WorkspaceSettings,
  DomainRoute,
  ToastMessage,
  WaitlistIdea,
  WorkHistoryEntry,
  PriorityTask,
  AcademicUnit,
  AcademicDeliverable,
  StudyBlock,
  VentureProduct,
  ShippedRelease,
  ClientDeliverable,
  ClientProject,
  ScopeCreepItem,
  TrainingDay,
  LiftEntry,
  HabitItem,
  HabitKind,
  AttachmentItem,
  EffortTier,
  PrimaryFocusCategory,
  SubtaskItem,
  PlatformAlarm,
} from '../types/neuralTrack';
import {
  buildAttachmentFromFile,
  clearAllAttachmentBlobs,
  clearUserCloudAttachments,
  deleteAttachmentBlob,
  deleteAttachmentBlobs,
  normalizeExternalUrl,
  saveAttachmentBlob,
  validateUploadFile,
} from '../lib/attachmentStorage';
import { createInitialWorkspaceState, INITIAL_WORKSPACE_STATE } from '../data/initialState';
import { useAuth } from './AuthContext';
import {
  clearOfflineCache,
  getOfflineCache,
  readLocalWorkspaceMirror,
  stateFromPayload,
} from '../lib/offlineCache';
import { createId, formatTodayShort, getTodayDateInput } from '../lib/id';
import { computeVentureDaysActive } from '../lib/ventures';
import { normalizeEffortTier } from '../lib/effortUrgency';
import { useToasts } from '../hooks/useToasts';
import { useWorkspaceSync, type WorkspaceSyncHealth } from '../hooks/useWorkspaceSync';
import { sanitizePersistedPayload, type PersistedWorkspacePayload } from '../lib/workspaceSync';
import {
  buildAdvanceClientProjectState,
  buildCarryOverFocusState,
  buildDeferredWaitlistState,
  buildPromoteIdeaState,
  buildTogglePriorityTaskState,
  buildToggleStudyBlockState,
  CarryOverInput,
  countUnpromotedIdeas,
} from './workspaceActions';
import {
  archiveAndClearCompletedFocus,
  buildOnTrophyProjectState,
  computePrimaryFocusProgress,
  continueTrophyProjectState,
  createNewVersionFromTrophyState,
  extractProjectVersion,
} from '../lib/focusTrophyLifecycle';

export type AttachmentEntityDomain = 'venture' | 'waitlist' | 'client' | 'unit';

export interface PromoteFocusInput {
  category: PrimaryFocusCategory;
  entityId: string;
  title: string;
  timeWindow?: string;
}

export interface WorkspaceContextValue {
  state: WorkspaceState;
  getLatestState: () => WorkspaceState;
  setActiveRoute: (route: DomainRoute) => void;
  toggleFocusLock: () => void;
  toggleDrawer: () => void;
  setTunnelVisionOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: (open: boolean) => void;
  weeklyReviewOpen: boolean;
  setWeeklyReviewOpen: (open: boolean) => void;
  updateSettings: (partial: Partial<WorkspaceSettings>) => void;
  promoteToPrimaryFocus: (input: PromoteFocusInput) => void;
  resetWorkspace: () => void;
  importWorkspacePayload: (payload: PersistedWorkspacePayload) => void;
  v1SyncHealth: WorkspaceSyncHealth;
  forceSyncV1Now: () => Promise<boolean>;
  // Tasks & Context Drawer
  selectTask: (taskId: string) => void;
  togglePriorityTask: (taskId: string) => void;
  addPriorityTask: (title: string, tag: PriorityTask['tag'], duration: string) => string;
  updatePriorityTask: (taskId: string, partial: Partial<PriorityTask>) => void;
  deletePriorityTask: (taskId: string) => void;
  deferTaskToWaitlist: (taskId: string) => void;
  carryOverToFocus: (input: CarryOverInput) => void;
  clearCompletedPriorityTasks: () => void;
  toggleSubtask: (taskId: string, subtaskId: string) => void;
  addSubtask: (taskId: string, title: string) => void;
  deleteSubtask: (taskId: string, subtaskId: string) => void;
  addAttachment: (taskId: string, name: string, meta: string, type: 'file' | 'link') => void;
  addTaskFileAttachment: (taskId: string, file: File) => Promise<boolean>;
  deleteAttachment: (taskId: string, attachmentId: string) => void;
  cycleReminderState: (taskId: string, reminderId: string) => void;
  updateScratchpad: (taskId: string, text: string) => void;
  // School / Academic Units
  addAcademicUnit: (unit: Omit<AcademicUnit, 'id' | 'assignments'>) => string;
  updateAcademicUnit: (unitId: string, partial: Partial<AcademicUnit>) => void;
  deleteAcademicUnit: (unitId: string) => void;
  toggleAssignment: (unitId: string, assignmentId: string) => void;
  addAssignment: (unitId: string, title: string) => void;
  deleteAssignment: (unitId: string, assignmentId: string) => void;
  addAcademicDeliverable: (item: Omit<AcademicDeliverable, 'id'>) => void;
  toggleAcademicDeliverable: (deliverableId: string) => void;
  updateAcademicDeliverable: (deliverableId: string, partial: Partial<AcademicDeliverable>) => void;
  deleteAcademicDeliverable: (deliverableId: string) => void;
  toggleStudyBlock: (blockId: string) => void;
  addStudyBlock: (title: string, minutes: number) => void;
  updateStudyBlock: (blockId: string, partial: Partial<StudyBlock>) => void;
  deleteStudyBlock: (blockId: string) => void;
  // Ventures
  addVenture: (venture: Omit<VentureProduct, 'id'>) => string;
  updateVenture: (ventureId: string, partial: Partial<VentureProduct>) => void;
  deleteVenture: (ventureId: string) => void;
  addVentureTask: (ventureId: string, title: string) => void;
  toggleVentureTask: (ventureId: string, taskId: string) => void;
  deleteVentureTask: (ventureId: string, taskId: string) => void;
  logRelease: (release: string, venture: string, impact: string) => void;
  updateRelease: (releaseId: string, partial: Partial<ShippedRelease>) => void;
  deleteRelease: (releaseId: string) => void;
  // Clients
  addClientProject: (project: Omit<ClientProject, 'id'>) => string;
  updateClientProject: (projectId: string, partial: Partial<ClientProject>) => void;
  deleteClientProject: (projectId: string) => void;
  advanceClientProject: (projectId: string) => void;
  addClientDeliverable: (projectId: string, deliverable: Omit<ClientDeliverable, 'id'>) => void;
  toggleClientDeliverable: (projectId: string, deliverableId: string) => void;
  updateClientDeliverable: (
    projectId: string,
    deliverableId: string,
    partial: Partial<ClientDeliverable>
  ) => void;
  deleteClientDeliverable: (projectId: string, deliverableId: string) => void;
  addClientTask: (projectId: string, title: string) => void;
  toggleClientTask: (projectId: string, taskId: string) => void;
  deleteClientTask: (projectId: string, taskId: string) => void;
  resolveScopeCreep: (itemId: string, action: 'add-on-scoped' | 'deferred' | 'pending') => void;
  addScopeCreep: (title: string, client: string, hours: number) => void;
  updateScopeCreep: (itemId: string, partial: Partial<ScopeCreepItem>) => void;
  deleteScopeCreep: (itemId: string) => void;
  // Personal Wellness & Habit Tracker
  addHabit: (input: {
    name: string;
    kind: HabitKind;
    targetLabel?: string;
    tone?: HabitItem['tone'];
  }) => void;
  updateHabit: (habitId: string, partial: Partial<HabitItem>) => void;
  deleteHabit: (habitId: string) => void;
  logHabitWin: (habitId: string) => void;
  logHabitCravingResisted: (habitId: string) => void;
  resetHabitStreak: (habitId: string) => void;
  updateStreaks: (partial: {
    gymRunStreakDays?: number;
    academicsStreakDays?: number;
  }) => void;
  toggleTrainingDay: (dayId: string) => void;
  updateTrainingDay: (dayId: string, partial: Partial<TrainingDay>) => void;
  incrementLiftWeight: (liftId: string, delta: number) => void;
  addLift: (name: string, weightKg: number, sets: number, reps: number) => void;
  updateLift: (liftId: string, partial: Partial<LiftEntry>) => void;
  deleteLift: (liftId: string) => void;
  addHabitTrigger: (
    title: string,
    replacement: string,
    badgeText: string,
    habitName?: string
  ) => void;
  deleteHabitTrigger: (triggerId: string) => void;
  // Waitlist
  promoteIdeaToFocusSlot: (ideaId: string) => void;
  addWaitlistIdea: (
    title: string,
    domain?: string,
    impact?: 'High Impact' | 'Med Impact',
    effort?: EffortTier | 'Med Effort',
    quadrant?: WaitlistIdea['quadrant'],
    statusBadge?: string,
    tasks?: SubtaskItem[]
  ) => string;
  updateWaitlistIdea: (ideaId: string, partial: Partial<WaitlistIdea>) => void;
  deleteWaitlistIdea: (ideaId: string) => void;
  // Supporting Documents, Media & Links across Ventures, Waitlist, Clients, School Units
  addEntityAttachment: (
    domain: AttachmentEntityDomain,
    entityId: string,
    item: Omit<AttachmentItem, 'id'>,
    file?: File
  ) => Promise<boolean>;
  deleteEntityAttachment: (
    domain: AttachmentEntityDomain,
    entityId: string,
    attachmentId: string
  ) => Promise<void>;
  // History & Global
  handleQuickCapture: (input: string) => void;
  acknowledgeNotification: (id: string) => void;
  logMilestone: (
    title: string,
    domain: WorkHistoryEntry['domain'],
    impact: string,
    detail?: string,
    tier?: WorkHistoryEntry['tier']
  ) => void;
  updateWorkHistoryEntry: (entryId: string, partial: Partial<WorkHistoryEntry>) => void;
  deleteWorkHistoryEntry: (entryId: string) => void;
  continueTrophyProject: (entryId: string) => void;
  buildOnTrophyProject: (entryId: string, newTasks: string[], nextTitle?: string) => void;
  createNewVersionFromTrophy: (
    entryId: string,
    customVersionTitle?: string,
    customTasks?: string[]
  ) => void;
  // Platform Alarms (persisted in Supabase workspace state)
  addPlatformAlarm: (title: string, triggerAtIso: string, syncedToCalendar?: boolean) => void;
  snoozePlatformAlarm: (alarmId: string, minutes?: number) => void;
  dismissPlatformAlarm: (alarmId: string) => void;
  removePlatformAlarm: (alarmId: string) => void;
  markPlatformAlarmsRinging: (alarmIds: string[]) => void;
  // Computed metrics
  lockedProjectProgress: number;
  pendingScopeCount: number;
  pendingScopeHours: number;
  activePipelineHours: number;
  longestVentureDaysActive: number;
  totalVentureTasksDone: number;
  totalVentureTasksCount: number;
  // Toasts
  toasts: ToastMessage[];
  pushToast: (message: string, tone?: ToastMessage['tone']) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export const WorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, emailVerified, authReady } = useAuth();

  const [state, setStateRaw] = useState<WorkspaceState>(() => {
    const uid = user?.uid ?? null;
    const offline = getOfflineCache(uid);
    if (offline) {
      return stateFromPayload(offline.payload, {
        drawerOpen: INITIAL_WORKSPACE_STATE.drawerOpen,
        tunnelVisionOpen: INITIAL_WORKSPACE_STATE.tunnelVisionOpen,
        settingsOpen: INITIAL_WORKSPACE_STATE.settingsOpen,
      });
    }
    const mirrored = readLocalWorkspaceMirror(uid);
    return mirrored ?? createInitialWorkspaceState();
  });

  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [weeklyReviewOpen, setWeeklyReviewOpen] = useState(false);

  const stateRef = useRef<WorkspaceState>(state);
  useEffect(() => {
    setRuntimeAgentBaseUrl(state.settings.agent?.apiBaseUrl);
  }, [state.settings.agent?.apiBaseUrl]);
  const setState = useCallback<React.Dispatch<React.SetStateAction<WorkspaceState>>>(
    (action) => {
      const next =
        typeof action === 'function'
          ? (action as (prevState: WorkspaceState) => WorkspaceState)(stateRef.current)
          : action;
      stateRef.current = next;
      setStateRaw(next);
    },
    []
  );

  const { toasts, pushToast } = useToasts();

  const { syncHealth: v1SyncHealth, forceSyncNow: forceSyncV1Now } = useWorkspaceSync({
    user,
    emailVerified,
    authReady,
    state,
    setState,
    stateRef,
    pushToast,
  });

  const getLatestState = useCallback(() => stateRef.current, []);

  const setActiveRoute = useCallback((route: DomainRoute) => {
    setState((prev) => ({ ...prev, activeRoute: route }));
  }, []);

  const toggleFocusLock = useCallback(() => {
    const next = !stateRef.current.focusLockActive;
    setState((prev) => ({ ...prev, focusLockActive: !prev.focusLockActive }));
    pushToast(
      next ? 'Focus Lock activated — distractions muted' : 'Focus Lock paused',
      next ? 'primary' : 'warning'
    );
  }, [pushToast]);

  const toggleDrawer = useCallback(() => {
    setState((prev) => ({ ...prev, drawerOpen: !prev.drawerOpen }));
  }, []);

  const setTunnelVisionOpen = useCallback((open: boolean) => {
    setState((prev) => ({ ...prev, tunnelVisionOpen: open }));
  }, []);

  const setSettingsOpen = useCallback((open: boolean) => {
    setState((prev) => ({ ...prev, settingsOpen: open }));
  }, []);

  const updateSettings = useCallback(
    (partial: Partial<WorkspaceSettings>) => {
      setState((prev) => ({ ...prev, settings: { ...prev.settings, ...partial } }));
      pushToast('Settings updated', 'success');
    },
    [pushToast]
  );

  const promoteToPrimaryFocus = useCallback(
    (input: PromoteFocusInput) => {
      const trimmedTitle = input.title.trim();
      if (!trimmedTitle) return;
      setState((prev) => ({
        ...prev,
        selectedTaskId:
          input.category === 'Task' && input.entityId ? input.entityId : prev.selectedTaskId,
        settings: {
          ...prev.settings,
          lockedProjectTitle: trimmedTitle,
          lockedProjectDomain: input.category,
          primaryFocusCategory: input.category,
          primaryFocusEntityId: input.entityId,
          primaryFocusTime:
            input.timeWindow !== undefined ? input.timeWindow : prev.settings.primaryFocusTime,
        },
      }));
      pushToast(`Promoted "${trimmedTitle}" to Primary Focus`, 'primary');
    },
    [pushToast]
  );

  const resetWorkspace = useCallback(() => {
    const fresh = createInitialWorkspaceState();
    clearOfflineCache(true);
    void clearAllAttachmentBlobs();
    if (user?.uid && emailVerified) {
      void clearUserCloudAttachments(user.uid);
    }
    setState(fresh);
    pushToast('Workspace reset to default state', 'warning');
  }, [emailVerified, pushToast, user?.uid]);

  const importWorkspacePayload = useCallback(
    (rawPayload: PersistedWorkspacePayload) => {
      const sanitized = sanitizePersistedPayload(rawPayload);
      const restored = stateFromPayload(sanitized, {
        drawerOpen: stateRef.current.drawerOpen,
        tunnelVisionOpen: stateRef.current.tunnelVisionOpen,
        settingsOpen: stateRef.current.settingsOpen,
      });
      setState(restored);
      pushToast('Restored workspace backup', 'success');
    },
    [pushToast]
  );

  const selectTask = useCallback((taskId: string) => {
    setState((prev) => ({ ...prev, selectedTaskId: taskId }));
  }, []);

  const togglePriorityTask = useCallback(
    (taskId: string) => {
      const current = stateRef.current;
      const target = current.priorityTasks.find((t) => t.id === taskId);
      const willComplete = Boolean(target && !target.completed);
      const isFocusedTask =
        current.settings.primaryFocusCategory === 'Task' &&
        current.settings.primaryFocusEntityId === taskId;

      if (willComplete && isFocusedTask && target) {
        let clearedTitle: string | null = null;
        setState((prev) => {
          const updated: WorkspaceState = {
            ...prev,
            priorityTasks: prev.priorityTasks.map((t) =>
              t.id === taskId ? { ...t, completed: true } : t
            ),
          };
          const res = archiveAndClearCompletedFocus(updated, 'Task', taskId);
          clearedTitle = res.clearedProjectTitle;
          return res.nextState;
        });
        pushToast(
          `Focus Complete! "${clearedTitle ?? target.title}" moved to Trophies (+1 pt)`,
          'success'
        );
        return;
      }

      setState((prev) => buildTogglePriorityTaskState(prev, taskId));
      if (willComplete && target) {
        pushToast(`+1 Trophy Point · Completed "${target.title}"`, 'success');
      }
    },
    [pushToast]
  );

  const addPriorityTask = useCallback(
    (title: string, tag: PriorityTask['tag'], duration: string): string => {
      const trimmed = title.trim();
      if (!trimmed) return '';
      const id = createId('task');
      const newTask: PriorityTask = {
        id,
        title: trimmed,
        tag,
        duration: duration.trim() || '30m',
        completed: false,
        subtasks: [],
        reminders: [
          { id: createId('rem'), label: '24h ✓', state: 'done' },
          { id: createId('rem'), label: '2h Active', state: 'active' },
          { id: createId('rem'), label: '15m Lock', state: 'upcoming' },
        ],
        attachments: [],
        scratchpad: '',
      };
      setState((prev) => ({
        ...prev,
        priorityTasks: [...prev.priorityTasks, newTask],
        selectedTaskId: newTask.id,
      }));
      pushToast(`Added priority task: "${trimmed}"`, 'primary');
      return id;
    },
    [pushToast]
  );

  const updatePriorityTask = useCallback(
    (taskId: string, partial: Partial<PriorityTask>) => {
      setState((prev) => ({
        ...prev,
        priorityTasks: prev.priorityTasks.map((t) =>
          t.id === taskId ? { ...t, ...partial } : t
        ),
      }));
      pushToast('Task updated', 'primary');
    },
    [pushToast]
  );

  const deletePriorityTask = useCallback(
    (taskId: string) => {
      const target = stateRef.current.priorityTasks.find((t) => t.id === taskId);
      if (target?.attachments) {
        void deleteAttachmentBlobs(target.attachments, user?.uid ?? null);
      }
      setState((prev) => {
        const remaining = prev.priorityTasks.filter((t) => t.id !== taskId);
        return {
          ...prev,
          priorityTasks: remaining,
          selectedTaskId:
            prev.selectedTaskId === taskId ? remaining[0]?.id ?? '' : prev.selectedTaskId,
        };
      });
      pushToast('Task removed', 'warning');
    },
    [pushToast, user?.uid]
  );

  const deferTaskToWaitlist = useCallback(
    (taskId: string) => {
      const target = stateRef.current.priorityTasks.find((t) => t.id === taskId);
      if (!target) return;
      setState((prev) => buildDeferredWaitlistState(prev, taskId).nextState);
      pushToast(`Parked "${target.title}" into Idea/Project Waitlist`, 'primary');
    },
    [pushToast]
  );

  const carryOverToFocus = useCallback(
    (input: CarryOverInput) => {
      const trimmed = input.title.trim();
      if (!trimmed) return;
      const alreadyExists = stateRef.current.priorityTasks.some(
        (t) => t.title.toLowerCase() === trimmed.toLowerCase() && !t.completed
      );
      setState((prev) => buildCarryOverFocusState(prev, input).nextState);
      pushToast(
        alreadyExists
          ? `"${trimmed}" is already active in Focus Slots`
          : `Carried over to Focus Slots: "${trimmed}"`,
        'primary'
      );
    },
    [pushToast]
  );

  const clearCompletedPriorityTasks = useCallback(() => {
    const completedCount = stateRef.current.priorityTasks.filter((t) => t.completed).length;
    if (completedCount === 0) {
      pushToast('No completed priority tasks to clear', 'primary');
      return;
    }
    setState((prev) => {
      const remaining = prev.priorityTasks.filter((t) => !t.completed);
      return {
        ...prev,
        priorityTasks: remaining,
        selectedTaskId: remaining.some((t) => t.id === prev.selectedTaskId)
          ? prev.selectedTaskId
          : remaining[0]?.id ?? '',
      };
    });
    pushToast(
      `Cleared ${completedCount} completed focus task${completedCount === 1 ? '' : 's'}`,
      'success'
    );
  }, [pushToast]);

  const toggleSubtask = useCallback(
    (taskId: string, subtaskId: string) => {
      const current = stateRef.current;
      const task = current.priorityTasks.find((t) => t.id === taskId);
      const sub = task?.subtasks.find((s) => s.id === subtaskId);
      const willComplete = Boolean(sub && !sub.completed);
      const willCompleteAllFocused = Boolean(
        willComplete &&
          task &&
          current.settings.primaryFocusCategory === 'Task' &&
          current.settings.primaryFocusEntityId === taskId &&
          task.subtasks.length > 0 &&
          task.subtasks.every((s) => (s.id === subtaskId ? true : s.completed))
      );

      setState((prev) => {
        const nextState: WorkspaceState = {
          ...prev,
          priorityTasks: prev.priorityTasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  subtasks: t.subtasks.map((s) =>
                    s.id === subtaskId ? { ...s, completed: !s.completed } : s
                  ),
                }
              : t
          ),
        };
        if (willComplete) {
          return archiveAndClearCompletedFocus(nextState, 'Task', taskId).nextState;
        }
        return nextState;
      });

      if (willCompleteAllFocused && task) {
        pushToast(
          `Focus Complete! "${task.title}" cleared & moved to Trophies (+1 pt)`,
          'success'
        );
      } else if (willComplete && sub) {
        pushToast(`+1 Trophy Point · "${sub.title}"`, 'success');
      }
    },
    [pushToast]
  );

  const addSubtask = useCallback((taskId: string, title: string) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    setState((prev) => ({
      ...prev,
      priorityTasks: prev.priorityTasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              subtasks: [
                ...t.subtasks,
                { id: createId('sub'), title: trimmed, completed: false },
              ],
            }
          : t
      ),
    }));
  }, []);

  const deleteSubtask = useCallback((taskId: string, subtaskId: string) => {
    setState((prev) => ({
      ...prev,
      priorityTasks: prev.priorityTasks.map((t) =>
        t.id === taskId
          ? { ...t, subtasks: t.subtasks.filter((s) => s.id !== subtaskId) }
          : t
      ),
    }));
  }, []);

  const addAttachment = useCallback(
    (taskId: string, name: string, meta: string, type: 'file' | 'link') => {
      const trimmed = name.trim();
      if (!trimmed) return;
      setState((prev) => ({
        ...prev,
        priorityTasks: prev.priorityTasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                attachments: [
                  ...t.attachments,
                  {
                    id: createId('att'),
                    name: trimmed,
                    meta: meta.trim() || (type === 'link' ? 'External link' : '120KB'),
                    type,
                  },
                ],
              }
            : t
        ),
      }));
      pushToast(`Attached "${trimmed}"`, 'primary');
    },
    [pushToast]
  );

  const addTaskFileAttachment = useCallback(
    async (taskId: string, file: File): Promise<boolean> => {
      const validation = validateUploadFile(file);
      if (!validation.ok) {
        pushToast(validation.reason, 'warning');
        return false;
      }
      const { item, storageKey } = buildAttachmentFromFile(file, user?.uid ?? null);
      const saveResult = await saveAttachmentBlob(storageKey, file, {
        ownerUid: user?.uid ?? null,
        uploadToCloud: Boolean(user?.uid && emailVerified),
      });
      if (!saveResult.ok) {
        pushToast('Unable to store attachment right now', 'warning');
        return false;
      }
      const attachment: AttachmentItem = {
        ...item,
        id: createId('att'),
        ...(saveResult.storagePath ? { storagePath: saveResult.storagePath } : {}),
      };
      setState((prev) => ({
        ...prev,
        priorityTasks: prev.priorityTasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                attachments: [...t.attachments, attachment],
              }
            : t
        ),
      }));
      pushToast(
        saveResult.syncedToCloud
          ? `Uploaded "${attachment.name}" to Supabase`
          : `Attached "${attachment.name}" locally (will sync online)`,
        'success'
      );
      return true;
    },
    [emailVerified, pushToast, user?.uid]
  );

  const deleteAttachment = useCallback(
    (taskId: string, attachmentId: string) => {
      const task = stateRef.current.priorityTasks.find((t) => t.id === taskId);
      const target = task?.attachments.find((a) => a.id === attachmentId);
      if (target?.storageKey || target?.storagePath) {
        void deleteAttachmentBlob(target.storageKey, target.storagePath, user?.uid ?? null);
      }
      setState((prev) => ({
        ...prev,
        priorityTasks: prev.priorityTasks.map((t) =>
          t.id === taskId
            ? { ...t, attachments: t.attachments.filter((a) => a.id !== attachmentId) }
            : t
        ),
      }));
    },
    [user?.uid]
  );

  const cycleReminderState = useCallback((taskId: string, reminderId: string) => {
    setState((prev) => ({
      ...prev,
      priorityTasks: prev.priorityTasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              reminders: t.reminders.map((r) => {
                if (r.id !== reminderId) return r;
                const nextState =
                  r.state === 'upcoming' ? 'active' : r.state === 'active' ? 'done' : 'upcoming';
                return { ...r, state: nextState };
              }),
            }
          : t
      ),
    }));
  }, []);

  const updateScratchpad = useCallback((taskId: string, text: string) => {
    setState((prev) => ({
      ...prev,
      priorityTasks: prev.priorityTasks.map((t) =>
        t.id === taskId ? { ...t, scratchpad: text } : t
      ),
    }));
  }, []);

  // Academic Units CRUD
  const addAcademicUnit = useCallback(
    (unit: Omit<AcademicUnit, 'id' | 'assignments'>): string => {
      const id = createId('unit');
      setState((prev) => ({
        ...prev,
        academicUnits: [
          ...prev.academicUnits,
          {
            ...unit,
            id,
            assignments: [],
            attachments: unit.attachments ?? [],
          },
        ],
      }));
      pushToast(`Added course unit: ${unit.title}`, 'success');
      return id;
    },
    [pushToast]
  );

  const updateAcademicUnit = useCallback(
    (unitId: string, partial: Partial<AcademicUnit>) => {
      setState((prev) => ({
        ...prev,
        academicUnits: prev.academicUnits.map((u) =>
          u.id === unitId ? { ...u, ...partial } : u
        ),
      }));
      pushToast('Course unit updated', 'primary');
    },
    [pushToast]
  );

  const deleteAcademicUnit = useCallback(
    (unitId: string) => {
      const target = stateRef.current.academicUnits.find((u) => u.id === unitId);
      if (target?.attachments) {
        void deleteAttachmentBlobs(target.attachments, user?.uid ?? null);
      }
      setState((prev) => ({
        ...prev,
        academicUnits: prev.academicUnits.filter((u) => u.id !== unitId),
      }));
      pushToast('Course unit removed', 'warning');
    },
    [pushToast, user?.uid]
  );

  const toggleAssignment = useCallback(
    (unitId: string, assignmentId: string) => {
      const current = stateRef.current;
      const targetUnit = current.academicUnits.find((u) => u.id === unitId);
      const targetAssignment = targetUnit?.assignments.find((a) => a.id === assignmentId);
      const willComplete = Boolean(targetAssignment && !targetAssignment.completed);
      const willCompleteUnit = Boolean(
        targetUnit &&
          willComplete &&
          targetUnit.assignments.length > 0 &&
          targetUnit.assignments.every((a) => (a.id === assignmentId ? true : a.completed))
      );

      let clearedFocusTitle: string | null = null;
      if (willComplete && targetUnit && current.settings.primaryFocusCategory === 'School' && current.settings.primaryFocusEntityId === unitId) {
        const previewNext: WorkspaceState = {
          ...current,
          academicUnits: current.academicUnits.map((u) =>
            u.id === unitId
              ? {
                  ...u,
                  assignments: u.assignments.map((a) =>
                    a.id === assignmentId ? { ...a, completed: !a.completed } : a
                  ),
                }
              : u
          ),
        };
        clearedFocusTitle = archiveAndClearCompletedFocus(previewNext, 'School', unitId).clearedProjectTitle;
      }

      setState((prev) => {
        const nextUnits = prev.academicUnits.map((u) =>
          u.id === unitId
            ? {
                ...u,
                assignments: u.assignments.map((a) =>
                  a.id === assignmentId ? { ...a, completed: !a.completed } : a
                ),
              }
            : u
        );

        const nextState: WorkspaceState = {
          ...prev,
          academicUnits: nextUnits,
        };

        if (
          prev.settings.primaryFocusCategory === 'School' &&
          prev.settings.primaryFocusEntityId === unitId
        ) {
          const focusRes = archiveAndClearCompletedFocus(nextState, 'School', unitId);
          if (focusRes.clearedProjectTitle) {
            return focusRes.nextState;
          }
        }

        let nextHistory = prev.workHistory;
        if (willCompleteUnit && targetUnit) {
          const milestoneTitle = `Completed Unit Deliverables: ${targetUnit.code}`;
          const fullTitle = `${targetUnit.code} · ${targetUnit.title}`;
          if (!prev.workHistory.some((w) => w.title === milestoneTitle)) {
            nextHistory = [
              {
                id: createId('wh-unit'),
                title: milestoneTitle,
                domain: 'School',
                date: formatTodayShort(),
                impact: `${targetUnit.assignments.length}/${targetUnit.assignments.length} done`,
                detail: `Completed all tracked coursework tasks for ${targetUnit.title}.`,
                tier: 'epic',
                sourceCategory: 'School',
                sourceEntityId: targetUnit.id,
                projectTitle: fullTitle,
                version: extractProjectVersion(fullTitle).version,
                seedTasks: targetUnit.assignments.map((a) => a.title),
              },
              ...prev.workHistory,
            ];
          }
        }

        return {
          ...nextState,
          workHistory: nextHistory,
        };
      });

      if (clearedFocusTitle) {
        pushToast(
          `Focus Complete! "${clearedFocusTitle}" moved to Trophies (+1 pt)`,
          'success'
        );
      } else if (willCompleteUnit && targetUnit) {
        pushToast(`Milestone & +1 Trophy Point! All tasks done for ${targetUnit.code}`, 'success');
      } else if (willComplete && targetAssignment) {
        pushToast(`+1 Trophy Point · "${targetAssignment.title}"`, 'success');
      }
    },
    [pushToast]
  );

  const addAssignment = useCallback(
    (unitId: string, title: string) => {
      const trimmed = title.trim();
      if (!trimmed) return;
      setState((prev) => ({
        ...prev,
        academicUnits: prev.academicUnits.map((u) =>
          u.id === unitId
            ? {
                ...u,
                assignments: [
                  ...u.assignments,
                  { id: createId('a'), title: trimmed, completed: false },
                ],
              }
            : u
        ),
      }));
      pushToast(`Added assignment: ${trimmed}`, 'primary');
    },
    [pushToast]
  );

  const deleteAssignment = useCallback((unitId: string, assignmentId: string) => {
    setState((prev) => ({
      ...prev,
      academicUnits: prev.academicUnits.map((u) =>
        u.id === unitId
          ? { ...u, assignments: u.assignments.filter((a) => a.id !== assignmentId) }
          : u
      ),
    }));
  }, []);

  const addAcademicDeliverable = useCallback(
    (item: Omit<AcademicDeliverable, 'id'>) => {
      const trimmed = item.title.trim();
      if (!trimmed) return;
      setState((prev) => ({
        ...prev,
        academicDeliverables: [
          {
            ...item,
            id: createId('deliv'),
            title: trimmed,
            unitCode: item.unitCode.trim() || 'General',
            dueDate: item.dueDate.trim(),
            notes: item.notes.trim(),
          },
          ...prev.academicDeliverables,
        ],
      }));
      const typeLabel =
        item.type === 'cat' ? 'CAT' : item.type === 'report' ? 'Report' : 'Assignment';
      pushToast(`Added ${typeLabel}: ${trimmed}`, 'success');
    },
    [pushToast]
  );

  const toggleAcademicDeliverable = useCallback(
    (deliverableId: string) => {
      const current = stateRef.current;
      const target = current.academicDeliverables.find((d) => d.id === deliverableId);
      const willComplete = Boolean(target && !target.completed);

      let clearedFocusTitle: string | null = null;
      if (willComplete && target && current.settings.primaryFocusCategory === 'School') {
        const previewNext: WorkspaceState = {
          ...current,
          academicDeliverables: current.academicDeliverables.map((d) =>
            d.id === deliverableId ? { ...d, completed: !d.completed } : d
          ),
        };
        clearedFocusTitle = archiveAndClearCompletedFocus(previewNext, 'School').clearedProjectTitle;
      }

      setState((prev) => {
        const nextState: WorkspaceState = {
          ...prev,
          academicDeliverables: prev.academicDeliverables.map((d) =>
            d.id === deliverableId ? { ...d, completed: !d.completed } : d
          ),
        };
        if (willComplete && prev.settings.primaryFocusCategory === 'School') {
          return archiveAndClearCompletedFocus(nextState, 'School').nextState;
        }
        return nextState;
      });

      if (clearedFocusTitle) {
        pushToast(
          `Focus Complete! "${clearedFocusTitle}" moved to Trophies (+1 pt)`,
          'success'
        );
      } else if (willComplete && target) {
        pushToast(`+1 Trophy Point · "${target.title}"`, 'success');
      }
    },
    [pushToast]
  );

  const updateAcademicDeliverable = useCallback(
    (deliverableId: string, partial: Partial<AcademicDeliverable>) => {
      setState((prev) => ({
        ...prev,
        academicDeliverables: prev.academicDeliverables.map((d) =>
          d.id === deliverableId ? { ...d, ...partial } : d
        ),
      }));
      pushToast('Deliverable updated', 'primary');
    },
    [pushToast]
  );

  const deleteAcademicDeliverable = useCallback(
    (deliverableId: string) => {
      setState((prev) => ({
        ...prev,
        academicDeliverables: prev.academicDeliverables.filter((d) => d.id !== deliverableId),
      }));
      pushToast('Deliverable removed', 'warning');
    },
    [pushToast]
  );

  const toggleStudyBlock = useCallback(
    (blockId: string) => {
      const target = stateRef.current.studyBlocks.find((b) => b.id === blockId);
      const willComplete = Boolean(target && !target.completed);
      setState((prev) => buildToggleStudyBlockState(prev, blockId).nextState);
      if (willComplete && target) {
        pushToast(`+1 Trophy Point · ${target.minutes}m block: ${target.title}`, 'success');
      }
    },
    [pushToast]
  );

  const addStudyBlock = useCallback(
    (title: string, minutes: number) => {
      const trimmed = title.trim();
      if (!trimmed) return;
      const mins = Math.max(5, minutes || 25);
      setState((prev) => ({
        ...prev,
        studyBlocks: [
          ...prev.studyBlocks,
          { id: createId('sb'), title: trimmed, minutes: mins, completed: false },
        ],
      }));
      pushToast(`Added ${mins}m study block`, 'primary');
    },
    [pushToast]
  );

  const updateStudyBlock = useCallback((blockId: string, partial: Partial<StudyBlock>) => {
    setState((prev) => ({
      ...prev,
      studyBlocks: prev.studyBlocks.map((b) => (b.id === blockId ? { ...b, ...partial } : b)),
    }));
  }, []);

  const deleteStudyBlock = useCallback((blockId: string) => {
    setState((prev) => ({
      ...prev,
      studyBlocks: prev.studyBlocks.filter((b) => b.id !== blockId),
    }));
  }, []);

  // Ventures CRUD
  const addVenture = useCallback(
    (venture: Omit<VentureProduct, 'id'>): string => {
      const id = createId('v');
      setState((prev) => ({
        ...prev,
        ventures: [
          ...prev.ventures,
          {
            ...venture,
            id,
            startedAt: venture.startedAt || getTodayDateInput(),
            tasks: venture.tasks ?? [],
            attachments: venture.attachments ?? [],
          },
        ],
      }));
      pushToast(`Added venture: ${venture.name}`, 'success');
      return id;
    },
    [pushToast]
  );

  const updateVenture = useCallback(
    (ventureId: string, partial: Partial<VentureProduct>) => {
      setState((prev) => ({
        ...prev,
        ventures: prev.ventures.map((v) => (v.id === ventureId ? { ...v, ...partial } : v)),
      }));
      pushToast('Venture updated', 'primary');
    },
    [pushToast]
  );

  const deleteVenture = useCallback(
    (ventureId: string) => {
      const target = stateRef.current.ventures.find((v) => v.id === ventureId);
      if (target?.attachments) {
        void deleteAttachmentBlobs(target.attachments, user?.uid ?? null);
      }
      setState((prev) => ({
        ...prev,
        ventures: prev.ventures.filter((v) => v.id !== ventureId),
      }));
      pushToast('Venture removed', 'warning');
    },
    [pushToast, user?.uid]
  );

  const addVentureTask = useCallback(
    (ventureId: string, title: string) => {
      const trimmed = title.trim();
      if (!trimmed) return;
      setState((prev) => ({
        ...prev,
        ventures: prev.ventures.map((v) =>
          v.id === ventureId
            ? {
                ...v,
                tasks: [...v.tasks, { id: createId('vt'), title: trimmed, completed: false }],
              }
            : v
        ),
      }));
      pushToast(`Added venture task: ${trimmed}`, 'primary');
    },
    [pushToast]
  );

  const toggleVentureTask = useCallback(
    (ventureId: string, taskId: string) => {
      const current = stateRef.current;
      const venture = current.ventures.find((v) => v.id === ventureId);
      const task = venture?.tasks.find((t) => t.id === taskId);
      const willComplete = Boolean(task && !task.completed);
      const willCompleteVenture = Boolean(
        venture &&
          willComplete &&
          venture.tasks.length > 0 &&
          venture.tasks.every((t) => (t.id === taskId ? true : t.completed))
      );
      const isFocusedVenture =
        current.settings.primaryFocusCategory === 'Venture' &&
        current.settings.primaryFocusEntityId === ventureId;

      setState((prev) => {
        const nextVentures = prev.ventures.map((v) =>
          v.id === ventureId
            ? {
                ...v,
                tasks: v.tasks.map((t) =>
                  t.id === taskId ? { ...t, completed: !t.completed } : t
                ),
              }
            : v
        );

        const nextState: WorkspaceState = {
          ...prev,
          ventures: nextVentures,
        };

        if (
          prev.settings.primaryFocusCategory === 'Venture' &&
          prev.settings.primaryFocusEntityId === ventureId
        ) {
          const focusRes = archiveAndClearCompletedFocus(nextState, 'Venture', ventureId);
          if (focusRes.clearedProjectTitle) {
            return focusRes.nextState;
          }
        }

        let nextHistory = prev.workHistory;
        if (willCompleteVenture && venture) {
          const milestoneTitle = `Completed Venture: ${venture.name}`;
          if (!prev.workHistory.some((w) => w.title === milestoneTitle)) {
            nextHistory = [
              {
                id: createId('wh-vc'),
                title: milestoneTitle,
                domain: 'Ventures',
                date: formatTodayShort(),
                impact: `${venture.tasks.length}/${venture.tasks.length} tasks done`,
                detail: `Completed all checklist tasks for ${venture.name}.`,
                tier: 'legendary',
                sourceCategory: 'Venture',
                sourceEntityId: venture.id,
                projectTitle: venture.name,
                version: extractProjectVersion(venture.name).version,
                seedTasks: venture.tasks.map((t) => t.title),
              },
              ...prev.workHistory,
            ];
          }
        }

        return {
          ...nextState,
          workHistory: nextHistory,
        };
      });

      if (willCompleteVenture && venture && isFocusedVenture) {
        pushToast(
          `Focus Complete! "${venture.name}" moved to Trophies (+1 pt)`,
          'success'
        );
      } else if (willCompleteVenture && venture) {
        pushToast(
          `Trophy Earned! All tasks completed for ${venture.name} (+1 Trophy Point)`,
          'success'
        );
      } else if (willComplete && task) {
        pushToast(`+1 Trophy Point · Crossed off "${task.title}"`, 'success');
      }
    },
    [pushToast]
  );

  const deleteVentureTask = useCallback((ventureId: string, taskId: string) => {
    setState((prev) => ({
      ...prev,
      ventures: prev.ventures.map((v) =>
        v.id === ventureId
          ? { ...v, tasks: v.tasks.filter((t) => t.id !== taskId) }
          : v
      ),
    }));
  }, []);

  const logRelease = useCallback(
    (release: string, venture: string, impact: string) => {
      const trimmed = release.trim();
      if (!trimmed) return;
      const finalVenture = venture.trim() || stateRef.current.ventures[0]?.name || 'General Venture';
      const finalImpact = impact.trim() || '+1 deployment';
      const todayStr = formatTodayShort();
      setState((prev) => ({
        ...prev,
        shippedReleases: [
          {
            id: createId('rel'),
            release: trimmed,
            venture: finalVenture,
            impact: finalImpact,
            tone: 'success',
            date: todayStr,
          },
          ...prev.shippedReleases,
        ],
        workHistory: [
          {
            id: createId('wh-rel'),
            title: trimmed,
            domain: 'Ventures',
            date: todayStr,
            impact: finalImpact,
            detail: `Shipped production release for ${finalVenture}.`,
            tier: 'epic',
          },
          ...prev.workHistory,
        ],
      }));
      pushToast(`Shipped release logged: ${trimmed}`, 'success');
    },
    [pushToast]
  );

  const updateRelease = useCallback((releaseId: string, partial: Partial<ShippedRelease>) => {
    setState((prev) => ({
      ...prev,
      shippedReleases: prev.shippedReleases.map((r) =>
        r.id === releaseId ? { ...r, ...partial } : r
      ),
    }));
  }, []);

  const deleteRelease = useCallback((releaseId: string) => {
    setState((prev) => ({
      ...prev,
      shippedReleases: prev.shippedReleases.filter((r) => r.id !== releaseId),
    }));
  }, []);

  // Client Pipeline & Scope CRUD
  const addClientProject = useCallback(
    (project: Omit<ClientProject, 'id'>): string => {
      const id = createId('cp');
      setState((prev) => ({
        ...prev,
        clientProjects: [
          ...prev.clientProjects,
          {
            ...project,
            id,
            deliverables: project.deliverables ?? [],
            tasks: project.tasks ?? [],
            attachments: project.attachments ?? [],
          },
        ],
      }));
      pushToast(`Added project: ${project.title}`, 'success');
      return id;
    },
    [pushToast]
  );

  const updateClientProject = useCallback(
    (projectId: string, partial: Partial<ClientProject>) => {
      setState((prev) => ({
        ...prev,
        clientProjects: prev.clientProjects.map((p) =>
          p.id === projectId ? { ...p, ...partial } : p
        ),
      }));
      pushToast('Client project updated', 'primary');
    },
    [pushToast]
  );

  const deleteClientProject = useCallback(
    (projectId: string) => {
      const target = stateRef.current.clientProjects.find((p) => p.id === projectId);
      if (target?.attachments) {
        void deleteAttachmentBlobs(target.attachments, user?.uid ?? null);
      }
      setState((prev) => ({
        ...prev,
        clientProjects: prev.clientProjects.filter((p) => p.id !== projectId),
      }));
      pushToast('Client project removed', 'warning');
    },
    [pushToast, user?.uid]
  );

  const advanceClientProject = useCallback(
    (projectId: string) => {
      const preview = buildAdvanceClientProjectState(stateRef.current, projectId);
      const isFocusedDelivered =
        preview.nextStage === 'Delivered' &&
        stateRef.current.settings.primaryFocusCategory === 'Client' &&
        stateRef.current.settings.primaryFocusEntityId === projectId;

      setState((prev) => {
        const res = buildAdvanceClientProjectState(prev, projectId);
        if (
          res.nextStage === 'Delivered' &&
          prev.settings.primaryFocusCategory === 'Client' &&
          prev.settings.primaryFocusEntityId === projectId
        ) {
          const cleared = archiveAndClearCompletedFocus(res.nextState, 'Client', projectId);
          return cleared.nextState;
        }
        return res.nextState;
      });
      if (isFocusedDelivered && preview.movedTitle) {
        pushToast(
          `Focus Complete! "${preview.movedTitle}" moved to Trophies`,
          'success'
        );
      } else if (preview.movedTitle && preview.nextStage) {
        pushToast(`${preview.movedTitle} moved to ${preview.nextStage}`, 'primary');
      }
    },
    [pushToast]
  );

  const addClientDeliverable = useCallback(
    (projectId: string, deliverable: Omit<ClientDeliverable, 'id'>) => {
      const trimmed = deliverable.title.trim();
      if (!trimmed) return;
      setState((prev) => ({
        ...prev,
        clientProjects: prev.clientProjects.map((p) =>
          p.id === projectId
            ? {
                ...p,
                deliverables: [
                  ...(p.deliverables ?? []),
                  {
                    id: createId('cdel'),
                    title: trimmed,
                    description: deliverable.description?.trim() || undefined,
                    dueDate: deliverable.dueDate?.trim() || undefined,
                    completed: Boolean(deliverable.completed),
                  },
                ],
              }
            : p
        ),
      }));
      pushToast(`Added deliverable: ${trimmed}`, 'success');
    },
    [pushToast]
  );

  const toggleClientDeliverable = useCallback(
    (projectId: string, deliverableId: string) => {
      const current = stateRef.current;
      const targetProj = current.clientProjects.find((p) => p.id === projectId);
      const targetDeliv = targetProj?.deliverables?.find((d) => d.id === deliverableId);
      const willComplete = Boolean(targetDeliv && !targetDeliv.completed);

      const nextDelivs = (targetProj?.deliverables ?? []).map((d) =>
        d.id === deliverableId ? { ...d, completed: !d.completed } : d
      );
      const allDelivsDone =
        nextDelivs.length > 0 && nextDelivs.every((d) => d.completed);
      const allTasksDone =
        (targetProj?.tasks ?? []).length === 0 ||
        (targetProj?.tasks ?? []).every((t) => t.completed);
      const willCompleteAll = Boolean(targetProj && willComplete && allDelivsDone && allTasksDone);
      const isFocusedClient =
        current.settings.primaryFocusCategory === 'Client' &&
        current.settings.primaryFocusEntityId === projectId;

      setState((prev) => {
        const nextState: WorkspaceState = {
          ...prev,
          clientProjects: prev.clientProjects.map((p) =>
            p.id === projectId
              ? {
                  ...p,
                  deliverables: (p.deliverables ?? []).map((d) =>
                    d.id === deliverableId ? { ...d, completed: !d.completed } : d
                  ),
                }
              : p
          ),
        };

        if (
          prev.settings.primaryFocusCategory === 'Client' &&
          prev.settings.primaryFocusEntityId === projectId
        ) {
          const focusRes = archiveAndClearCompletedFocus(nextState, 'Client', projectId);
          if (focusRes.clearedProjectTitle) {
            return focusRes.nextState;
          }
        }

        let nextHistory = prev.workHistory;
        if (willCompleteAll && targetProj) {
          const milestoneTitle = `Completed Client Milestones: ${targetProj.title}`;
          if (!prev.workHistory.some((w) => w.title === milestoneTitle)) {
            nextHistory = [
              {
                id: createId('wh-cpdone'),
                title: milestoneTitle,
                domain: 'Clients',
                date: formatTodayShort(),
                impact: `${nextDelivs.length} deliverables done`,
                detail: `Completed all deliverables & project tasks for ${targetProj.client}.`,
                tier: 'epic',
                sourceCategory: 'Client',
                sourceEntityId: targetProj.id,
                projectTitle: targetProj.title,
                version: extractProjectVersion(targetProj.title).version,
                seedTasks: [
                  ...nextDelivs.map((d) => d.title),
                  ...(targetProj.tasks ?? []).map((t) => t.title),
                ],
              },
              ...prev.workHistory,
            ];
          }
        }
        return {
          ...nextState,
          workHistory: nextHistory,
        };
      });

      if (willCompleteAll && targetProj && isFocusedClient) {
        pushToast(
          `Focus Complete! "${targetProj.title}" moved to Trophies (+1 pt)`,
          'success'
        );
      } else if (willCompleteAll && targetProj) {
        pushToast(
          `Milestone Reached! All items done for ${targetProj.title} (+1 Trophy Point)`,
          'success'
        );
      } else if (willComplete && targetDeliv) {
        pushToast(`+1 Trophy Point · Deliverable "${targetDeliv.title}"`, 'success');
      }
    },
    [pushToast]
  );

  const updateClientDeliverable = useCallback(
    (projectId: string, deliverableId: string, partial: Partial<ClientDeliverable>) => {
      setState((prev) => ({
        ...prev,
        clientProjects: prev.clientProjects.map((p) =>
          p.id === projectId
            ? {
                ...p,
                deliverables: (p.deliverables ?? []).map((d) =>
                  d.id === deliverableId ? { ...d, ...partial } : d
                ),
              }
            : p
        ),
      }));
      pushToast('Deliverable updated', 'primary');
    },
    [pushToast]
  );

  const deleteClientDeliverable = useCallback((projectId: string, deliverableId: string) => {
    setState((prev) => ({
      ...prev,
      clientProjects: prev.clientProjects.map((p) =>
        p.id === projectId
          ? {
              ...p,
              deliverables: (p.deliverables ?? []).filter((d) => d.id !== deliverableId),
            }
          : p
      ),
    }));
  }, []);

  const addClientTask = useCallback(
    (projectId: string, title: string) => {
      const trimmed = title.trim();
      if (!trimmed) return;
      setState((prev) => ({
        ...prev,
        clientProjects: prev.clientProjects.map((p) =>
          p.id === projectId
            ? {
                ...p,
                tasks: [
                  ...(p.tasks ?? []),
                  { id: createId('ct'), title: trimmed, completed: false },
                ],
              }
            : p
        ),
      }));
      pushToast(`Added project task: ${trimmed}`, 'primary');
    },
    [pushToast]
  );

  const toggleClientTask = useCallback(
    (projectId: string, taskId: string) => {
      const current = stateRef.current;
      const targetProj = current.clientProjects.find((p) => p.id === projectId);
      const targetTask = targetProj?.tasks?.find((t) => t.id === taskId);
      const willComplete = Boolean(targetTask && !targetTask.completed);
      const nextTasks = (targetProj?.tasks ?? []).map((t) =>
        t.id === taskId ? { ...t, completed: !t.completed } : t
      );
      const allTasksDone = nextTasks.length > 0 && nextTasks.every((t) => t.completed);
      const allDelivsDone =
        (targetProj?.deliverables ?? []).length === 0 ||
        (targetProj?.deliverables ?? []).every((d) => d.completed);
      const willCompleteAll = Boolean(targetProj && willComplete && allTasksDone && allDelivsDone);
      const isFocusedClient =
        current.settings.primaryFocusCategory === 'Client' &&
        current.settings.primaryFocusEntityId === projectId;

      setState((prev) => {
        const nextState: WorkspaceState = {
          ...prev,
          clientProjects: prev.clientProjects.map((p) =>
            p.id === projectId
              ? {
                  ...p,
                  tasks: (p.tasks ?? []).map((t) =>
                    t.id === taskId ? { ...t, completed: !t.completed } : t
                  ),
                }
              : p
          ),
        };

        if (
          prev.settings.primaryFocusCategory === 'Client' &&
          prev.settings.primaryFocusEntityId === projectId
        ) {
          const focusRes = archiveAndClearCompletedFocus(nextState, 'Client', projectId);
          if (focusRes.clearedProjectTitle) {
            return focusRes.nextState;
          }
        }

        let nextHistory = prev.workHistory;
        if (willCompleteAll && targetProj) {
          const milestoneTitle = `Completed Client Milestones: ${targetProj.title}`;
          if (!prev.workHistory.some((w) => w.title === milestoneTitle)) {
            nextHistory = [
              {
                id: createId('wh-cpdone'),
                title: milestoneTitle,
                domain: 'Clients',
                date: formatTodayShort(),
                impact: `${nextTasks.length} tasks done`,
                detail: `Completed all deliverables & project tasks for ${targetProj.client}.`,
                tier: 'epic',
                sourceCategory: 'Client',
                sourceEntityId: targetProj.id,
                projectTitle: targetProj.title,
                version: extractProjectVersion(targetProj.title).version,
                seedTasks: [
                  ...(targetProj.deliverables ?? []).map((d) => d.title),
                  ...nextTasks.map((t) => t.title),
                ],
              },
              ...prev.workHistory,
            ];
          }
        }
        return {
          ...nextState,
          workHistory: nextHistory,
        };
      });

      if (willCompleteAll && targetProj && isFocusedClient) {
        pushToast(
          `Focus Complete! "${targetProj.title}" moved to Trophies (+1 pt)`,
          'success'
        );
      } else if (willCompleteAll && targetProj) {
        pushToast(
          `Milestone Reached! All items done for ${targetProj.title} (+1 Trophy Point)`,
          'success'
        );
      } else if (willComplete && targetTask) {
        pushToast(`+1 Trophy Point · Crossed off "${targetTask.title}"`, 'success');
      }
    },
    [pushToast]
  );

  const deleteClientTask = useCallback((projectId: string, taskId: string) => {
    setState((prev) => ({
      ...prev,
      clientProjects: prev.clientProjects.map((p) =>
        p.id === projectId
          ? {
              ...p,
              tasks: (p.tasks ?? []).filter((t) => t.id !== taskId),
            }
          : p
      ),
    }));
  }, []);

  const resolveScopeCreep = useCallback(
    (itemId: string, action: 'add-on-scoped' | 'deferred' | 'pending') => {
      setState((prev) => {
        const target = prev.scopeCreepItems.find((i) => i.id === itemId);
        const nextHistory =
          action === 'add-on-scoped' && target
            ? [
                {
                  id: createId('wh-sc'),
                  title: `Protected Sprint Scope: ${target.title}`,
                  domain: 'Clients' as const,
                  date: formatTodayShort(),
                  impact: `+${target.hours}h isolated`,
                  detail: `Separated ${target.hours}h scope creep request from ${target.client} into a formal Phase 3 add-on.`,
                  tier: 'epic' as const,
                },
                ...prev.workHistory,
              ]
            : prev.workHistory;
        return {
          ...prev,
          scopeCreepItems: prev.scopeCreepItems.map((item) =>
            item.id === itemId ? { ...item, status: action } : item
          ),
          workHistory: nextHistory,
        };
      });
      if (action === 'add-on-scoped') {
        pushToast('Formal Phase 3 add-on logged and separated from sprint', 'success');
      } else if (action === 'deferred') {
        pushToast('Scope request deferred to Phase 3 backlog', 'primary');
      } else {
        pushToast('Scope request reopened', 'warning');
      }
    },
    [pushToast]
  );

  const addScopeCreep = useCallback(
    (title: string, client: string, hours: number) => {
      const trimmed = title.trim();
      if (!trimmed) return;
      setState((prev) => ({
        ...prev,
        scopeCreepItems: [
          ...prev.scopeCreepItems,
          {
            id: createId('sc'),
            title: trimmed,
            client: client.trim() || prev.clientProjects[0]?.client || 'General Client',
            hours: hours || 3,
            status: 'pending',
          },
        ],
      }));
      pushToast(`Scope creep flagged: ${trimmed}`, 'warning');
    },
    [pushToast]
  );

  const updateScopeCreep = useCallback((itemId: string, partial: Partial<ScopeCreepItem>) => {
    setState((prev) => ({
      ...prev,
      scopeCreepItems: prev.scopeCreepItems.map((item) =>
        item.id === itemId ? { ...item, ...partial } : item
      ),
    }));
  }, []);

  const deleteScopeCreep = useCallback((itemId: string) => {
    setState((prev) => ({
      ...prev,
      scopeCreepItems: prev.scopeCreepItems.filter((item) => item.id !== itemId),
    }));
  }, []);

  // Personal Wellness & Habit Tracker CRUD
  const addHabit = useCallback(
    (input: {
      name: string;
      kind: HabitKind;
      targetLabel?: string;
      tone?: HabitItem['tone'];
    }) => {
      const trimmed = input.name.trim();
      if (!trimmed) return;
      const newHabit: HabitItem = {
        id: createId('hab'),
        name: trimmed,
        kind: input.kind,
        streakDays: 0,
        bestStreakDays: 0,
        winsCount: 0,
        cravingsResisted: 0,
        lastCheckedDate: '',
        targetLabel: input.targetLabel?.trim() || undefined,
        tone: input.tone ?? (input.kind === 'quit' ? 'success' : 'primary'),
      };
      setState((prev) => ({
        ...prev,
        habits: [newHabit, ...prev.habits],
      }));
      pushToast(`Habit added: ${trimmed}`, 'success');
    },
    [pushToast]
  );

  const updateHabit = useCallback(
    (habitId: string, partial: Partial<HabitItem>) => {
      setState((prev) => ({
        ...prev,
        habits: prev.habits.map((h) => {
          if (h.id !== habitId) return h;
          const nextStreak =
            typeof partial.streakDays === 'number'
              ? Math.max(0, Math.round(partial.streakDays))
              : h.streakDays;
          const nextBest = Math.max(
            nextStreak,
            typeof partial.bestStreakDays === 'number'
              ? Math.max(0, Math.round(partial.bestStreakDays))
              : h.bestStreakDays
          );
          return {
            ...h,
            ...partial,
            streakDays: nextStreak,
            bestStreakDays: nextBest,
            winsCount:
              typeof partial.winsCount === 'number'
                ? Math.max(0, Math.round(partial.winsCount))
                : h.winsCount,
            cravingsResisted:
              typeof partial.cravingsResisted === 'number'
                ? Math.max(0, Math.round(partial.cravingsResisted))
                : h.cravingsResisted,
          };
        }),
      }));
      pushToast('Habit updated', 'primary');
    },
    [pushToast]
  );

  const deleteHabit = useCallback(
    (habitId: string) => {
      setState((prev) => ({
        ...prev,
        habits: prev.habits.filter((h) => h.id !== habitId),
      }));
      pushToast('Habit removed', 'warning');
    },
    [pushToast]
  );

  const logHabitWin = useCallback(
    (habitId: string) => {
      const today = getTodayDateInput();
      let habitLabel = 'Habit';
      let nextStreakVal = 0;
      setState((prev) => ({
        ...prev,
        habits: prev.habits.map((h) => {
          if (h.id !== habitId) return h;
          habitLabel = h.name;
          const alreadyCheckedToday = h.lastCheckedDate === today;
          const nextStreak = alreadyCheckedToday ? h.streakDays : h.streakDays + 1;
          nextStreakVal = nextStreak;
          return {
            ...h,
            streakDays: nextStreak,
            bestStreakDays: Math.max(h.bestStreakDays, nextStreak),
            winsCount: h.winsCount + 1,
            lastCheckedDate: today,
          };
        }),
      }));
      pushToast(`${habitLabel}: win logged (${nextStreakVal}d streak)`, 'success');
    },
    [pushToast]
  );

  const logHabitCravingResisted = useCallback(
    (habitId: string) => {
      let habitLabel = 'Habit';
      setState((prev) => {
        const target = prev.habits.find((h) => h.id === habitId);
        if (target) habitLabel = target.name;
        return {
          ...prev,
          habits: prev.habits.map((h) =>
            h.id === habitId
              ? {
                  ...h,
                  cravingsResisted: h.cravingsResisted + 1,
                  winsCount: h.winsCount + 1,
                }
              : h
          ),
          habitTriggers: [
            {
              id: createId('ht'),
              title: `${habitLabel} urge resisted`,
              replacement: 'Redirected urge into positive action',
              badgeText: 'Craving Beaten',
              tone: 'success',
              habitName: habitLabel,
            },
            ...prev.habitTriggers.slice(0, 29),
          ],
        };
      });
      pushToast(`${habitLabel}: craving resisted (+1 win)`, 'success');
    },
    [pushToast]
  );

  const resetHabitStreak = useCallback(
    (habitId: string) => {
      setState((prev) => ({
        ...prev,
        habits: prev.habits.map((h) =>
          h.id === habitId
            ? {
                ...h,
                streakDays: 0,
                lastCheckedDate: '',
              }
            : h
        ),
      }));
      pushToast('Habit streak reset (best streak preserved)', 'warning');
    },
    [pushToast]
  );

  const updateStreaks = useCallback(
    (partial: {
      gymRunStreakDays?: number;
      academicsStreakDays?: number;
    }) => {
      setState((prev) => ({
        ...prev,
        ...partial,
      }));
      pushToast('Streaks updated', 'success');
    },
    [pushToast]
  );

  const toggleTrainingDay = useCallback((dayId: string) => {
    setState((prev) => ({
      ...prev,
      trainingDays: prev.trainingDays.map((d) =>
        d.id === dayId ? { ...d, completed: !d.completed } : d
      ),
    }));
  }, []);

  const updateTrainingDay = useCallback(
    (dayId: string, partial: Partial<TrainingDay>) => {
      setState((prev) => ({
        ...prev,
        trainingDays: prev.trainingDays.map((d) =>
          d.id === dayId ? { ...d, ...partial } : d
        ),
      }));
      pushToast('Training split day updated', 'primary');
    },
    [pushToast]
  );

  const incrementLiftWeight = useCallback(
    (liftId: string, delta: number) => {
      setState((prev) => ({
        ...prev,
        lifts: prev.lifts.map((l) =>
          l.id === liftId
            ? {
                ...l,
                weightKg: Math.max(0, Math.round((l.weightKg + delta) * 10) / 10),
                deltaKg: Math.round((l.deltaKg + delta) * 10) / 10,
                accent: 'success',
              }
            : l
        ),
      }));
      pushToast(`Logged ${delta > 0 ? `+${delta}` : delta} kg progression`, 'success');
    },
    [pushToast]
  );

  const addLift = useCallback(
    (name: string, weightKg: number, sets: number, reps: number) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      setState((prev) => ({
        ...prev,
        lifts: [
          ...prev.lifts,
          {
            id: createId('lift'),
            name: trimmed,
            weightKg: Math.max(0, weightKg || 60),
            sets: Math.max(1, Math.round(sets || 3)),
            reps: Math.max(1, Math.round(reps || 8)),
            deltaKg: 0,
            accent: 'primary',
          },
        ],
      }));
      pushToast(`Added lift: ${trimmed}`, 'success');
    },
    [pushToast]
  );

  const updateLift = useCallback((liftId: string, partial: Partial<LiftEntry>) => {
    setState((prev) => ({
      ...prev,
      lifts: prev.lifts.map((l) => (l.id === liftId ? { ...l, ...partial } : l)),
    }));
  }, []);

  const deleteLift = useCallback((liftId: string) => {
    setState((prev) => ({
      ...prev,
      lifts: prev.lifts.filter((l) => l.id !== liftId),
    }));
  }, []);

  const addHabitTrigger = useCallback(
    (title: string, replacement: string, badgeText: string, habitName?: string) => {
      const trimmed = title.trim();
      if (!trimmed) return;
      setState((prev) => ({
        ...prev,
        habitTriggers: [
          {
            id: createId('ht'),
            title: trimmed,
            replacement: replacement.trim() || 'Redirected cleanly',
            badgeText: badgeText.trim() || 'Resisted',
            tone: 'success',
            habitName: habitName?.trim() || undefined,
          },
          ...prev.habitTriggers,
        ],
      }));
      pushToast(`Logged habit trigger: ${trimmed}`, 'success');
    },
    [pushToast]
  );

  const deleteHabitTrigger = useCallback((triggerId: string) => {
    setState((prev) => ({
      ...prev,
      habitTriggers: prev.habitTriggers.filter((h) => h.id !== triggerId),
    }));
  }, []);

  // Waitlist CRUD
  const promoteIdeaToFocusSlot = useCallback(
    (ideaId: string) => {
      const target = stateRef.current.waitlistIdeas.find((i) => i.id === ideaId);
      setState((prev) => buildPromoteIdeaState(prev, ideaId));
      pushToast(
        target
          ? `Promoted "${target.title}" to Primary Focus`
          : 'Idea promoted to Primary Focus',
        'primary'
      );
    },
    [pushToast]
  );

  const addWaitlistIdea = useCallback(
    (
      title: string,
      domain = 'Ventures',
      impact: 'High Impact' | 'Med Impact' = 'High Impact',
      effort: EffortTier | 'Med Effort' = 'Low Effort',
      quadrant?: WaitlistIdea['quadrant'],
      statusBadge?: string,
      tasks?: SubtaskItem[]
    ): string => {
      const trimmed = title.trim();
      if (!trimmed) return '';
      const id = createId('idea');
      const normalizedEffort = normalizeEffortTier(effort);
      const roi =
        impact === 'High Impact' && normalizedEffort === 'Low Effort'
          ? 9.2
          : impact === 'High Impact'
          ? 8.4
          : 7.4;
      const resolvedQuadrant: WaitlistIdea['quadrant'] =
        quadrant ??
        (impact === 'High Impact' && normalizedEffort === 'Low Effort' ? 'quick-win' : 'queue');
      const newIdea: WaitlistIdea = {
        id,
        title: trimmed,
        domain,
        summary: `${domain} · ${normalizedEffort}`,
        quadrant: resolvedQuadrant,
        impact,
        effort: normalizedEffort,
        roiScore: roi,
        statusBadge,
        promoted: false,
        tasks: tasks && tasks.length > 0 ? tasks : [],
        attachments: [],
      };
      setState((prev) => {
        const nextIdeas = [newIdea, ...prev.waitlistIdeas];
        return {
          ...prev,
          waitlistIdeas: nextIdeas,
          parkedIdeaCount: countUnpromotedIdeas(nextIdeas),
        };
      });
      pushToast(`Parked to Idea/Project Waitlist: "${trimmed}"`, 'primary');
      return id;
    },
    [pushToast]
  );

  const updateWaitlistIdea = useCallback(
    (ideaId: string, partial: Partial<WaitlistIdea>) => {
      setState((prev) => {
        const nextIdeas = prev.waitlistIdeas.map((i) =>
          i.id === ideaId ? { ...i, ...partial } : i
        );
        return {
          ...prev,
          waitlistIdeas: nextIdeas,
          parkedIdeaCount: countUnpromotedIdeas(nextIdeas),
        };
      });
      pushToast('Idea updated', 'primary');
    },
    [pushToast]
  );

  const deleteWaitlistIdea = useCallback(
    (ideaId: string) => {
      const target = stateRef.current.waitlistIdeas.find((i) => i.id === ideaId);
      if (target?.attachments) {
        void deleteAttachmentBlobs(target.attachments, user?.uid ?? null);
      }
      setState((prev) => {
        const nextIdeas = prev.waitlistIdeas.filter((i) => i.id !== ideaId);
        return {
          ...prev,
          waitlistIdeas: nextIdeas,
          parkedIdeaCount: countUnpromotedIdeas(nextIdeas),
        };
      });
      pushToast('Idea removed from waitlist', 'warning');
    },
    [pushToast, user?.uid]
  );

  const addEntityAttachment = useCallback(
    async (
      domain: AttachmentEntityDomain,
      entityId: string,
      item: Omit<AttachmentItem, 'id'>,
      file?: File
    ): Promise<boolean> => {
      const trimmedName = item.name.trim().slice(0, 200);
      if (!trimmedName) {
        pushToast('Attachment name is required', 'warning');
        return false;
      }

      let normalizedMeta = item.meta.trim();
      let resolvedStoragePath = item.storagePath;
      let syncedToCloud = false;

      if (item.type === 'link') {
        const validUrl = normalizeExternalUrl(normalizedMeta);
        if (!validUrl) {
          pushToast('Please enter a valid http:// or https:// link URL', 'warning');
          return false;
        }
        normalizedMeta = validUrl;
      } else if (file) {
        const validation = validateUploadFile(file);
        if (!validation.ok) {
          pushToast(validation.reason, 'warning');
          return false;
        }
        if (item.storageKey) {
          const saveResult = await saveAttachmentBlob(item.storageKey, file, {
            ownerUid: user?.uid ?? null,
            uploadToCloud: Boolean(user?.uid && emailVerified),
          });
          if (!saveResult.ok) {
            pushToast('Storage unavailable — could not save file', 'warning');
            return false;
          }
          resolvedStoragePath = saveResult.storagePath ?? resolvedStoragePath;
          syncedToCloud = saveResult.syncedToCloud;
        }
      }

      const attachment: AttachmentItem = {
        ...item,
        id: createId('att'),
        name: trimmedName,
        meta: normalizedMeta,
        ...(resolvedStoragePath ? { storagePath: resolvedStoragePath } : {}),
      };

      const appendToList = <T extends { id: string; attachments?: AttachmentItem[] }>(
        list: T[]
      ): T[] =>
        list.map((entry) => {
          if (entry.id !== entityId) return entry;
          const existing = entry.attachments ?? [];
          if (existing.length >= 30) return entry;
          return { ...entry, attachments: [...existing, attachment] };
        });

      setState((prev) => {
        if (domain === 'venture') {
          return { ...prev, ventures: appendToList(prev.ventures) };
        }
        if (domain === 'waitlist') {
          return { ...prev, waitlistIdeas: appendToList(prev.waitlistIdeas) };
        }
        if (domain === 'client') {
          return { ...prev, clientProjects: appendToList(prev.clientProjects) };
        }
        return { ...prev, academicUnits: appendToList(prev.academicUnits) };
      });

      pushToast(
        file && syncedToCloud
          ? `Uploaded "${trimmedName}" to Supabase`
          : `Attached "${trimmedName}"`,
        'success'
      );
      return true;
    },
    [emailVerified, pushToast, user?.uid]
  );

  const deleteEntityAttachment = useCallback(
    async (
      domain: AttachmentEntityDomain,
      entityId: string,
      attachmentId: string
    ): Promise<void> => {
      const current = stateRef.current;
      const list =
        domain === 'venture'
          ? current.ventures
          : domain === 'waitlist'
          ? current.waitlistIdeas
          : domain === 'client'
          ? current.clientProjects
          : current.academicUnits;
      const entity = list.find((e) => e.id === entityId);
      const target = entity?.attachments?.find((a) => a.id === attachmentId);
      if (target?.storageKey || target?.storagePath) {
        await deleteAttachmentBlob(target.storageKey, target.storagePath, user?.uid ?? null);
      }

      const removeFromList = <T extends { id: string; attachments?: AttachmentItem[] }>(
        items: T[]
      ): T[] =>
        items.map((entry) =>
          entry.id === entityId
            ? {
                ...entry,
                attachments: (entry.attachments ?? []).filter((a) => a.id !== attachmentId),
              }
            : entry
        );

      setState((prev) => {
        if (domain === 'venture') {
          return { ...prev, ventures: removeFromList(prev.ventures) };
        }
        if (domain === 'waitlist') {
          return { ...prev, waitlistIdeas: removeFromList(prev.waitlistIdeas) };
        }
        if (domain === 'client') {
          return { ...prev, clientProjects: removeFromList(prev.clientProjects) };
        }
        return { ...prev, academicUnits: removeFromList(prev.academicUnits) };
      });

      pushToast('Attachment removed', 'warning');
    },
    [pushToast, user?.uid]
  );

  // History & Milestones CRUD
  const logMilestone = useCallback(
    (
      title: string,
      domain: WorkHistoryEntry['domain'],
      impact: string,
      detail = 'Recorded manually in Achievement Vault.',
      tier: WorkHistoryEntry['tier'] = 'epic'
    ) => {
      const trimmed = title.trim();
      if (!trimmed) return;
      setState((prev) => ({
        ...prev,
        workHistory: [
          {
            id: createId('wh'),
            title: trimmed,
            domain,
            date: formatTodayShort(),
            impact: impact.trim() || 'Milestone Verified',
            detail: detail.trim() || 'Recorded manually in Achievement Vault.',
            tier,
          },
          ...prev.workHistory,
        ],
      }));
      pushToast(`Achievement unlocked & logged: "${trimmed}"`, 'success');
    },
    [pushToast]
  );

  const updateWorkHistoryEntry = useCallback(
    (entryId: string, partial: Partial<WorkHistoryEntry>) => {
      setState((prev) => ({
        ...prev,
        workHistory: prev.workHistory.map((w) => (w.id === entryId ? { ...w, ...partial } : w)),
      }));
      pushToast('History entry updated', 'primary');
    },
    [pushToast]
  );

  const deleteWorkHistoryEntry = useCallback(
    (entryId: string) => {
      setState((prev) => ({
        ...prev,
        workHistory: prev.workHistory.filter((w) => w.id !== entryId),
      }));
      pushToast('History entry deleted', 'warning');
    },
    [pushToast]
  );

  const continueTrophyProject = useCallback(
    (entryId: string) => {
      const preview = continueTrophyProjectState(stateRef.current, entryId);
      setState((prev) => continueTrophyProjectState(prev, entryId).nextState);
      if (preview.title) {
        pushToast(`Resumed "${preview.title}" on Focus screen`, 'primary');
      }
    },
    [pushToast]
  );

  const buildOnTrophyProject = useCallback(
    (entryId: string, newTasks: string[], nextTitle?: string) => {
      const preview = buildOnTrophyProjectState(stateRef.current, entryId, newTasks, nextTitle);
      setState((prev) => buildOnTrophyProjectState(prev, entryId, newTasks, nextTitle).nextState);
      if (preview.title) {
        pushToast(
          `Added ${preview.addedCount} follow-up task${preview.addedCount === 1 ? '' : 's'} onto "${preview.title}" & opened Focus`,
          'success'
        );
      }
    },
    [pushToast]
  );

  const createNewVersionFromTrophy = useCallback(
    (entryId: string, customVersionTitle?: string, customTasks?: string[]) => {
      const preview = createNewVersionFromTrophyState(
        stateRef.current,
        entryId,
        customVersionTitle,
        customTasks
      );
      setState(
        (prev) =>
          createNewVersionFromTrophyState(prev, entryId, customVersionTitle, customTasks).nextState
      );
      if (preview.versionTitle) {
        pushToast(`Launched new version "${preview.versionTitle}" on Focus screen`, 'success');
      }
    },
    [pushToast]
  );

  const handleQuickCapture = useCallback(
    (input: string) => {
      const trimmed = input.trim();
      if (!trimmed) return;
      const route = stateRef.current.activeRoute;
      if (route === 'school') {
        addStudyBlock(trimmed, 25);
      } else if (route === 'clients') {
        addScopeCreep(trimmed, stateRef.current.clientProjects[0]?.client || 'General Client', 2);
      } else if (route === 'ventures') {
        logRelease(trimmed, stateRef.current.ventures[0]?.name || 'General Venture', '+1 milestone');
      } else if (route === 'wellness') {
        addHabitTrigger(trimmed, 'Logged via Quick Capture', 'Logged');
      } else if (route === 'history') {
        logMilestone(trimmed, 'Focus', 'Milestone Verified', 'Logged via Quick Capture.', 'epic');
      } else {
        addWaitlistIdea(trimmed, 'General', 'High Impact', 'Low Effort');
      }
    },
    [addStudyBlock, addScopeCreep, logRelease, addHabitTrigger, addWaitlistIdea, logMilestone]
  );

  const acknowledgeNotification = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      acknowledgedNotifications: prev.acknowledgedNotifications.includes(id)
        ? prev.acknowledgedNotifications
        : [...prev.acknowledgedNotifications, id],
    }));
  }, []);

  // Platform Alarms (persisted inside WorkspaceState -> Supabase)
  const addPlatformAlarm = useCallback(
    (title: string, triggerAtIso: string, syncedToCalendar = false) => {
      const trimmed = title.trim();
      if (!trimmed) return;
      const newAlarm: PlatformAlarm = {
        id: createId('alarm'),
        title: trimmed,
        triggerAtIso,
        status: 'scheduled',
        syncedToCalendar,
      };
      setState((prev) => ({
        ...prev,
        platformAlarms: [newAlarm, ...prev.platformAlarms].sort(
          (a, b) => new Date(a.triggerAtIso).getTime() - new Date(b.triggerAtIso).getTime()
        ),
      }));
      pushToast(
        `Alarm set for ${new Date(triggerAtIso).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        })}`,
        'success'
      );
    },
    [pushToast]
  );

  const snoozePlatformAlarm = useCallback(
    (alarmId: string, minutes = 5) => {
      const nextTime = new Date(Date.now() + minutes * 60 * 1000).toISOString();
      setState((prev) => ({
        ...prev,
        platformAlarms: prev.platformAlarms.map((a) =>
          a.id === alarmId ? { ...a, status: 'scheduled', triggerAtIso: nextTime } : a
        ),
      }));
      pushToast(`Alarm snoozed for ${minutes} minutes`, 'primary');
    },
    [pushToast]
  );

  const dismissPlatformAlarm = useCallback((alarmId: string) => {
    setState((prev) => ({
      ...prev,
      platformAlarms: prev.platformAlarms.map((a) =>
        a.id === alarmId ? { ...a, status: 'dismissed' } : a
      ),
    }));
  }, []);

  const removePlatformAlarm = useCallback((alarmId: string) => {
    setState((prev) => ({
      ...prev,
      platformAlarms: prev.platformAlarms.filter((a) => a.id !== alarmId),
    }));
  }, []);

  const markPlatformAlarmsRinging = useCallback((alarmIds: string[]) => {
    if (alarmIds.length === 0) return;
    const dueSet = new Set(alarmIds);
    setState((prev) => ({
      ...prev,
      platformAlarms: prev.platformAlarms.map((a) =>
        dueSet.has(a.id) ? { ...a, status: 'ringing' } : a
      ),
    }));
  }, []);

  // Computed Metrics
  const lockedProjectProgress = useMemo(() => computePrimaryFocusProgress(state), [state]);

  const pendingScopeItems = useMemo(
    () => state.scopeCreepItems.filter((item) => item.status === 'pending'),
    [state.scopeCreepItems]
  );

  const pendingScopeCount = pendingScopeItems.length;
  const pendingScopeHours = pendingScopeItems.reduce((sum, i) => sum + i.hours, 0);

  const activePipelineHours = useMemo(
    () =>
      state.clientProjects
        .filter((p) => p.stage !== 'Delivered')
        .reduce((sum, p) => sum + p.effortHours, 0),
    [state.clientProjects]
  );

  const longestVentureDaysActive = useMemo(
    () =>
      state.ventures.reduce(
        (maxDays, v) => Math.max(maxDays, computeVentureDaysActive(v.startedAt)),
        0
      ),
    [state.ventures]
  );

  const totalVentureTasksCount = useMemo(
    () => state.ventures.reduce((sum, v) => sum + v.tasks.length, 0),
    [state.ventures]
  );

  const totalVentureTasksDone = useMemo(
    () =>
      state.ventures.reduce(
        (sum, v) => sum + v.tasks.filter((t) => t.completed).length,
        0
      ),
    [state.ventures]
  );

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      state,
      getLatestState,
      setActiveRoute,
      toggleFocusLock,
      toggleDrawer,
      setTunnelVisionOpen,
      setSettingsOpen,
      commandPaletteOpen,
      setCommandPaletteOpen,
      weeklyReviewOpen,
      setWeeklyReviewOpen,
      updateSettings,
      promoteToPrimaryFocus,
      resetWorkspace,
      importWorkspacePayload,
      v1SyncHealth,
      forceSyncV1Now,
      selectTask,
      togglePriorityTask,
      addPriorityTask,
      updatePriorityTask,
      deletePriorityTask,
      deferTaskToWaitlist,
      carryOverToFocus,
      clearCompletedPriorityTasks,
      toggleSubtask,
      addSubtask,
      deleteSubtask,
      addAttachment,
      addTaskFileAttachment,
      deleteAttachment,
      cycleReminderState,
      updateScratchpad,
      addAcademicUnit,
      updateAcademicUnit,
      deleteAcademicUnit,
      toggleAssignment,
      addAssignment,
      deleteAssignment,
      addAcademicDeliverable,
      toggleAcademicDeliverable,
      updateAcademicDeliverable,
      deleteAcademicDeliverable,
      toggleStudyBlock,
      addStudyBlock,
      updateStudyBlock,
      deleteStudyBlock,
      addVenture,
      updateVenture,
      deleteVenture,
      addVentureTask,
      toggleVentureTask,
      deleteVentureTask,
      logRelease,
      updateRelease,
      deleteRelease,
      addClientProject,
      updateClientProject,
      deleteClientProject,
      advanceClientProject,
      addClientDeliverable,
      toggleClientDeliverable,
      updateClientDeliverable,
      deleteClientDeliverable,
      addClientTask,
      toggleClientTask,
      deleteClientTask,
      resolveScopeCreep,
      addScopeCreep,
      updateScopeCreep,
      deleteScopeCreep,
      addHabit,
      updateHabit,
      deleteHabit,
      logHabitWin,
      logHabitCravingResisted,
      resetHabitStreak,
      updateStreaks,
      toggleTrainingDay,
      updateTrainingDay,
      incrementLiftWeight,
      addLift,
      updateLift,
      deleteLift,
      addHabitTrigger,
      deleteHabitTrigger,
      promoteIdeaToFocusSlot,
      addWaitlistIdea,
      updateWaitlistIdea,
      deleteWaitlistIdea,
      addEntityAttachment,
      deleteEntityAttachment,
      handleQuickCapture,
      acknowledgeNotification,
      logMilestone,
      updateWorkHistoryEntry,
      deleteWorkHistoryEntry,
      continueTrophyProject,
      buildOnTrophyProject,
      createNewVersionFromTrophy,
      addPlatformAlarm,
      snoozePlatformAlarm,
      dismissPlatformAlarm,
      removePlatformAlarm,
      markPlatformAlarmsRinging,
      lockedProjectProgress,
      pendingScopeCount,
      pendingScopeHours,
      activePipelineHours,
      longestVentureDaysActive,
      totalVentureTasksDone,
      totalVentureTasksCount,
      toasts,
      pushToast,
    }),
    [
      state,
      getLatestState,
      setActiveRoute,
      toggleFocusLock,
      toggleDrawer,
      setTunnelVisionOpen,
      setSettingsOpen,
      commandPaletteOpen,
      weeklyReviewOpen,
      updateSettings,
      promoteToPrimaryFocus,
      resetWorkspace,
      importWorkspacePayload,
      v1SyncHealth,
      forceSyncV1Now,
      selectTask,
      togglePriorityTask,
      addPriorityTask,
      updatePriorityTask,
      deletePriorityTask,
      deferTaskToWaitlist,
      carryOverToFocus,
      clearCompletedPriorityTasks,
      toggleSubtask,
      addSubtask,
      deleteSubtask,
      addAttachment,
      addTaskFileAttachment,
      deleteAttachment,
      cycleReminderState,
      updateScratchpad,
      addAcademicUnit,
      updateAcademicUnit,
      deleteAcademicUnit,
      toggleAssignment,
      addAssignment,
      deleteAssignment,
      addAcademicDeliverable,
      toggleAcademicDeliverable,
      updateAcademicDeliverable,
      deleteAcademicDeliverable,
      toggleStudyBlock,
      addStudyBlock,
      updateStudyBlock,
      deleteStudyBlock,
      addVenture,
      updateVenture,
      deleteVenture,
      addVentureTask,
      toggleVentureTask,
      deleteVentureTask,
      logRelease,
      updateRelease,
      deleteRelease,
      addClientProject,
      updateClientProject,
      deleteClientProject,
      advanceClientProject,
      addClientDeliverable,
      toggleClientDeliverable,
      updateClientDeliverable,
      deleteClientDeliverable,
      addClientTask,
      toggleClientTask,
      deleteClientTask,
      resolveScopeCreep,
      addScopeCreep,
      updateScopeCreep,
      deleteScopeCreep,
      addHabit,
      updateHabit,
      deleteHabit,
      logHabitWin,
      logHabitCravingResisted,
      resetHabitStreak,
      updateStreaks,
      toggleTrainingDay,
      updateTrainingDay,
      incrementLiftWeight,
      addLift,
      updateLift,
      deleteLift,
      addHabitTrigger,
      deleteHabitTrigger,
      promoteIdeaToFocusSlot,
      addWaitlistIdea,
      updateWaitlistIdea,
      deleteWaitlistIdea,
      addEntityAttachment,
      deleteEntityAttachment,
      handleQuickCapture,
      acknowledgeNotification,
      logMilestone,
      updateWorkHistoryEntry,
      deleteWorkHistoryEntry,
      continueTrophyProject,
      buildOnTrophyProject,
      createNewVersionFromTrophy,
      addPlatformAlarm,
      snoozePlatformAlarm,
      dismissPlatformAlarm,
      removePlatformAlarm,
      markPlatformAlarmsRinging,
      lockedProjectProgress,
      pendingScopeCount,
      pendingScopeHours,
      activePipelineHours,
      longestVentureDaysActive,
      totalVentureTasksDone,
      totalVentureTasksCount,
      toasts,
      pushToast,
    ]
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
};

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used within a WorkspaceProvider');
  }
  return ctx;
}
