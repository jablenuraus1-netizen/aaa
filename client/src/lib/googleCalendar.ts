export interface GoogleCalendarListEntry {
  id: string;
  summary: string;
  description?: string;
  timeZone?: string;
  primary?: boolean;
  accessRole?: string;
  backgroundColor?: string;
}

export interface GoogleCalendarDateTime {
  dateTime?: string;
  date?: string;
  timeZone?: string;
}

export interface GoogleCalendarEvent {
  id: string;
  summary?: string;
  description?: string;
  location?: string;
  status?: string;
  htmlLink?: string;
  start: GoogleCalendarDateTime;
  end: GoogleCalendarDateTime;
  attendees?: Array<{
    email: string;
    displayName?: string;
    responseStatus?: string;
  }>;
}

export interface CalendarEventMutationInput {
  summary: string;
  description?: string;
  location?: string;
  startIso: string;
  endIso: string;
}

export class GoogleCalendarAuthError extends Error {
  constructor(message = 'Your Google Calendar session has expired. Please sign in with Google again.') {
    super(message);
    this.name = 'GoogleCalendarAuthError';
  }
}

const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';

async function calendarFetch<T>(
  path: string,
  accessToken: string,
  init: RequestInit = {},
): Promise<T> {
  if (!accessToken) {
    throw new GoogleCalendarAuthError('Missing Google Calendar access token.');
  }

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${CALENDAR_API_BASE}${path}`, {
    ...init,
    headers,
  });

  if (res.status === 401) {
    throw new GoogleCalendarAuthError();
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  const data = text ? JSON.parse(text) : {};

  if (!res.ok) {
    const msg =
      data?.error?.message ||
      `Google Calendar API request failed (${res.status}).`;
    throw new Error(msg);
  }

  return data as T;
}

export async function listGoogleCalendars(
  accessToken: string,
): Promise<GoogleCalendarListEntry[]> {
  const data = await calendarFetch<{ items?: GoogleCalendarListEntry[] }>(
    '/users/me/calendarList?minAccessRole=reader',
    accessToken,
  );
  return data.items ?? [];
}

export async function listGoogleCalendarEvents(
  accessToken: string,
  calendarId = 'primary',
  options?: {
    timeMin?: string;
    timeMax?: string;
    maxResults?: number;
  },
): Promise<GoogleCalendarEvent[]> {
  const params = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: String(options?.maxResults ?? 25),
    timeMin: options?.timeMin ?? new Date().toISOString(),
  });
  if (options?.timeMax) {
    params.set('timeMax', options.timeMax);
  }

  const encodedId = encodeURIComponent(calendarId);
  const data = await calendarFetch<{ items?: GoogleCalendarEvent[] }>(
    `/calendars/${encodedId}/events?${params.toString()}`,
    accessToken,
  );
  return data.items ?? [];
}

export async function createGoogleCalendarEvent(
  accessToken: string,
  calendarId: string,
  input: CalendarEventMutationInput,
): Promise<GoogleCalendarEvent> {
  const encodedId = encodeURIComponent(calendarId);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  return calendarFetch<GoogleCalendarEvent>(
    `/calendars/${encodedId}/events`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        summary: input.summary,
        ...(input.description ? { description: input.description } : {}),
        ...(input.location ? { location: input.location } : {}),
        start: { dateTime: input.startIso, timeZone },
        end: { dateTime: input.endIso, timeZone },
      }),
    },
  );
}

export async function updateGoogleCalendarEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
  input: CalendarEventMutationInput,
): Promise<GoogleCalendarEvent> {
  const encodedCal = encodeURIComponent(calendarId);
  const encodedEvent = encodeURIComponent(eventId);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  return calendarFetch<GoogleCalendarEvent>(
    `/calendars/${encodedCal}/events/${encodedEvent}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify({
        summary: input.summary,
        description: input.description ?? '',
        location: input.location ?? '',
        start: { dateTime: input.startIso, timeZone },
        end: { dateTime: input.endIso, timeZone },
      }),
    },
  );
}

export async function deleteGoogleCalendarEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
): Promise<void> {
  const encodedCal = encodeURIComponent(calendarId);
  const encodedEvent = encodeURIComponent(eventId);

  await calendarFetch<void>(
    `/calendars/${encodedCal}/events/${encodedEvent}`,
    accessToken,
    { method: 'DELETE' },
  );
}
