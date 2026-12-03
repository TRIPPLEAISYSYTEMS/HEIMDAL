import React, { useState } from 'react';
import {
  AlarmClock,
  Bell,
  Calendar,
  Check,
  CheckSquare,
  ExternalLink,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { useGoogleWorkspace } from '../context/GoogleWorkspaceContext';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { GoogleCalendarReminderOverride } from '../lib/googleWorkspaceApi';
import { safeHttpsUrl } from '../lib/workspaceSync';

const LEAD_TIME_OPTIONS = [
  { label: 'At time (0m)', minutes: 0 },
  { label: '5m before', minutes: 5 },
  { label: '15m before', minutes: 15 },
  { label: '30m before', minutes: 30 },
  { label: '1h before', minutes: 60 },
  { label: '24h before', minutes: 1440 },
];

function getTodayDateInput(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getDefaultTimeInput(offsetMinutes = 30): string {
  const d = new Date(Date.now() + offsetMinutes * 60 * 1000);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatEventTime(start: { dateTime?: string; date?: string }): string {
  if (start.dateTime) {
    const d = new Date(start.dateTime);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleString([], {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
  }
  if (start.date) {
    return `${start.date} (All day)`;
  }
  return 'Scheduled';
}

export const GoogleSyncView: React.FC = () => {
  const {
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
    connectGoogleWorkspace,
    disconnectGoogleWorkspace,
    refreshWorkspaceData,
    addGoogleTask,
    scheduleCalendarReminder,
    addPlatformAlarm,
    snoozeAlarm,
    dismissAlarm,
    removeAlarm,
    playAlarmChime,
    requestToggleGoogleTask,
    requestEditGoogleTask,
    requestDeleteGoogleTask,
    requestUpdateCalendarEventReminders,
    requestDeleteCalendarEvent,
  } = useGoogleWorkspace();

  // Google Task create form
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDueDate, setTaskDueDate] = useState(getTodayDateInput());
  const [taskNotes, setTaskNotes] = useState('');

  // Google Task inline edit
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTaskTitle, setEditTaskTitle] = useState('');
  const [editTaskNotes, setEditTaskNotes] = useState('');

  // Calendar Event / Alarm create form
  const [eventMode, setEventMode] = useState<'alarm' | 'reminder'>('reminder');
  const [eventTitle, setEventTitle] = useState('');
  const [eventDate, setEventDate] = useState(getTodayDateInput());
  const [eventTime, setEventTime] = useState(() => getDefaultTimeInput(30));
  const [eventDurationMins, setEventDurationMins] = useState(30);
  const [selectedLeadMins, setSelectedLeadMins] = useState<number[]>([0, 15]);
  const [includeEmailReminder, setIncludeEmailReminder] = useState(false);
  const [alsoRingPlatform, setAlsoRingPlatform] = useState(true);
  const [eventDescription, setEventDescription] = useState('');

  // Edit existing event reminders
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editEventMins, setEditEventMins] = useState<number[]>([15]);
  const [editEventEmail, setEditEventEmail] = useState(false);

  // Quick platform alarm input
  const [quickAlarmTitle, setQuickAlarmTitle] = useState('');
  const [quickAlarmTime, setQuickAlarmTime] = useState(() => getDefaultTimeInput(10));
  const [quickAlarmSyncCalendar, setQuickAlarmSyncCalendar] = useState(true);

  const safePhoto = safeHttpsUrl(googleUser?.photoURL ?? '');

  const toggleLeadMinute = (
    mins: number,
    list: number[],
    setter: React.Dispatch<React.SetStateAction<number[]>>
  ) => {
    setter((prev) =>
      prev.includes(mins)
        ? prev.length > 1
          ? prev.filter((m) => m !== mins)
          : prev
        : [...prev, mins].sort((a, b) => a - b)
    );
  };

  const buildOverrides = (minsList: number[], withEmail: boolean): GoogleCalendarReminderOverride[] => {
    const out: GoogleCalendarReminderOverride[] = [];
    for (const m of minsList) {
      if (out.length < 5) out.push({ method: 'popup', minutes: m });
      if (withEmail && out.length < 5) out.push({ method: 'email', minutes: m });
    }
    return out;
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    const dueIso = taskDueDate ? `${taskDueDate}T00:00:00.000Z` : undefined;
    const created = await addGoogleTask({
      title: taskTitle,
      notes: taskNotes,
      dueIso,
      listId: selectedTaskListId,
    });
    if (created) {
      setTaskTitle('');
      setTaskNotes('');
    }
  };

  const handleScheduleCalendar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventTitle.trim() || !eventDate || !eventTime) return;
    const startLocal = new Date(`${eventDate}T${eventTime}:00`);
    if (Number.isNaN(startLocal.getTime())) return;
    const duration = eventMode === 'alarm' ? 15 : Math.max(5, eventDurationMins);
    const endLocal = new Date(startLocal.getTime() + duration * 60 * 1000);
    const overrides = buildOverrides(
      eventMode === 'alarm' ? Array.from(new Set([0, ...selectedLeadMins])) : selectedLeadMins,
      includeEmailReminder
    );

    const created = await scheduleCalendarReminder({
      summary: eventTitle,
      description: eventDescription,
      startIso: startLocal.toISOString(),
      endIso: endLocal.toISOString(),
      overrides,
      alsoRingPlatformAlarm: alsoRingPlatform,
    });
    if (created) {
      setEventTitle('');
      setEventDescription('');
    }
  };

  const handleQuickAlarm = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = quickAlarmTitle.trim() || 'Heimdal Focus Alarm';
    if (!quickAlarmTime) return;
    const today = getTodayDateInput();
    let target = new Date(`${today}T${quickAlarmTime}:00`);
    if (target.getTime() <= Date.now()) {
      target = new Date(target.getTime() + 24 * 60 * 60 * 1000);
    }

    if (quickAlarmSyncCalendar && !needsGoogleAuth) {
      const endTarget = new Date(target.getTime() + 15 * 60 * 1000);
      await scheduleCalendarReminder({
        summary: `Alarm: ${label}`,
        description: 'Alarm scheduled from Heimdal Command Center',
        startIso: target.toISOString(),
        endIso: endTarget.toISOString(),
        overrides: [{ method: 'popup', minutes: 0 }],
        alsoRingPlatformAlarm: true,
      });
    } else {
      addPlatformAlarm(label, target.toISOString(), false);
    }
    setQuickAlarmTitle('');
  };

  const handlePresetMinutesAlarm = async (minutesFromNow: number) => {
    const label = quickAlarmTitle.trim() || `${minutesFromNow}m Focus Alarm`;
    const target = new Date(Date.now() + minutesFromNow * 60 * 1000);
    if (quickAlarmSyncCalendar && !needsGoogleAuth) {
      const endTarget = new Date(target.getTime() + 15 * 60 * 1000);
      await scheduleCalendarReminder({
        summary: `Alarm: ${label}`,
        description: 'Quick alarm scheduled from Heimdal',
        startIso: target.toISOString(),
        endIso: endTarget.toISOString(),
        overrides: [{ method: 'popup', minutes: 0 }],
        alsoRingPlatformAlarm: true,
      });
    } else {
      addPlatformAlarm(label, target.toISOString(), false);
    }
  };

  return (
    <main className="flex-1 min-w-0 p-4 sm:p-5 lg:p-gutter-xl flex flex-col gap-gutter-lg">
      {/* Header & Google Workspace Account Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-display-sm text-on-surface">
            Google Tasks, Alarms &amp; Calendar
          </h1>
          <p className="text-body-md text-on-surface-variant">
            Push tasks directly to Google Tasks, set platform alarms, and schedule Google Calendar event reminders.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {needsGoogleAuth ? (
            <GoogleSignInButton
              onClick={() => void connectGoogleWorkspace()}
              loading={googleLoading}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-2 bg-surface-container border border-outline-variant rounded-lg px-3 py-1.5">
              {safePhoto ? (
                <img
                  src={safePhoto}
                  alt={googleUser?.displayName || 'Google user'}
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 rounded-full object-cover"
                />
              ) : (
                <span className="w-6 h-6 rounded-full bg-primary-container text-primary font-label text-[11px] inline-flex items-center justify-center">
                  {(googleUser?.displayName || 'G').slice(0, 1).toUpperCase()}
                </span>
              )}
              <div className="min-w-0">
                <span className="block font-label text-label-sm text-on-surface truncate max-w-[160px]">
                  {googleUser?.email || googleUser?.displayName}
                </span>
              </div>
              <button
                type="button"
                disabled={googleLoading}
                onClick={() => void refreshWorkspaceData()}
                title="Refresh Google Tasks & Calendar"
                aria-label="Refresh Google Tasks and Calendar"
                className="p-1.5 rounded bg-surface-container-high border border-outline-variant text-on-surface-variant hover:text-primary cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${googleLoading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => void disconnectGoogleWorkspace()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface-container-high border border-outline-variant text-on-surface-variant hover:text-warning font-label text-label-sm cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Disconnect</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {googleError && (
        <div
          role="alert"
          className="bg-warning-container/60 border border-warning/40 rounded-md px-4 py-3 text-body-sm text-on-warning-container flex flex-wrap items-center justify-between gap-2"
        >
          <span>{googleError}</span>
          {needsGoogleAuth && (
            <GoogleSignInButton
              onClick={() => void connectGoogleWorkspace()}
              loading={googleLoading}
              label="Reconnect Google"
            />
          )}
        </div>
      )}

      {/* Quick Platform Alarms & Chime Strip */}
      <section className="bg-surface-container border border-outline-variant rounded-md p-4 sm:p-gutter-lg flex flex-col gap-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlarmClock className="w-5 h-5 text-warning" />
            <div>
              <h2 className="font-headline text-headline-md text-on-surface">
                Quick Platform Alarms
              </h2>
              <p className="text-body-sm text-on-surface-variant">
                Rings in-app while Heimdal is open and optionally creates a 0m Google Calendar popup alarm.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={playAlarmChime}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-container-high border border-outline-variant text-on-surface-variant hover:text-primary hover:border-primary/40 font-label text-label-sm cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Test Alarm Chime</span>
          </button>
        </header>

        <form onSubmit={handleQuickAlarm} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
          <input
            type="text"
            value={quickAlarmTitle}
            onChange={(e) => setQuickAlarmTitle(e.target.value)}
            placeholder="Alarm label (e.g. Join standup, Stop deep work)..."
            className="md:col-span-4 bg-surface-container-low border border-outline-variant rounded px-3 py-2 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
          />
          <input
            type="time"
            value={quickAlarmTime}
            onChange={(e) => setQuickAlarmTime(e.target.value)}
            aria-label="Alarm time"
            className="md:col-span-2 bg-surface-container-low border border-outline-variant rounded px-3 py-2 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
          />
          <label className="md:col-span-3 flex items-center gap-2 text-body-sm text-on-surface-variant cursor-pointer">
            <input
              type="checkbox"
              checked={quickAlarmSyncCalendar}
              onChange={(e) => setQuickAlarmSyncCalendar(e.target.checked)}
              className="w-4 h-4 rounded-sm accent-primary cursor-pointer"
            />
            <span>Sync to Google Calendar</span>
          </label>
          <div className="md:col-span-3 flex items-center gap-1.5 justify-end">
            {[5, 15, 30].map((mins) => (
              <button
                key={mins}
                type="button"
                disabled={googleMutating}
                onClick={() => void handlePresetMinutesAlarm(mins)}
                className="px-2.5 py-2 rounded bg-surface-container-high border border-outline-variant text-on-surface-variant hover:text-primary hover:border-primary/40 font-mono text-mono-sm cursor-pointer"
              >
                +{mins}m
              </button>
            ))}
            <button
              type="submit"
              disabled={googleMutating}
              className="px-3 py-2 rounded bg-warning text-on-warning font-label text-label-sm hover:bg-warning/90 cursor-pointer whitespace-nowrap"
            >
              Set Alarm
            </button>
          </div>
        </form>

        {alarms.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {alarms.map((alarm) => {
              const isRinging = alarm.status === 'ringing';
              const isDismissed = alarm.status === 'dismissed';
              return (
                <div
                  key={alarm.id}
                  className={`rounded border p-3 flex items-center justify-between gap-2 ${
                    isRinging
                      ? 'bg-warning-container/70 border-warning text-on-warning-container'
                      : isDismissed
                      ? 'bg-surface-container-low border-outline-variant opacity-60'
                      : 'bg-surface-container-low border-outline-variant'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-title text-title-sm text-on-surface truncate">
                      {alarm.title}
                    </p>
                    <p className="font-mono text-mono-sm text-on-surface-variant">
                      {new Date(alarm.triggerAtIso).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      {alarm.syncedToCalendar ? ' · Calendar synced' : ' · Platform alarm'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isRinging && (
                      <>
                        <button
                          type="button"
                          onClick={() => snoozeAlarm(alarm.id, 5)}
                          className="px-2 py-1 rounded bg-surface-container text-on-surface font-label text-label-sm cursor-pointer"
                        >
                          Snooze 5m
                        </button>
                        <button
                          type="button"
                          onClick={() => dismissAlarm(alarm.id)}
                          className="px-2 py-1 rounded bg-primary text-on-primary font-label text-label-sm cursor-pointer"
                        >
                          Dismiss
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => removeAlarm(alarm.id)}
                      aria-label={`Remove alarm ${alarm.title}`}
                      className="p-1 text-on-surface-variant hover:text-warning cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {needsGoogleAuth ? (
        <section className="bg-surface-container border border-primary/35 rounded-md p-6 sm:p-8 flex flex-col items-center text-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-primary-container border border-primary/40 flex items-center justify-center text-primary">
            <Calendar className="w-6 h-6" />
          </div>
          <div className="max-w-lg flex flex-col gap-1.5">
            <h2 className="font-headline text-headline-lg text-on-surface">
              Connect Google Tasks &amp; Google Calendar
            </h2>
            <p className="text-body-md text-on-surface-variant">
              Sign in with Google to view your task lists, push tasks directly to Google Tasks, and create Google Calendar events with custom popup and email reminders.
            </p>
          </div>
          <GoogleSignInButton
            onClick={() => void connectGoogleWorkspace()}
            loading={googleLoading}
          />
        </section>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-gutter-lg items-start">
          {/* LEFT: Google Tasks */}
          <section className="bg-surface-container border border-outline-variant rounded-md p-4 sm:p-gutter-lg flex flex-col gap-4">
            <header className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckSquare className="w-5 h-5 text-primary" />
                <h2 className="font-headline text-headline-md text-on-surface">Google Tasks</h2>
              </div>
              {taskLists.length > 0 && (
                <select
                  value={selectedTaskListId}
                  onChange={(e) => setSelectedTaskListId(e.target.value)}
                  aria-label="Select Google Task list"
                  className="bg-surface-container-low border border-outline-variant rounded px-2.5 py-1 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                >
                  {taskLists.map((list) => (
                    <option key={list.id} value={list.id}>
                      {list.title}
                    </option>
                  ))}
                </select>
              )}
            </header>

            <form
              onSubmit={handleCreateTask}
              className="bg-surface-container-low border border-primary/35 rounded p-3 flex flex-col gap-2.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="New Google Task title..."
                  className="sm:col-span-2 bg-surface-container border border-outline-variant rounded px-3 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
                />
                <input
                  type="date"
                  value={taskDueDate}
                  onChange={(e) => setTaskDueDate(e.target.value)}
                  aria-label="Task due date"
                  className="bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={taskNotes}
                  onChange={(e) => setTaskNotes(e.target.value)}
                  placeholder="Optional task notes..."
                  className="flex-1 bg-surface-container border border-outline-variant rounded px-3 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={googleMutating}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-primary text-on-primary font-label text-label-sm hover:bg-on-primary-container disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Google Task</span>
                </button>
              </div>
            </form>

            <div className="flex flex-col gap-2 max-h-[460px] overflow-y-auto pr-1">
              {tasks.length === 0 ? (
                <div className="bg-surface-container-low border border-dashed border-outline-variant rounded p-5 text-center text-body-sm text-on-surface-variant">
                  No tasks in this Google Task list yet. Create one above.
                </div>
              ) : (
                tasks.map((task) => {
                  const isCompleted = task.status === 'completed';
                  const isEditing = editingTaskId === task.id;

                  if (isEditing) {
                    return (
                      <form
                        key={task.id}
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!editTaskTitle.trim()) return;
                          requestEditGoogleTask(task, {
                            title: editTaskTitle.trim(),
                            notes: editTaskNotes.trim(),
                          });
                          setEditingTaskId(null);
                        }}
                        className="bg-surface-container-high border border-primary/45 rounded p-3 flex flex-col gap-2"
                      >
                        <input
                          type="text"
                          value={editTaskTitle}
                          onChange={(e) => setEditTaskTitle(e.target.value)}
                          className="bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                        />
                        <input
                          type="text"
                          value={editTaskNotes}
                          onChange={(e) => setEditTaskNotes(e.target.value)}
                          placeholder="Notes..."
                          className="bg-surface-container border border-outline-variant rounded px-2.5 py-1 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                        />
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingTaskId(null)}
                            className="px-2.5 py-1 rounded bg-surface-container border border-outline-variant text-on-surface-variant font-label text-label-sm cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="px-3 py-1 rounded bg-primary text-on-primary font-label text-label-sm cursor-pointer"
                          >
                            Review &amp; Save
                          </button>
                        </div>
                      </form>
                    );
                  }

                  return (
                    <div
                      key={task.id}
                      className="group bg-surface-container-low border border-outline-variant rounded p-3 flex items-start justify-between gap-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => requestToggleGoogleTask(task)}
                        aria-label={isCompleted ? `Reopen ${task.title}` : `Complete ${task.title}`}
                        className="mt-0.5 text-primary hover:text-success cursor-pointer shrink-0"
                      >
                        {isCompleted ? (
                          <CheckSquare className="w-4 h-4 text-success" />
                        ) : (
                          <Square className="w-4 h-4 text-on-surface-variant" />
                        )}
                      </button>

                      <div className="flex-1 min-w-0">
                        <p
                          className={`text-body-md ${
                            isCompleted ? 'line-through text-on-surface-variant' : 'text-on-surface'
                          }`}
                        >
                          {task.title}
                        </p>
                        {task.notes && (
                          <p className="text-body-sm text-on-surface-variant truncate">
                            {task.notes}
                          </p>
                        )}
                        {task.due && (
                          <span className="inline-block mt-1 font-mono text-mono-sm text-primary">
                            Due {task.due.slice(0, 10)}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEventTitle(task.title);
                            setEventDescription(task.notes ?? '');
                            setEventMode('reminder');
                          }}
                          title="Prefill Calendar Reminder from this task"
                          aria-label={`Schedule Calendar reminder for ${task.title}`}
                          className="p-1.5 rounded text-on-surface-variant hover:text-primary cursor-pointer"
                        >
                          <Bell className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTaskId(task.id);
                            setEditTaskTitle(task.title);
                            setEditTaskNotes(task.notes ?? '');
                          }}
                          aria-label={`Edit ${task.title}`}
                          className="p-1.5 rounded text-on-surface-variant hover:text-primary cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => requestDeleteGoogleTask(task)}
                          aria-label={`Delete ${task.title}`}
                          className="p-1.5 rounded text-on-surface-variant hover:text-warning cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* RIGHT: Google Calendar Event Reminders & Alarms */}
          <section className="bg-surface-container border border-outline-variant rounded-md p-4 sm:p-gutter-lg flex flex-col gap-4">
            <header className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-success" />
                <h2 className="font-headline text-headline-md text-on-surface">
                  Google Calendar Reminders &amp; Alarms
                </h2>
              </div>
              <div className="inline-flex rounded bg-surface-container-low border border-outline-variant p-0.5">
                <button
                  type="button"
                  onClick={() => setEventMode('reminder')}
                  className={`px-2.5 py-1 rounded-sm font-label text-label-sm cursor-pointer ${
                    eventMode === 'reminder'
                      ? 'bg-primary-container text-primary'
                      : 'text-on-surface-variant'
                  }`}
                >
                  Event Reminder
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEventMode('alarm');
                    setSelectedLeadMins((prev) => (prev.includes(0) ? prev : [0, ...prev]));
                  }}
                  className={`px-2.5 py-1 rounded-sm font-label text-label-sm cursor-pointer ${
                    eventMode === 'alarm'
                      ? 'bg-warning-container text-warning'
                      : 'text-on-surface-variant'
                  }`}
                >
                  Alarm Alert
                </button>
              </div>
            </header>

            <form
              onSubmit={handleScheduleCalendar}
              className="bg-surface-container-low border border-success/35 rounded p-3 flex flex-col gap-3"
            >
              <input
                type="text"
                required
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                placeholder={
                  eventMode === 'alarm'
                    ? 'Alarm event title (e.g. Deep Work Block Alarm)...'
                    : 'Calendar event / reminder title...'
                }
                className="bg-surface-container border border-outline-variant rounded px-3 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-success focus:outline-none"
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="date"
                  required
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  aria-label="Event date"
                  className="bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface focus:border-success focus:outline-none"
                />
                <input
                  type="time"
                  required
                  value={eventTime}
                  onChange={(e) => setEventTime(e.target.value)}
                  aria-label="Event time"
                  className="bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface focus:border-success focus:outline-none"
                />
                <select
                  value={eventMode === 'alarm' ? 15 : eventDurationMins}
                  disabled={eventMode === 'alarm'}
                  onChange={(e) => setEventDurationMins(Number(e.target.value))}
                  aria-label="Event duration"
                  className="bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface focus:border-success focus:outline-none disabled:opacity-60"
                >
                  <option value={15}>15 min</option>
                  <option value={30}>30 min</option>
                  <option value={45}>45 min</option>
                  <option value={60}>60 min</option>
                  <option value={90}>90 min</option>
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="font-label text-label-sm text-on-surface-variant uppercase">
                  Calendar Notification / Alarm Lead Times
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {LEAD_TIME_OPTIONS.map((opt) => {
                    const active = selectedLeadMins.includes(opt.minutes);
                    return (
                      <button
                        key={opt.minutes}
                        type="button"
                        onClick={() =>
                          toggleLeadMinute(opt.minutes, selectedLeadMins, setSelectedLeadMins)
                        }
                        className={`px-2 py-1 rounded-sm border font-mono text-mono-sm cursor-pointer transition-colors ${
                          active
                            ? 'bg-primary-container border-primary/50 text-primary'
                            : 'bg-surface-container border-outline-variant text-on-surface-variant hover:text-on-surface'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-body-sm text-on-surface-variant">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeEmailReminder}
                    onChange={(e) => setIncludeEmailReminder(e.target.checked)}
                    className="w-4 h-4 rounded-sm accent-primary cursor-pointer"
                  />
                  <span>Also send email reminders</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alsoRingPlatform}
                    onChange={(e) => setAlsoRingPlatform(e.target.checked)}
                    className="w-4 h-4 rounded-sm accent-warning cursor-pointer"
                  />
                  <span>Ring platform alarm chime at start</span>
                </label>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={eventDescription}
                  onChange={(e) => setEventDescription(e.target.value)}
                  placeholder="Optional reminder notes..."
                  className="flex-1 bg-surface-container border border-outline-variant rounded px-3 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-success focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={googleMutating}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-success text-on-success font-label text-label-sm hover:bg-success/90 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>{eventMode === 'alarm' ? 'Set Calendar Alarm' : 'Add Event Reminder'}</span>
                </button>
              </div>
            </form>

            <div className="flex flex-col gap-2 max-h-[460px] overflow-y-auto pr-1">
              {events.length === 0 ? (
                <div className="bg-surface-container-low border border-dashed border-outline-variant rounded p-5 text-center text-body-sm text-on-surface-variant">
                  No upcoming events on your primary Google Calendar. Schedule one above.
                </div>
              ) : (
                events.map((ev) => {
                  const safeLink = safeHttpsUrl(ev.htmlLink ?? '');
                  const overrides = ev.reminders?.overrides ?? [];
                  const isEditingReminders = editingEventId === ev.id;

                  return (
                    <div
                      key={ev.id}
                      className="bg-surface-container-low border border-outline-variant rounded p-3 flex flex-col gap-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-title text-title-sm text-on-surface truncate">
                            {ev.summary || '(Untitled event)'}
                          </p>
                          <p className="font-mono text-mono-sm text-on-surface-variant">
                            {formatEventTime(ev.start)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {safeLink && (
                            <a
                              href={safeLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Open ${ev.summary} in Google Calendar`}
                              className="p-1.5 rounded text-on-surface-variant hover:text-primary"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingEventId(isEditingReminders ? null : ev.id);
                              const existingPopupMins = overrides
                                .filter((o) => o.method === 'popup')
                                .map((o) => o.minutes);
                              setEditEventMins(
                                existingPopupMins.length > 0 ? existingPopupMins : [15]
                              );
                              setEditEventEmail(overrides.some((o) => o.method === 'email'));
                            }}
                            aria-label={`Edit reminders for ${ev.summary}`}
                            title="Edit reminders"
                            className="p-1.5 rounded text-on-surface-variant hover:text-primary cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => requestDeleteCalendarEvent(ev)}
                            aria-label={`Delete event ${ev.summary}`}
                            className="p-1.5 rounded text-on-surface-variant hover:text-warning cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {ev.reminders?.useDefault ? (
                          <span className="px-2 py-0.5 rounded-sm bg-surface-container border border-outline-variant font-mono text-mono-sm text-on-surface-variant">
                            Default Calendar reminders
                          </span>
                        ) : overrides.length === 0 ? (
                          <span className="px-2 py-0.5 rounded-sm bg-surface-container border border-outline-variant font-mono text-mono-sm text-on-surface-variant">
                            No overrides
                          </span>
                        ) : (
                          overrides.map((ov, idx) => (
                            <span
                              key={`${ev.id}-ov-${idx}`}
                              className={`px-2 py-0.5 rounded-sm border font-mono text-mono-sm ${
                                ov.minutes === 0
                                  ? 'bg-warning-container border-warning/40 text-on-warning-container'
                                  : 'bg-primary-container/60 border-primary/35 text-on-primary-container'
                              }`}
                            >
                              {ov.method === 'email' ? 'Email' : 'Popup'} {ov.minutes}m
                            </span>
                          ))
                        )}
                      </div>

                      {isEditingReminders && (
                        <div className="bg-surface-container border border-primary/40 rounded p-2.5 flex flex-col gap-2 mt-1">
                          <span className="font-label text-label-sm text-primary uppercase">
                            Select New Reminders
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {LEAD_TIME_OPTIONS.map((opt) => {
                              const active = editEventMins.includes(opt.minutes);
                              return (
                                <button
                                  key={opt.minutes}
                                  type="button"
                                  onClick={() =>
                                    toggleLeadMinute(opt.minutes, editEventMins, setEditEventMins)
                                  }
                                  className={`px-2 py-1 rounded-sm border font-mono text-mono-sm cursor-pointer ${
                                    active
                                      ? 'bg-primary-container border-primary/50 text-primary'
                                      : 'bg-surface-container-low border-outline-variant text-on-surface-variant'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                          <label className="inline-flex items-center gap-2 text-body-sm text-on-surface-variant cursor-pointer">
                            <input
                              type="checkbox"
                              checked={editEventEmail}
                              onChange={(e) => setEditEventEmail(e.target.checked)}
                              className="w-3.5 h-3.5 accent-primary cursor-pointer"
                            />
                            <span>Include email reminders</span>
                          </label>
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingEventId(null)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface-container-low border border-outline-variant text-on-surface-variant font-label text-label-sm cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                              <span>Cancel</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                requestUpdateCalendarEventReminders(
                                  ev,
                                  buildOverrides(editEventMins, editEventEmail)
                                );
                                setEditingEventId(null);
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1 rounded bg-primary text-on-primary font-label text-label-sm cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              <span>Review &amp; Save</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      )}
    </main>
  );
};
