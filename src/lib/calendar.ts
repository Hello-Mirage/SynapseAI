import { getValidGoogleAccessToken } from "@/lib/gmail";
import { distillEmailToMemRooms } from "@/lib/memrooms";
import {
  getGmailTokens,
  getMemRoomsDb,
  getSynapseConfig,
  saveGmailTokens,
} from "@/lib/store";
import { CalendarEventItem, CalendarStatus, MemRoom, MemShard } from "@/types/synapse";

interface GoogleCalendarApiEvent {
  id: string;
  summary?: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  attendees?: { email?: string; displayName?: string }[];
  organizer?: { email?: string; displayName?: string };
}

export async function getCalendarStatus(): Promise<CalendarStatus> {
  const [config, tokens] = await Promise.all([
    getSynapseConfig(),
    getGmailTokens(),
  ]);

  const calendarConnected = Boolean(
    tokens?.accessToken &&
      tokens.scopes?.some((s) => s.toLowerCase().includes("calendar"))
  );

  return {
    oauthConfigured: Boolean(config.googleClientId && config.googleClientSecret),
    googleClientId: config.googleClientId || undefined,
    connected: Boolean(tokens?.accessToken),
    calendarConnected,
    email: tokens?.email,
    lastSyncAt: tokens?.calendarLastSyncAt,
    upcomingEvents: tokens?.calendarEvents ?? [],
  };
}

export async function fetchUpcomingCalendarEvents(
  daysAhead = 14,
  maxResults = 15
): Promise<CalendarEventItem[]> {
  const tokens = await getValidGoogleAccessToken();
  const timeMin = new Date().toISOString();
  const timeMax = new Date(
    Date.now() + Math.max(1, daysAhead) * 86_400_000
  ).toISOString();

  const params = new URLSearchParams({
    timeMin,
    timeMax,
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: String(Math.min(Math.max(maxResults, 1), 30)),
  });

  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${tokens.accessToken}` },
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Calendar fetch failed: ${errText}`);
  }

  const data = (await res.json()) as { items?: GoogleCalendarApiEvent[] };
  const events: CalendarEventItem[] = (data.items ?? []).map((ev) => ({
    id: ev.id,
    summary: ev.summary || "(Untitled Event)",
    description: ev.description,
    location: ev.location,
    htmlLink: ev.htmlLink,
    start: ev.start?.dateTime || ev.start?.date || new Date().toISOString(),
    end: ev.end?.dateTime || ev.end?.date || new Date().toISOString(),
    attendees: (ev.attendees ?? [])
      .map((a) => a.displayName || a.email || "")
      .filter(Boolean),
  }));

  await saveGmailTokens({
    ...tokens,
    calendarLastSyncAt: new Date().toISOString(),
    calendarEvents: events,
  });

  return events;
}

export async function syncCalendarToMemRooms(daysAhead = 14): Promise<{
  fetched: number;
  ingested: number;
  skipped: number;
  events: CalendarEventItem[];
  createdShards: MemShard[];
  touchedRooms: MemRoom[];
}> {
  const events = await fetchUpcomingCalendarEvents(daysAhead, 20);
  const existingDb = await getMemRoomsDb();
  const seen = new Set(existingDb.ingestedIds);

  const createdShards: MemShard[] = [];
  const touchedRoomsMap = new Map<string, MemRoom>();
  let ingested = 0;
  let skipped = 0;

  for (const ev of events) {
    const extId = `cal:${ev.id}`;
    if (seen.has(extId)) {
      skipped += 1;
      continue;
    }

    const bodyParts = [
      `Calendar Event: ${ev.summary}`,
      `Starts: ${ev.start}`,
      `Ends: ${ev.end}`,
      ev.location ? `Location: ${ev.location}` : "",
      ev.attendees.length > 0 ? `Attendees: ${ev.attendees.join(", ")}` : "",
      ev.description ? `Notes: ${ev.description}` : "",
    ].filter(Boolean);

    const res = await distillEmailToMemRooms({
      channel: "calendar",
      externalId: extId,
      from: ev.attendees[0] || "Google Calendar",
      subject: ev.summary,
      body: bodyParts.join("\n"),
      receivedAt: ev.start,
    });

    seen.add(extId);
    ingested += 1;
    createdShards.push(...res.createdShards);
    for (const r of res.touchedRooms) {
      touchedRoomsMap.set(r.id, r);
    }
  }

  return {
    fetched: events.length,
    ingested,
    skipped,
    events,
    createdShards,
    touchedRooms: Array.from(touchedRoomsMap.values()),
  };
}

export async function createGoogleCalendarEvent(params: {
  summary: string;
  startIso: string;
  endIso?: string;
  description?: string;
  location?: string;
  attendees?: string[];
}): Promise<CalendarEventItem> {
  const tokens = await getValidGoogleAccessToken();
  const startDate = new Date(params.startIso);
  if (Number.isNaN(startDate.getTime())) {
    throw new Error(`Invalid event start time: ${params.startIso}`);
  }
  const endDate = params.endIso
    ? new Date(params.endIso)
    : new Date(startDate.getTime() + 3_600_000);

  const payload = {
    summary: params.summary,
    description: params.description,
    location: params.location,
    start: { dateTime: startDate.toISOString() },
    end: {
      dateTime: Number.isNaN(endDate.getTime())
        ? new Date(startDate.getTime() + 3_600_000).toISOString()
        : endDate.toISOString(),
    },
    ...(params.attendees && params.attendees.length > 0
      ? { attendees: params.attendees.map((email) => ({ email })) }
      : {}),
  };

  const res = await fetch(
    "https://www.googleapis.com/calendar/v3/calendars/primary/events",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokens.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Calendar create failed: ${errText}`);
  }

  const ev = (await res.json()) as GoogleCalendarApiEvent;
  const created: CalendarEventItem = {
    id: ev.id,
    summary: ev.summary || params.summary,
    description: ev.description,
    location: ev.location,
    htmlLink: ev.htmlLink,
    start: ev.start?.dateTime || startDate.toISOString(),
    end: ev.end?.dateTime || endDate.toISOString(),
    attendees: params.attendees ?? [],
  };

  await saveGmailTokens({
    ...tokens,
    calendarLastSyncAt: new Date().toISOString(),
    calendarEvents: [created, ...(tokens.calendarEvents ?? [])].slice(0, 20),
  });

  await distillEmailToMemRooms({
    channel: "calendar",
    externalId: `cal:${created.id}`,
    from: "Google Calendar",
    subject: created.summary,
    body: `Scheduled event "${created.summary}" at ${created.start}${
      created.location ? ` (${created.location})` : ""
    }.`,
    receivedAt: created.start,
  });

  return created;
}
