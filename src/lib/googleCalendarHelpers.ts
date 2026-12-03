import { GoogleCalendarReminderOverride } from './googleWorkspaceApi';

export const LEAD_TIME_OPTIONS = [
  { label: 'At time (0m)', minutes: 0 },
  { label: '5m before', minutes: 5 },
  { label: '15m before', minutes: 15 },
  { label: '30m before', minutes: 30 },
  { label: '1h before', minutes: 60 },
  { label: '24h before', minutes: 1440 },
] as const;

export function formatEventTime(start: { dateTime?: string; date?: string }): string {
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

export function buildReminderOverrides(
  minsList: number[],
  withEmail: boolean
): GoogleCalendarReminderOverride[] {
  const out: GoogleCalendarReminderOverride[] = [];
  for (const m of minsList) {
    if (out.length < 5) out.push({ method: 'popup', minutes: m });
    if (withEmail && out.length < 5) out.push({ method: 'email', minutes: m });
  }
  return out;
}

export function toggleLeadMinuteValue(current: number[], mins: number): number[] {
  if (current.includes(mins)) {
    return current.length > 1 ? current.filter((m) => m !== mins) : current;
  }
  return [...current, mins].sort((a, b) => a - b);
}
