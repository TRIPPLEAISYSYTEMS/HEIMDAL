import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  clearCachedGoogleAccessToken,
  getCachedGoogleAccessToken,
  initGoogleWorkspaceAuth,
  signInWithGoogleWorkspace,
  signOutGoogleWorkspace,
  type GoogleWorkspaceUser,
} from '../lib/googleWorkspaceAuth';
import {
  createCalendarReminderEvent,
  createGoogleTask,
  deleteCalendarEvent,
  deleteGoogleTask,
  GoogleApiAuthError,
  GoogleCalendarEvent,
  GoogleCalendarReminderOverride,
  GoogleTaskItem,
  GoogleTaskList,
  listGoogleTaskLists,
  listGoogleTasks,
  listUpcomingCalendarEvents,
  updateCalendarEventReminders,
  updateGoogleTask,
} from '../lib/googleWorkspaceApi';
import { useWorkspace } from './WorkspaceContext';
import {
  GoogleConfirmDialog,
  PendingGoogleConfirmation,
} from '../components/GoogleConfirmDialog';
import { createId } from '../lib/id';

export interface PlatformAlarm {
  id: string;
  title: string;
  triggerAtIso: string;
  status: 'scheduled' | 'ringing' | 'dismissed';
  syncedToCalendar: boolean;
}

export type { GoogleWorkspaceUser };

interface GoogleWorkspaceContextValue {
  googleUser: GoogleWorkspaceUser | null;
  needsGoogleAuth: boolean;
  googleLoading: boolean;
  googleMutating: boolean;
  googleError: string | null;
  taskLists: GoogleTaskList[];
  selectedTaskListId: string;
  setSelectedTaskListId: (listId: string) => void;
  tasks: GoogleTaskItem[];
  events: GoogleCalendarEvent[];
  alarms: PlatformAlarm[];
  ringingAlarms: PlatformAlarm[];
  connectGoogleWorkspace: () => Promise<boolean>;
  disconnectGoogleWorkspace: () => Promise<void>;
  refreshWorkspaceData: () => Promise<void>;
  // Create actions (triggered directly by explicit form submit)
  addGoogleTask: (input: {
    title: string;
    notes?: string;
    dueIso?: string;
    listId?: string;
  }) => Promise<GoogleTaskItem | null>;
  scheduleCalendarReminder: (input: {
    summary: string;
    description?: string;
    startIso: string;
    endIso: string;
    overrides: GoogleCalendarReminderOverride[];
    alsoRingPlatformAlarm?: boolean;
  }) => Promise<GoogleCalendarEvent | null>;
  addPlatformAlarm: (title: string, triggerAtIso: string, syncedToCalendar?: boolean) => void;
  snoozeAlarm: (alarmId: string, minutes?: number) => void;
  dismissAlarm: (alarmId: string) => void;
  removeAlarm: (alarmId: string) => void;
  playAlarmChime: () => void;
  // Mutating / destructive actions (ALWAYS require explicit confirmation dialog first)
  requestToggleGoogleTask: (task: GoogleTaskItem) => void;
  requestEditGoogleTask: (
    task: GoogleTaskItem,
    patch: { title: string; notes?: string; due?: string | null }
  ) => void;
  requestDeleteGoogleTask: (task: GoogleTaskItem) => void;
  requestUpdateCalendarEventReminders: (
    event: GoogleCalendarEvent,
    overrides: GoogleCalendarReminderOverride[]
  ) => void;
  requestDeleteCalendarEvent: (event: GoogleCalendarEvent) => void;
}

const GoogleWorkspaceContext = createContext<GoogleWorkspaceContextValue | null>(null);

function playSynthesizedChime(): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [587.33, 880, 1174.66];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.16, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.48);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1500);
  } catch {
    // Ignore autoplay restriction errors
  }
}

