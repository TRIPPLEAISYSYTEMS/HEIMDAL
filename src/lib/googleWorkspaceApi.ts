export interface GoogleTaskList {
  id: string;
  title: string;
}

export interface GoogleTaskItem {
  id: string;
  title: string;
  notes?: string;
  due?: string;
  status: 'needsAction' | 'completed';
  updated?: string;
}

export interface GoogleCalendarReminderOverride {
  method: 'popup' | 'email';
  minutes: number;
}

export interface GoogleCalendarEvent {
  id: string;
  summary: string;
  description?: string;
  htmlLink?: string;
  start: {
    dateTime?: string;
    date?: string;
    timeZone?: string;
  };
  end: {
    dateTime?: string;
    date?: string;
    timeZone?: string;
  };
  reminders?: {
    useDefault: boolean;
    overrides?: GoogleCalendarReminderOverride[];
  };
}

export class GoogleApiAuthError extends Error {
  constructor(message = 'Your Google session expired. Please reconnect your Google account.') {
    super(message);
    this.name = 'GoogleApiAuthError';
  }
}

async function googleFetch<T>(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers ?? {}),
    },
  });

  if (res.status === 401) {
    throw new GoogleApiAuthError();
  }

  if (res.status === 204) {
    return undefined as T;
  }

  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const errObj = data as { error?: { message?: string } } | null;
    const msg =
      errObj?.error?.message ||
      `Google Workspace request failed (HTTP ${res.status}).`;
    throw new Error(msg);
  }

  return data as T;
}

// --- Google Tasks v1 API ---

export async function listGoogleTaskLists(accessToken: string): Promise<GoogleTaskList[]> {
  const data = await googleFetch<{ items?: GoogleTaskList[] }>(
    'https://tasks.googleapis.com/tasks/v1/users/@me/lists?maxResults=20',
    accessToken
  );
  return Array.isArray(data.items) ? data.items : [];
}

export async function listGoogleTasks(
  accessToken: string,
  taskListId = '@default'
): Promise<GoogleTaskItem[]> {
  const safeListId = encodeURIComponent(taskListId);
  const data = await googleFetch<{ items?: GoogleTaskItem[] }>(
    `https://tasks.googleapis.com/tasks/v1/lists/${safeListId}/tasks?showCompleted=true&showHidden=false&maxResults=50`,
    accessToken
  );
  return Array.isArray(data.items) ? data.items : [];
}

export async function createGoogleTask(
  accessToken: string,
  taskListId: string,
  input: {
    title: string;
    notes?: string;
    dueIso?: string;
  }
): Promise<GoogleTaskItem> {
  const safeListId = encodeURIComponent(taskListId || '@default');
  const body: Record<string, unknown> = {
    title: input.title.trim().slice(0, 240),
  };
  if (input.notes?.trim()) {
    body.notes = input.notes.trim().slice(0, 2000);
  }
  if (input.dueIso) {
    body.due = input.dueIso;
  }
  return googleFetch<GoogleTaskItem>(
    `https://tasks.googleapis.com/tasks/v1/lists/${safeListId}/tasks`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );
}

export async function updateGoogleTask(
  accessToken: string,
  taskListId: string,
  taskId: string,
  patch: {
    title?: string;
    notes?: string;
    due?: string | null;
    status?: 'needsAction' | 'completed';
  }
): Promise<GoogleTaskItem> {
  const safeListId = encodeURIComponent(taskListId || '@default');
  const safeTaskId = encodeURIComponent(taskId);
  return googleFetch<GoogleTaskItem>(
    `https://tasks.googleapis.com/tasks/v1/lists/${safeListId}/tasks/${safeTaskId}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }
  );
}

export async function deleteGoogleTask(
  accessToken: string,
  taskListId: string,
  taskId: string
): Promise<void> {
  const safeListId = encodeURIComponent(taskListId || '@default');
  const safeTaskId = encodeURIComponent(taskId);
  await googleFetch<void>(
    `https://tasks.googleapis.com/tasks/v1/lists/${safeListId}/tasks/${safeTaskId}`,
    accessToken,
    { method: 'DELETE' }
  );
}

// --- Google Calendar v3 API ---

export async function listUpcomingCalendarEvents(
  accessToken: string,
  maxResults = 25
): Promise<GoogleCalendarEvent[]> {
  const timeMin = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const params = new URLSearchParams({
    timeMin,
    maxResults: String(maxResults),
    singleEvents: 'true',
    orderBy: 'startTime',
  });
  const data = await googleFetch<{ items?: GoogleCalendarEvent[] }>(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    accessToken
  );
  return Array.isArray(data.items) ? data.items : [];
}

export async function createCalendarReminderEvent(
  accessToken: string,
  input: {
    summary: string;
    description?: string;
    startIso: string;
    endIso: string;
    timeZone: string;
    overrides: GoogleCalendarReminderOverride[];
  }
): Promise<GoogleCalendarEvent> {
  const safeOverrides = input.overrides
    .filter((o) => Number.isFinite(o.minutes) && o.minutes >= 0 && o.minutes <= 40320)
    .slice(0, 5);

  const body = {
    summary: input.summary.trim().slice(0, 240),
    description: input.description?.trim().slice(0, 2000) || undefined,
    start: {
      dateTime: input.startIso,
      timeZone: input.timeZone,
    },
    end: {
      dateTime: input.endIso,
      timeZone: input.timeZone,
    },
    reminders: {
      useDefault: false,
      overrides:
        safeOverrides.length > 0
          ? safeOverrides
          : [{ method: 'popup', minutes: 0 }],
    },
  };

  return googleFetch<GoogleCalendarEvent>(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );
}

export async function updateCalendarEventReminders(
  accessToken: string,
  eventId: string,
  input: {
    summary?: string;
    overrides: GoogleCalendarReminderOverride[];
  }
): Promise<GoogleCalendarEvent> {
  const safeEventId = encodeURIComponent(eventId);
  const safeOverrides = input.overrides
    .filter((o) => Number.isFinite(o.minutes) && o.minutes >= 0 && o.minutes <= 40320)
    .slice(0, 5);

  const body: Record<string, unknown> = {
    reminders: {
      useDefault: false,
      overrides:
        safeOverrides.length > 0
          ? safeOverrides
          : [{ method: 'popup', minutes: 0 }],
    },
  };
  if (input.summary?.trim()) {
    body.summary = input.summary.trim().slice(0, 240);
  }

  return googleFetch<GoogleCalendarEvent>(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${safeEventId}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify(body),
    }
  );
}

export async function deleteCalendarEvent(
  accessToken: string,
  eventId: string
): Promise<void> {
  const safeEventId = encodeURIComponent(eventId);
  await googleFetch<void>(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${safeEventId}`,
    accessToken,
    { method: 'DELETE' }
  );
}
