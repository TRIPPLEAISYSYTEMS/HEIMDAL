import React, { useState } from 'react';
import { Calendar, LogOut, RefreshCw } from 'lucide-react';
import { useGoogleWorkspace } from '../context/GoogleWorkspaceContext';
import { useAuth } from '../context/AuthContext';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { safeHttpsUrl } from '../lib/workspaceSync';
import { QuickAlarmsSection } from '../components/google-sync/QuickAlarmsSection';
import { GoogleTasksPanel } from '../components/google-sync/GoogleTasksPanel';
import {
  CalendarEventPrefill,
  GoogleCalendarPanel,
} from '../components/google-sync/GoogleCalendarPanel';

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
  const { supabaseConfigured } = useAuth();

  const [prefill, setPrefill] = useState<CalendarEventPrefill | null>(null);
  const safePhoto = safeHttpsUrl(googleUser?.photoURL ?? '');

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

      <QuickAlarmsSection
        alarms={alarms}
        needsGoogleAuth={needsGoogleAuth}
        mutating={googleMutating}
        onPlayChime={playAlarmChime}
        onAddPlatformAlarm={addPlatformAlarm}
        onScheduleCalendarReminder={scheduleCalendarReminder}
        onSnoozeAlarm={snoozeAlarm}
        onDismissAlarm={dismissAlarm}
        onRemoveAlarm={removeAlarm}
      />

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
              Sign in with Google through Supabase Auth to view your task lists, push tasks directly to Google Tasks, and schedule Google Calendar event reminders.
            </p>
            {!supabaseConfigured && (
              <p className="text-body-sm text-warning mt-1">
                Configure <code className="font-mono">VITE_SUPABASE_URL</code> and{' '}
                <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> with the Google provider enabled in Supabase Dashboard to connect.
              </p>
            )}
          </div>
          <GoogleSignInButton
            onClick={() => void connectGoogleWorkspace()}
            loading={googleLoading}
            disabled={!supabaseConfigured}
          />
        </section>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-gutter-lg items-start">
          <GoogleTasksPanel
            taskLists={taskLists}
            selectedTaskListId={selectedTaskListId}
            onSelectTaskList={setSelectedTaskListId}
            tasks={tasks}
            mutating={googleMutating}
            onAddGoogleTask={addGoogleTask}
            onRequestToggleTask={requestToggleGoogleTask}
            onRequestEditTask={requestEditGoogleTask}
            onRequestDeleteTask={requestDeleteGoogleTask}
            onPrefillCalendarReminder={(title, description) =>
              setPrefill({ title, description, nonce: Date.now() })
            }
          />

          <GoogleCalendarPanel
            events={events}
            mutating={googleMutating}
            prefill={prefill}
            onScheduleCalendarReminder={scheduleCalendarReminder}
            onRequestUpdateEventReminders={requestUpdateCalendarEventReminders}
            onRequestDeleteEvent={requestDeleteCalendarEvent}
          />
        </div>
      )}
    </main>
  );
};