export const GoogleWorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pushToast } = useWorkspace();

  const [googleUser, setGoogleUser] = useState<GoogleWorkspaceUser | null>(null);
  const [needsGoogleAuth, setNeedsGoogleAuth] = useState(true);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleMutating, setGoogleMutating] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);

  const [taskLists, setTaskLists] = useState<GoogleTaskList[]>([]);
  const [selectedTaskListId, setSelectedTaskListId] = useState<string>('@default');
  const [tasks, setTasks] = useState<GoogleTaskItem[]>([]);
  const [events, setEvents] = useState<GoogleCalendarEvent[]>([]);
  const [alarms, setAlarms] = useState<PlatformAlarm[]>([]);

  const [pendingConfirm, setPendingConfirm] = useState<PendingGoogleConfirmation | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const selectedListRef = useRef(selectedTaskListId);
  selectedListRef.current = selectedTaskListId;

  const alarmsRef = useRef(alarms);
  alarmsRef.current = alarms;

  const lastFetchedTokenRef = useRef<string | null>(null);

  const handleApiError = useCallback(
    (err: unknown, fallbackMessage: string) => {
      if (err instanceof GoogleApiAuthError) {
        lastFetchedTokenRef.current = null;
        clearCachedGoogleAccessToken();
        setNeedsGoogleAuth(true);
        setGoogleError(err.message);
        pushToast(err.message, 'warning');
        return;
      }
      const msg = err instanceof Error && err.message ? err.message : fallbackMessage;
      setGoogleError(msg);
      pushToast(msg, 'warning');
    },
    [pushToast]
  );

  const fetchAllWorkspaceData = useCallback(
    async (token: string, listIdOverride?: string) => {
      setGoogleLoading(true);
      setGoogleError(null);
      try {
        const targetListId = listIdOverride || selectedListRef.current || '@default';
        const [listsRes, tasksRes, eventsRes] = await Promise.all([
          listGoogleTaskLists(token),
          listGoogleTasks(token, targetListId),
          listUpcomingCalendarEvents(token, 25),
        ]);
        setTaskLists(listsRes);
        if (
          targetListId === '@default' &&
          listsRes.length > 0 &&
          !listsRes.some((l) => l.id === selectedListRef.current)
        ) {
          setSelectedTaskListId(listsRes[0].id);
        }
        setTasks(tasksRes);
        setEvents(eventsRes);
      } catch (err) {
        handleApiError(err, 'Unable to load Google Tasks and Calendar data.');
      } finally {
        setGoogleLoading(false);
      }
    },
    [handleApiError]
  );

  useEffect(() => {
    const unsubscribe = initGoogleWorkspaceAuth(
      (user, token) => {
        setGoogleUser(user);
        setNeedsGoogleAuth(false);
        if (lastFetchedTokenRef.current !== token) {
          lastFetchedTokenRef.current = token;
          void fetchAllWorkspaceData(token);
        }
      },
      (user) => {
        lastFetchedTokenRef.current = null;
        setGoogleUser(user);
        setNeedsGoogleAuth(true);
        if (!user) {
          setTaskLists([]);
          setTasks([]);
          setEvents([]);
        }
      }
    );
    return unsubscribe;
  }, [fetchAllWorkspaceData]);

  // Reload tasks when the user switches task list
  useEffect(() => {
    const token = getCachedGoogleAccessToken();
    if (!token || needsGoogleAuth) return;
    let active = true;
    setGoogleLoading(true);
    listGoogleTasks(token, selectedTaskListId)
      .then((res) => {
        if (active) setTasks(res);
      })
      .catch((err) => {
        if (active) handleApiError(err, 'Unable to load tasks for that list.');
      })
      .finally(() => {
        if (active) setGoogleLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedTaskListId, needsGoogleAuth, handleApiError]);

  // Clear Google Workspace session & state when the primary Heimdal account signs out
  useEffect(() => {
    const handlePrimarySignOut = () => {
      lastFetchedTokenRef.current = null;
      clearCachedGoogleAccessToken();
      void signOutGoogleWorkspace().catch(() => {});
      setGoogleUser(null);
      setNeedsGoogleAuth(true);
      setTaskLists([]);
      setSelectedTaskListId('@default');
      setTasks([]);
      setEvents([]);
      setAlarms([]);
      setPendingConfirm(null);
      setGoogleError(null);
    };
    window.addEventListener('heimdal:primary-signout', handlePrimarySignOut);
    return () => window.removeEventListener('heimdal:primary-signout', handlePrimarySignOut);
  }, []);

  // Platform alarm ticker (checks scheduled alarms every 5 seconds while app is open)
  useEffect(() => {
    const tick = () => {
      const nowMs = Date.now();
      const dueAlarms = alarmsRef.current.filter((alarm) => {
        if (alarm.status !== 'scheduled') return false;
        const triggerMs = new Date(alarm.triggerAtIso).getTime();
        return Number.isFinite(triggerMs) && triggerMs <= nowMs;
      });
      if (dueAlarms.length === 0) return;

      const dueIds = new Set(dueAlarms.map((a) => a.id));
      setAlarms((prev) =>
        prev.map((alarm) => (dueIds.has(alarm.id) ? { ...alarm, status: 'ringing' } : alarm))
      );
      playSynthesizedChime();
      for (const alarm of dueAlarms) {
        pushToast(`Alarm: ${alarm.title}`, 'warning');
      }
    };
    const id = window.setInterval(tick, 5000);
    return () => window.clearInterval(id);
  }, [pushToast]);

  const connectGoogleWorkspace = useCallback(async (): Promise<boolean> => {
    setGoogleLoading(true);
    setGoogleError(null);
    try {
      const { user, accessToken, redirected } = await signInWithGoogleWorkspace();
      if (redirected) {
        return true;
      }
      if (!accessToken) {
        throw new Error('Unable to obtain Google Workspace access token from Supabase.');
      }
      setGoogleUser(user);
      setNeedsGoogleAuth(false);
      lastFetchedTokenRef.current = accessToken;
      await fetchAllWorkspaceData(accessToken);
      pushToast('Connected to Google Tasks & Calendar', 'success');
      return true;
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Google sign-in did not complete. Try again.';
      setGoogleError(msg);
      pushToast(msg, 'warning');
      return false;
    } finally {
      setGoogleLoading(false);
    }
  }, [fetchAllWorkspaceData, pushToast]);

  const disconnectGoogleWorkspace = useCallback(async () => {
    lastFetchedTokenRef.current = null;
    try {
      await signOutGoogleWorkspace();
    } catch {
      clearCachedGoogleAccessToken();
    } finally {
      setGoogleUser(null);
      setNeedsGoogleAuth(true);
      setTaskLists([]);
      setSelectedTaskListId('@default');
      setTasks([]);
      setEvents([]);
      setPendingConfirm(null);
      setGoogleError(null);
      pushToast('Disconnected Google Tasks & Calendar', 'primary');
    }
  }, [pushToast]);

  const refreshWorkspaceData = useCallback(async () => {
    const token = getCachedGoogleAccessToken();
    if (!token) {
      setNeedsGoogleAuth(true);
      return;
    }
    await fetchAllWorkspaceData(token);
  }, [fetchAllWorkspaceData]);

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
      setAlarms((prev) =>
        [newAlarm, ...prev].sort(
          (a, b) => new Date(a.triggerAtIso).getTime() - new Date(b.triggerAtIso).getTime()
        )
      );
      pushToast(`Alarm set for ${new Date(triggerAtIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`, 'success');
    },
    [pushToast]
  );

  const snoozeAlarm = useCallback(
    (alarmId: string, minutes = 5) => {
      const nextTime = new Date(Date.now() + minutes * 60 * 1000).toISOString();
      setAlarms((prev) =>
        prev.map((a) =>
          a.id === alarmId ? { ...a, status: 'scheduled', triggerAtIso: nextTime } : a
        )
      );
      pushToast(`Alarm snoozed for ${minutes} minutes`, 'primary');
    },
    [pushToast]
  );

  const dismissAlarm = useCallback((alarmId: string) => {
    setAlarms((prev) =>
      prev.map((a) => (a.id === alarmId ? { ...a, status: 'dismissed' } : a))
    );
  }, []);

  const removeAlarm = useCallback((alarmId: string) => {
    setAlarms((prev) => prev.filter((a) => a.id !== alarmId));
  }, []);

  const addGoogleTask = useCallback(
    async (input: {
      title: string;
      notes?: string;
      dueIso?: string;
      listId?: string;
    }): Promise<GoogleTaskItem | null> => {
      const token = getCachedGoogleAccessToken();
      if (!token) {
        setNeedsGoogleAuth(true);
        pushToast('Sign in with Google first to create Google Tasks.', 'warning');
        return null;
      }
      setGoogleMutating(true);
      try {
        const created = await createGoogleTask(
          token,
          input.listId || selectedListRef.current || '@default',
          input
        );
        setTasks((prev) => [created, ...prev]);
        pushToast(`Added Google Task: "${created.title}"`, 'success');
        return created;
      } catch (err) {
        handleApiError(err, 'Failed to create Google Task.');
        return null;
      } finally {
        setGoogleMutating(false);
      }
    },
    [handleApiError, pushToast]
  );

  const scheduleCalendarReminder = useCallback(
    async (input: {
      summary: string;
      description?: string;
      startIso: string;
      endIso: string;
      overrides: GoogleCalendarReminderOverride[];
      alsoRingPlatformAlarm?: boolean;
    }): Promise<GoogleCalendarEvent | null> => {
      const token = getCachedGoogleAccessToken();
      if (!token) {
        setNeedsGoogleAuth(true);
        pushToast('Sign in with Google first to schedule Calendar reminders.', 'warning');
        return null;
      }
      setGoogleMutating(true);
      try {
        const timeZone =
          Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
        const created = await createCalendarReminderEvent(token, {
          summary: input.summary,
          description: input.description,
          startIso: input.startIso,
          endIso: input.endIso,
          timeZone,
          overrides: input.overrides,
        });
        setEvents((prev) =>
          [...prev, created].sort((a, b) => {
            const aTime = new Date(a.start.dateTime || a.start.date || 0).getTime();
            const bTime = new Date(b.start.dateTime || b.start.date || 0).getTime();
            return aTime - bTime;
          })
        );
        if (input.alsoRingPlatformAlarm) {
          addPlatformAlarm(created.summary, input.startIso, true);
        }
        pushToast(`Scheduled Google Calendar reminder: "${created.summary}"`, 'success');
        return created;
      } catch (err) {
        handleApiError(err, 'Failed to schedule Google Calendar event.');
        return null;
      } finally {
        setGoogleMutating(false);
      }
    },
    [addPlatformAlarm, handleApiError, pushToast]
  );

  // --- Confirmation-gated Mutating / Destructive Operations ---

  const requestToggleGoogleTask = useCallback(
    (task: GoogleTaskItem) => {
      const nextStatus = task.status === 'completed' ? 'needsAction' : 'completed';
      setPendingConfirm({
        title: nextStatus === 'completed' ? 'Complete Google Task?' : 'Reopen Google Task?',
        description:
          nextStatus === 'completed'
            ? `Mark "${task.title}" as completed in your Google Tasks account?`
            : `Reopen "${task.title}" in your Google Tasks account?`,
        confirmLabel: nextStatus === 'completed' ? 'Complete Task' : 'Reopen Task',
        tone: 'primary',
        onConfirm: async () => {
          const token = getCachedGoogleAccessToken();
          if (!token) {
            setNeedsGoogleAuth(true);
            return;
          }
          const updated = await updateGoogleTask(
            token,
            selectedListRef.current || '@default',
            task.id,
            { status: nextStatus }
          );
          setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)));
          pushToast(
            nextStatus === 'completed' ? `Completed "${task.title}"` : `Reopened "${task.title}"`,
            'success'
          );
        },
      });
    },
    [pushToast]
  );

  const requestEditGoogleTask = useCallback(
    (task: GoogleTaskItem, patch: { title: string; notes?: string; due?: string | null }) => {
      setPendingConfirm({
        title: 'Update Google Task?',
        description: `Overwrite "${task.title}" in Google Tasks with "${patch.title}"?`,
        confirmLabel: 'Save Changes',
        tone: 'primary',
        onConfirm: async () => {
          const token = getCachedGoogleAccessToken();
          if (!token) {
            setNeedsGoogleAuth(true);
            return;
          }
          const updated = await updateGoogleTask(
            token,
            selectedListRef.current || '@default',
            task.id,
            patch
          );
          setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)));
          pushToast(`Updated Google Task: "${updated.title}"`, 'success');
        },
      });
    },
    [pushToast]
  );

  const requestDeleteGoogleTask = useCallback(
    (task: GoogleTaskItem) => {
      setPendingConfirm({
        title: 'Delete Google Task?',
        description: `Permanently delete "${task.title}" from your Google Tasks? This cannot be undone.`,
        confirmLabel: 'Delete Task',
        tone: 'warning',
        onConfirm: async () => {
          const token = getCachedGoogleAccessToken();
          if (!token) {
            setNeedsGoogleAuth(true);
            return;
          }
          await deleteGoogleTask(token, selectedListRef.current || '@default', task.id);
          setTasks((prev) => prev.filter((t) => t.id !== task.id));
          pushToast(`Deleted Google Task: "${task.title}"`, 'warning');
        },
      });
    },
    [pushToast]
  );

  const requestUpdateCalendarEventReminders = useCallback(
    (event: GoogleCalendarEvent, overrides: GoogleCalendarReminderOverride[]) => {
      const summaryLabel = overrides.map((o) => `${o.method} ${o.minutes}m`).join(', ');
      setPendingConfirm({
        title: 'Update Calendar Event Reminders?',
        description: `Modify reminders on Google Calendar event "${event.summary}" to: ${summaryLabel}?`,
        confirmLabel: 'Update Reminders',
        tone: 'primary',
        onConfirm: async () => {
          const token = getCachedGoogleAccessToken();
          if (!token) {
            setNeedsGoogleAuth(true);
            return;
          }
          const updated = await updateCalendarEventReminders(token, event.id, { overrides });
          setEvents((prev) => prev.map((ev) => (ev.id === event.id ? updated : ev)));
          pushToast(`Updated reminders for "${event.summary}"`, 'success');
        },
      });
    },
    [pushToast]
  );

  const requestDeleteCalendarEvent = useCallback(
    (event: GoogleCalendarEvent) => {
      setPendingConfirm({
        title: 'Delete Calendar Event?',
        description: `Remove "${event.summary}" from your Google Calendar? This action cannot be undone.`,
        confirmLabel: 'Delete Event',
        tone: 'warning',
        onConfirm: async () => {
          const token = getCachedGoogleAccessToken();
          if (!token) {
            setNeedsGoogleAuth(true);
            return;
          }
          await deleteCalendarEvent(token, event.id);
          setEvents((prev) => prev.filter((ev) => ev.id !== event.id));
          pushToast(`Deleted Calendar event: "${event.summary}"`, 'warning');
        },
      });
    },
    [pushToast]
  );

  const executePendingConfirm = useCallback(async () => {
    if (!pendingConfirm) return;
    setConfirmBusy(true);
    try {
      await pendingConfirm.onConfirm();
      setPendingConfirm(null);
    } catch (err) {
      handleApiError(err, 'Could not complete that Google Workspace update.');
    } finally {
      setConfirmBusy(false);
    }
  }, [pendingConfirm, handleApiError]);

  const ringingAlarms = useMemo(
    () => alarms.filter((a) => a.status === 'ringing'),
    [alarms]
  );

  const value = useMemo<GoogleWorkspaceContextValue>(
    () => ({
      googleUser,
      needsGoogleAuth,
      googleLoading,
      googleMutating,
      googleError,
      taskLists,
      selectedTaskListId,
      setSelectedTaskListId,
      tasks,
      events,
      alarms,
      ringingAlarms,
      connectGoogleWorkspace,
      disconnectGoogleWorkspace,
      refreshWorkspaceData,
      addGoogleTask,
      scheduleCalendarReminder,
      addPlatformAlarm,
      snoozeAlarm,
      dismissAlarm,
      removeAlarm,
      playAlarmChime: playSynthesizedChime,
      requestToggleGoogleTask,
      requestEditGoogleTask,
      requestDeleteGoogleTask,
      requestUpdateCalendarEventReminders,
      requestDeleteCalendarEvent,
    }),
    [
      googleUser,
      needsGoogleAuth,
      googleLoading,
      googleMutating,
      googleError,
      taskLists,
      selectedTaskListId,
      tasks,
      events,
      alarms,
      ringingAlarms,
      connectGoogleWorkspace,
      disconnectGoogleWorkspace,
      refreshWorkspaceData,
      addGoogleTask,
      scheduleCalendarReminder,
      addPlatformAlarm,
      snoozeAlarm,
      dismissAlarm,
      removeAlarm,
      requestToggleGoogleTask,
      requestEditGoogleTask,
      requestDeleteGoogleTask,
      requestUpdateCalendarEventReminders,
      requestDeleteCalendarEvent,
    ]
  );

  return (
    <GoogleWorkspaceContext.Provider value={value}>
      {children}
      <GoogleConfirmDialog
        confirmation={pendingConfirm}
        busy={confirmBusy}
        onCancel={() => {
          if (!confirmBusy) setPendingConfirm(null);
        }}
        onConfirm={() => void executePendingConfirm()}
      />
    </GoogleWorkspaceContext.Provider>
  );
};

export function useGoogleWorkspace() {
  const ctx = useContext(GoogleWorkspaceContext);
  if (!ctx) {
    throw new Error('useGoogleWorkspace must be used within a GoogleWorkspaceProvider');
  }
  return ctx;
}
