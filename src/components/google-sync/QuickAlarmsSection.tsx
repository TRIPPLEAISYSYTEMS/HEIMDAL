import React, { useState } from 'react';
import { AlarmClock, Trash2, Volume2 } from 'lucide-react';
import { getDefaultTimeInput, getTodayDateInput } from '../../lib/id';
import { PlatformAlarm } from '../../context/GoogleWorkspaceContext';
import { GoogleCalendarEvent, GoogleCalendarReminderOverride } from '../../lib/googleWorkspaceApi';

interface QuickAlarmsSectionProps {
  alarms: PlatformAlarm[];
  needsGoogleAuth: boolean;
  mutating: boolean;
  onPlayChime: () => void;
  onAddPlatformAlarm: (title: string, triggerAtIso: string, syncedToCalendar: boolean) => void;
  onScheduleCalendarReminder: (opts: {
    summary: string;
    description?: string;
    startIso: string;
    endIso: string;
    overrides: GoogleCalendarReminderOverride[];
    alsoRingPlatformAlarm: boolean;
  }) => Promise<GoogleCalendarEvent | null>;
  onSnoozeAlarm: (alarmId: string, minutes?: number) => void;
  onDismissAlarm: (alarmId: string) => void;
  onRemoveAlarm: (alarmId: string) => void;
}

export const QuickAlarmsSection: React.FC<QuickAlarmsSectionProps> = ({
  alarms,
  needsGoogleAuth,
  mutating,
  onPlayChime,
  onAddPlatformAlarm,
  onScheduleCalendarReminder,
  onSnoozeAlarm,
  onDismissAlarm,
  onRemoveAlarm,
}) => {
  const [quickAlarmTitle, setQuickAlarmTitle] = useState('');
  const [quickAlarmTime, setQuickAlarmTime] = useState(() => getDefaultTimeInput(10));
  const [quickAlarmSyncCalendar, setQuickAlarmSyncCalendar] = useState(true);

  const handleQuickAlarm = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = quickAlarmTitle.trim() || 'Heimdal Focus Alarm';
    if (!quickAlarmTime) return;
    const today = getTodayDateInput();
    let target = new Date(`${today}T${quickAlarmTime}:00`);
    if (Number.isNaN(target.getTime())) return;
    if (target.getTime() <= Date.now()) {
      target = new Date(target.getTime() + 24 * 60 * 60 * 1000);
    }

    if (quickAlarmSyncCalendar && !needsGoogleAuth) {
      const endTarget = new Date(target.getTime() + 15 * 60 * 1000);
      await onScheduleCalendarReminder({
        summary: `Alarm: ${label}`,
        description: 'Alarm scheduled from Heimdal Command Center',
        startIso: target.toISOString(),
        endIso: endTarget.toISOString(),
        overrides: [{ method: 'popup', minutes: 0 }],
        alsoRingPlatformAlarm: true,
      });
    } else {
      onAddPlatformAlarm(label, target.toISOString(), false);
    }
    setQuickAlarmTitle('');
  };

  const handlePresetMinutesAlarm = async (minutesFromNow: number) => {
    const label = quickAlarmTitle.trim() || `${minutesFromNow}m Focus Alarm`;
    const target = new Date(Date.now() + minutesFromNow * 60 * 1000);
    if (quickAlarmSyncCalendar && !needsGoogleAuth) {
      const endTarget = new Date(target.getTime() + 15 * 60 * 1000);
      await onScheduleCalendarReminder({
        summary: `Alarm: ${label}`,
        description: 'Quick alarm scheduled from Heimdal',
        startIso: target.toISOString(),
        endIso: endTarget.toISOString(),
        overrides: [{ method: 'popup', minutes: 0 }],
        alsoRingPlatformAlarm: true,
      });
    } else {
      onAddPlatformAlarm(label, target.toISOString(), false);
    }
  };

  return (
    <section className="glass-tint-amber rounded-md p-4 sm:p-gutter-lg flex flex-col gap-4">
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
        <div className="flex flex-wrap items-center gap-2">
          {alarms.some((a) => a.status === 'dismissed') && (
            <button
              type="button"
              onClick={() => {
                for (const alarm of alarms) {
                  if (alarm.status === 'dismissed') {
                    onRemoveAlarm(alarm.id);
                  }
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded glass-btn font-label text-label-sm cursor-pointer"
            >
              <span>Clear Dismissed</span>
            </button>
          )}
          <button
            type="button"
            onClick={onPlayChime}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded glass-btn-amber font-label text-label-sm cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Test Alarm Chime</span>
          </button>
        </div>
      </header>

      <form onSubmit={handleQuickAlarm} className="flex flex-col lg:flex-row lg:items-center gap-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0">
          <input
            type="text"
            value={quickAlarmTitle}
            onChange={(e) => setQuickAlarmTitle(e.target.value)}
            placeholder="Alarm label (e.g. Join standup, Stop deep work)..."
            className="flex-1 min-w-0 glass-input rounded px-3 py-2 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
          />
          <input
            type="time"
            value={quickAlarmTime}
            onChange={(e) => setQuickAlarmTime(e.target.value)}
            aria-label="Alarm time"
            className="w-full sm:w-36 shrink-0 glass-input rounded px-3 py-2 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
          />
          <label className="flex items-center gap-2 text-body-sm text-on-surface-variant cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={quickAlarmSyncCalendar}
              onChange={(e) => setQuickAlarmSyncCalendar(e.target.checked)}
              className="w-4 h-4 rounded-sm accent-primary cursor-pointer shrink-0"
            />
            <span className="whitespace-nowrap">Sync to Google Calendar</span>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 justify-end shrink-0">
          {[5, 15, 30].map((mins) => (
            <button
              key={mins}
              type="button"
              disabled={mutating}
              onClick={() => void handlePresetMinutesAlarm(mins)}
              className="px-2.5 py-2 rounded glass-btn font-mono text-mono-sm cursor-pointer whitespace-nowrap"
            >
              +{mins}m
            </button>
          ))}
          <button
            type="submit"
            disabled={mutating}
            className="px-3.5 py-2 rounded glass-btn-amber font-label text-label-sm cursor-pointer whitespace-nowrap"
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
                className={`rounded p-3 flex items-center justify-between gap-2 ${
                  isRinging
                    ? 'glass-tint-amber text-on-warning-container'
                    : isDismissed
                    ? 'glass-tint-slate opacity-60'
                    : 'glass-tint-slate'
                }`}
              >
                <div className="min-w-0">
                  <p className="font-title text-title-sm text-on-surface truncate">{alarm.title}</p>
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
                        onClick={() => onSnoozeAlarm(alarm.id, 5)}
                        className="px-2 py-1 rounded glass-btn font-label text-label-sm cursor-pointer"
                      >
                        Snooze 5m
                      </button>
                      <button
                        type="button"
                        onClick={() => onDismissAlarm(alarm.id)}
                        className="px-2 py-1 rounded glass-btn-primary font-label text-label-sm cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => onRemoveAlarm(alarm.id)}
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
  );
};
