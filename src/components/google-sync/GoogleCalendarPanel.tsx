import React, { useEffect, useState } from 'react';
import { Bell, Calendar, Check, ExternalLink, Pencil, Trash2, X } from 'lucide-react';
import { GoogleCalendarEvent, GoogleCalendarReminderOverride } from '../../lib/googleWorkspaceApi';
import {
  buildReminderOverrides,
  formatEventTime,
  LEAD_TIME_OPTIONS,
  toggleLeadMinuteValue,
} from '../../lib/googleCalendarHelpers';
import { getDefaultTimeInput, getTodayDateInput } from '../../lib/id';
import { safeHttpsUrl } from '../../lib/workspaceSync';

export interface CalendarEventPrefill {
  title: string;
  description: string;
  nonce: number;
}

interface GoogleCalendarPanelProps {
  events: GoogleCalendarEvent[];
  mutating: boolean;
  prefill: CalendarEventPrefill | null;
  onScheduleCalendarReminder: (opts: {
    summary: string;
    description?: string;
    startIso: string;
    endIso: string;
    overrides: GoogleCalendarReminderOverride[];
    alsoRingPlatformAlarm: boolean;
  }) => Promise<GoogleCalendarEvent | null>;
  onRequestUpdateEventReminders: (
    ev: GoogleCalendarEvent,
    overrides: GoogleCalendarReminderOverride[]
  ) => void;
  onRequestDeleteEvent: (ev: GoogleCalendarEvent) => void;
}

export const GoogleCalendarPanel: React.FC<GoogleCalendarPanelProps> = ({
  events,
  mutating,
  prefill,
  onScheduleCalendarReminder,
  onRequestUpdateEventReminders,
  onRequestDeleteEvent,
}) => {
  const [eventMode, setEventMode] = useState<'alarm' | 'reminder'>('reminder');
  const [eventTitle, setEventTitle] = useState('');
  const [eventDate, setEventDate] = useState(getTodayDateInput());
  const [eventTime, setEventTime] = useState(() => getDefaultTimeInput(30));
  const [eventDurationMins, setEventDurationMins] = useState(30);
  const [selectedLeadMins, setSelectedLeadMins] = useState<number[]>([0, 15]);
  const [includeEmailReminder, setIncludeEmailReminder] = useState(false);
  const [alsoRingPlatform, setAlsoRingPlatform] = useState(true);
  const [eventDescription, setEventDescription] = useState('');

  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editEventMins, setEditEventMins] = useState<number[]>([15]);
  const [editEventEmail, setEditEventEmail] = useState(false);

  useEffect(() => {
    if (!prefill) return;
    setEventTitle(prefill.title);
    setEventDescription(prefill.description);
    setEventMode('reminder');
  }, [prefill]);

  const handleScheduleCalendar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventTitle.trim() || !eventDate || !eventTime) return;
    const startLocal = new Date(`${eventDate}T${eventTime}:00`);
    if (Number.isNaN(startLocal.getTime())) return;
    const duration = eventMode === 'alarm' ? 15 : Math.max(5, eventDurationMins);
    const endLocal = new Date(startLocal.getTime() + duration * 60 * 1000);
    const overrides = buildReminderOverrides(
      eventMode === 'alarm' ? Array.from(new Set([0, ...selectedLeadMins])) : selectedLeadMins,
      includeEmailReminder
    );

    const created = await onScheduleCalendarReminder({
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

  return (
    <section className="bg-surface-container border border-outline-variant rounded-md p-4 sm:p-gutter-lg flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Calendar className="w-5 h-5 text-success" />
          <h2 className="font-headline text-headline-md text-on-surface">
            Google Calendar Reminders &amp; Alarms
          </h2>
        </div>
        <div className="inline-flex items-center rounded bg-surface-container-low border border-outline-variant p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setEventMode('reminder')}
            className={`px-2.5 py-1 rounded-sm font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0 ${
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
            className={`px-2.5 py-1 rounded-sm font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0 ${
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

        <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3 gap-2">
          <input
            type="date"
            required
            value={eventDate}
            onChange={(e) => setEventDate(e.target.value)}
            aria-label="Event date"
            className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface focus:border-success focus:outline-none"
          />
          <input
            type="time"
            required
            value={eventTime}
            onChange={(e) => setEventTime(e.target.value)}
            aria-label="Event time"
            className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface focus:border-success focus:outline-none"
          />
          <select
            value={eventMode === 'alarm' ? 15 : eventDurationMins}
            disabled={eventMode === 'alarm'}
            onChange={(e) => setEventDurationMins(Number(e.target.value))}
            aria-label="Event duration"
            className="w-full min-w-0 sm:col-span-2 2xl:col-span-1 bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface focus:border-success focus:outline-none disabled:opacity-60"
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
                    setSelectedLeadMins((prev) => toggleLeadMinuteValue(prev, opt.minutes))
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

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <input
            type="text"
            value={eventDescription}
            onChange={(e) => setEventDescription(e.target.value)}
            placeholder="Optional reminder notes..."
            className="w-full sm:flex-1 min-w-0 bg-surface-container border border-outline-variant rounded px-3 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-success focus:outline-none"
          />
          <button
            type="submit"
            disabled={mutating}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded bg-success text-on-success font-label text-label-sm hover:bg-success/90 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Bell className="w-3.5 h-3.5 shrink-0" />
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
                        setEditEventMins(existingPopupMins.length > 0 ? existingPopupMins : [15]);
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
                      onClick={() => onRequestDeleteEvent(ev)}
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
                              setEditEventMins((prev) => toggleLeadMinuteValue(prev, opt.minutes))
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
                          onRequestUpdateEventReminders(
                            ev,
                            buildReminderOverrides(editEventMins, editEventEmail)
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
  );
};
