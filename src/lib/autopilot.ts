import {
  createGoogleCalendarEvent,
  getCalendarStatus,
  syncCalendarToMemRooms,
} from "@/lib/calendar";
import { fetchRecentGmailMessages } from "@/lib/gmail";
import { enqueueInterCommand, isInterDeviceConnected } from "@/lib/inter";
import { callLLMJson } from "@/lib/llm";
import { executeMcpTool } from "@/lib/mcp";
import { distillEmailToMemRooms } from "@/lib/memrooms";
import {
  getAutopilotDb,
  getGmailTokens,
  getInterDb,
  getMcpDb,
  getMemRoomsDb,
  saveAutopilotDb,
} from "@/lib/store";
import {
  AutopilotPublicState,
  AutopilotRunLog,
  CalendarActionTrace,
  McpToolTrace,
} from "@/types/synapse";

const g = globalThis as typeof globalThis & {
  __synapseAutopilotTimer?: ReturnType<typeof setInterval>;
  __synapseAutopilotTicking?: boolean;
  __synapseAutopilotBooted?: boolean;
};

interface PlannedCalendarEvent {
  summary: string;
  startIso: string;
  endIso?: string;
  location?: string;
  attendees?: string[];
}

interface PlannedTriggerActions {
  calendarEvents?: PlannedCalendarEvent[];
  mcpCalls?: {
    serverId: string;
    toolName: string;
    args?: Record<string, unknown>;
  }[];
  summary?: string;
}

function detectFallbackCalendarEvent(
  subject: string,
  body: string
): PlannedCalendarEvent | null {
  const text = `${subject}\n${body}`;
  const isSchedulable =
    /\b(meeting|sync|call|appointment|flight|demo|interview|schedule|scheduled|due|deadline|reminder)\b/i.test(
      text
    );
  if (!isSchedulable) return null;

  // Match explicit ISO datetime or date + optional time
  const isoDateTime = text.match(
    /\b(20\d{2}-\d{2}-\d{2})(?:[T\s](\d{1,2}:\d{2})(?:\s*(AM|PM))?)?\b/i
  );
  if (isoDateTime) {
    const datePart = isoDateTime[1];
    let hour = 9;
    let minute = 0;
    if (isoDateTime[2]) {
      const [h, m] = isoDateTime[2].split(":").map(Number);
      hour = h;
      minute = m;
      if (isoDateTime[3]?.toUpperCase() === "PM" && hour < 12) hour += 12;
      if (isoDateTime[3]?.toUpperCase() === "AM" && hour === 12) hour = 0;
    }
    const hh = String(hour).padStart(2, "0");
    const mm = String(minute).padStart(2, "0");
    return {
      summary: subject || "Scheduled Event",
      startIso: new Date(`${datePart}T${hh}:${mm}:00`).toISOString(),
    };
  }

  // Match "tomorrow at 3pm" / "tomorrow at 15:00"
  const relMatch = text.match(
    /\b(today|tomorrow)\b(?:\s+at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?)?/i
  );
  if (relMatch) {
    const base = new Date();
    if (relMatch[1].toLowerCase() === "tomorrow") {
      base.setDate(base.getDate() + 1);
    }
    let hour = relMatch[2] ? Number(relMatch[2]) : 10;
    const minute = relMatch[3] ? Number(relMatch[3]) : 0;
    const ampm = relMatch[4]?.toLowerCase();
    if (ampm === "pm" && hour < 12) hour += 12;
    if (ampm === "am" && hour === 12) hour = 0;
    base.setHours(hour, minute, 0, 0);
    return {
      summary: subject || "Scheduled Event",
      startIso: base.toISOString(),
    };
  }

  // Match Month Day (e.g. "Dec 10 at 08:40" or "December 15, 2026")
  const monthMatch = text.match(
    /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{1,2})(?:,?\s*(20\d{2}))?(?:\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?)?/i
  );
  if (monthMatch) {
    const year = monthMatch[3] ? Number(monthMatch[3]) : new Date().getFullYear();
    const parsed = new Date(`${monthMatch[1]} ${monthMatch[2]}, ${year}`);
    if (!Number.isNaN(parsed.getTime())) {
      let hour = monthMatch[4] ? Number(monthMatch[4]) : 10;
      const minute = monthMatch[5] ? Number(monthMatch[5]) : 0;
      const ampm = monthMatch[6]?.toLowerCase();
      if (ampm === "pm" && hour < 12) hour += 12;
      if (ampm === "am" && hour === 12) hour = 0;
      parsed.setHours(hour, minute, 0, 0);
      return {
        summary: subject || "Scheduled Event",
        startIso: parsed.toISOString(),
      };
    }
  }

  return null;
}

export async function processIncomingEvent(input: {
  triggerSource: "gmail" | "webhook" | "manual";
  externalId?: string;
  from: string;
  subject: string;
  body: string;
  receivedAt?: string;
}): Promise<AutopilotRunLog> {
  const receivedAt = input.receivedAt || new Date().toISOString();
  const [autopilotDb, calStatus, mcpDb, interDb] = await Promise.all([
    getAutopilotDb(),
    getCalendarStatus(),
    getMcpDb(),
    getInterDb(),
  ]);

  let distilledRooms: string[] = [];
  let distilledShardsCount = 0;

  if (autopilotDb.rules.autoDistillToMemRooms) {
    const channel =
      input.triggerSource === "gmail"
        ? "gmail"
        : input.triggerSource === "webhook"
        ? "webhook"
        : "manual";

    const res = await distillEmailToMemRooms({
      channel,
      externalId: input.externalId,
      from: input.from,
      subject: input.subject,
      body: input.body,
      receivedAt,
    });
    distilledShardsCount = res.createdShards.length;
    distilledRooms = res.touchedRooms.map((r) => r.id);
  }

  const enabledMcpTools = autopilotDb.rules.autoRunMcpTasks
    ? mcpDb.servers
        .filter((s) => s.enabled)
        .flatMap((s) =>
          s.tools.map((t) => ({
            serverId: s.id,
            serverName: s.name,
            toolName: t.name,
            description: t.description ?? "",
          }))
        )
    : [];

  let planned: PlannedTriggerActions | null = null;
  if (
    autopilotDb.rules.autoScheduleCalendar ||
    (autopilotDb.rules.autoRunMcpTasks && enabledMcpTools.length > 0)
  ) {
    const systemPrompt = [
      "You are the Synapse Autopilot Event Triage Agent.",
      `Current time: ${new Date().toISOString()}`,
      "Inspect the incoming email/message and decide:",
      autopilotDb.rules.autoScheduleCalendar
        ? "1. calendarEvents: Extract any concrete meeting, call, flight, appointment, or deadline that belongs on the user's calendar. Use ISO 8601 dateTime strings."
        : "1. calendarEvents: [] (disabled)",
      autopilotDb.rules.autoRunMcpTasks && enabledMcpTools.length > 0
        ? `2. mcpCalls: Optionally invoke any appropriate connected MCP tools for clear action items.\nAvailable MCP tools: ${JSON.stringify(
            enabledMcpTools.slice(0, 20)
          )}`
        : "2. mcpCalls: []",
      'Return strict JSON: { "summary": "1-sentence action summary", "calendarEvents": [{ "summary": "...", "startIso": "...", "endIso": "...", "location": "..." }], "mcpCalls": [{ "serverId": "...", "toolName": "...", "args": {} }] }',
    ].join("\n\n");

    const userPrompt = [
      `Source: ${input.triggerSource}`,
      `From: ${input.from}`,
      `Subject: ${input.subject}`,
      `Received: ${receivedAt}`,
      `Body:\n${input.body.slice(0, 3500)}`,
    ].join("\n");

    const llmRes = await callLLMJson<PlannedTriggerActions>(
      systemPrompt,
      userPrompt
    );
    planned = llmRes?.data ?? null;
  }

  // Fallback calendar detection when running without cloud LLM
  if (
    autopilotDb.rules.autoScheduleCalendar &&
    (!planned?.calendarEvents || planned.calendarEvents.length === 0)
  ) {
    const detected = detectFallbackCalendarEvent(input.subject, input.body);
    if (detected) {
      planned = {
        ...(planned ?? {}),
        calendarEvents: [detected],
      };
    }
  }

  const calendarActions: CalendarActionTrace[] = [];
  if (autopilotDb.rules.autoScheduleCalendar) {
    for (const ev of (planned?.calendarEvents ?? []).slice(0, 2)) {
      if (!ev.summary || !ev.startIso) continue;
      if (!calStatus.calendarConnected) {
        calendarActions.push({
          action: "create",
          summary: ev.summary,
          start: ev.startIso,
          status: "skipped (Google Calendar not connected)",
        });
        continue;
      }
      try {
        const created = await createGoogleCalendarEvent({
          summary: ev.summary,
          startIso: ev.startIso,
          endIso: ev.endIso,
          location: ev.location,
          attendees: ev.attendees,
          description: `Auto-scheduled by Synapse from ${input.triggerSource}: ${input.from}`,
        });
        calendarActions.push({
          action: "create",
          summary: created.summary,
          start: created.start,
          status: "created",
        });
      } catch (err) {
        calendarActions.push({
          action: "create",
          summary: ev.summary,
          start: ev.startIso,
          status: err instanceof Error ? err.message : "failed",
        });
      }
    }
  }

  const mcpActions: McpToolTrace[] = [];
  if (autopilotDb.rules.autoRunMcpTasks) {
    for (const mc of (planned?.mcpCalls ?? []).slice(0, 2)) {
      try {
        const res = await executeMcpTool({
          serverId: mc.serverId,
          toolName: mc.toolName,
          args: mc.args ?? {},
        });
        mcpActions.push({
          serverId: mc.serverId,
          serverName: res.serverName,
          toolName: res.toolName,
          args: mc.args ?? {},
          output: res.output.slice(0, 500),
          ok: res.ok,
        });
      } catch (err) {
        mcpActions.push({
          serverId: mc.serverId,
          serverName: mc.serverId,
          toolName: mc.toolName,
          args: mc.args ?? {},
          output: err instanceof Error ? err.message : "failed",
          ok: false,
        });
      }
    }
  }

  const interActions: string[] = [];
  if (
    autopilotDb.rules.autoNotifyInterPc &&
    isInterDeviceConnected(interDb) &&
    interDb.device?.enabledSkills.includes("clipboard_write")
  ) {
    try {
      const note = `[Synapse Autopilot] ${input.subject} — ${
        calendarActions[0]?.summary || input.from
      }`;
      await enqueueInterCommand("clipboard_write", { text: note }, "agent");
      interActions.push(`clipboard_write (${interDb.device.deviceName})`);
    } catch {
      // Non-fatal
    }
  }

  const summary =
    planned?.summary ||
    `Distilled into ${distilledRooms.length} MemRoom(s)${
      calendarActions.length > 0
        ? `, calendar: ${calendarActions.map((c) => `${c.summary} [${c.status}]`).join("; ")}`
        : ""
    }.`;

  const log: AutopilotRunLog = {
    id: `auto-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    triggerSource: input.triggerSource,
    eventTitle: input.subject || "(Untitled Event)",
    from: input.from,
    distilledRooms,
    distilledShardsCount,
    calendarActions,
    mcpActions,
    interActions,
    summary,
    status: "completed",
    createdAt: new Date().toISOString(),
  };

  const latestDb = await getAutopilotDb();
  latestDb.lastRunAt = log.createdAt;
  latestDb.logs = [log, ...latestDb.logs].slice(0, 50);
  await saveAutopilotDb(latestDb);

  return log;
}

export async function runAutopilotTick(): Promise<{
  processedCount: number;
  logs: AutopilotRunLog[];
}> {
  if (g.__synapseAutopilotTicking) {
    return { processedCount: 0, logs: [] };
  }

  g.__synapseAutopilotTicking = true;
  const createdLogs: AutopilotRunLog[] = [];

  try {
    const [autopilotDb, tokens, memDb] = await Promise.all([
      getAutopilotDb(),
      getGmailTokens(),
      getMemRoomsDb(),
    ]);

    const seen = new Set(memDb.ingestedIds);

    // 1. Poll Gmail for new emails
    if (tokens?.accessToken) {
      const hasGmailScope =
        !tokens.scopes ||
        tokens.scopes.length === 0 ||
        tokens.scopes.some((s) => s.toLowerCase().includes("gmail"));

      if (hasGmailScope) {
        try {
          const emails = await fetchRecentGmailMessages({
            maxResults: 10,
            query: autopilotDb.gmailQuery,
          });

          for (const email of emails) {
            if (seen.has(email.id)) continue;
            seen.add(email.id);
            const log = await processIncomingEvent({
              triggerSource: "gmail",
              externalId: email.id,
              from: email.from,
              subject: email.subject,
              body: email.body,
              receivedAt: email.receivedAt,
            });
            createdLogs.push(log);
          }
        } catch (err) {
          const cur = await getAutopilotDb();
          cur.lastError =
            err instanceof Error ? err.message : "Gmail autopoll error.";
          await saveAutopilotDb(cur);
        }
      }

      // 2. Sync Google Calendar updates into MemRooms
      const hasCalScope = tokens.scopes?.some((s) =>
        s.toLowerCase().includes("calendar")
      );
      if (hasCalScope && autopilotDb.rules.autoDistillToMemRooms) {
        try {
          const calSync = await syncCalendarToMemRooms(14);
          if (calSync.ingested > 0) {
            const cur = await getAutopilotDb();
            const calLog: AutopilotRunLog = {
              id: `auto-cal-${Date.now()}`,
              triggerSource: "calendar",
              eventTitle: `Synced ${calSync.ingested} Google Calendar event(s)`,
              from: "Google Calendar",
              distilledRooms: calSync.touchedRooms.map((r) => r.id),
              distilledShardsCount: calSync.createdShards.length,
              calendarActions: [],
              mcpActions: [],
              interActions: [],
              summary: `Distilled ${calSync.ingested} upcoming event(s) into MemRooms.`,
              status: "completed",
              createdAt: new Date().toISOString(),
            };
            cur.logs = [calLog, ...cur.logs].slice(0, 50);
            cur.lastRunAt = calLog.createdAt;
            await saveAutopilotDb(cur);
            createdLogs.push(calLog);
          }
        } catch {
          // Non-fatal
        }
      }
    }

    const latest = await getAutopilotDb();
    latest.lastRunAt = new Date().toISOString();
    latest.lastError = undefined;
    await saveAutopilotDb(latest);

    return { processedCount: createdLogs.length, logs: createdLogs };
  } finally {
    g.__synapseAutopilotTicking = false;
  }
}

export async function syncAutopilotScheduler(): Promise<void> {
  if (g.__synapseAutopilotTimer) {
    clearInterval(g.__synapseAutopilotTimer);
    g.__synapseAutopilotTimer = undefined;
  }

  const db = await getAutopilotDb();
  if (!db.enabled) return;

  const intervalMs = Math.max(15, db.pollIntervalSec) * 1000;
  g.__synapseAutopilotTimer = setInterval(() => {
    void runAutopilotTick();
  }, intervalMs);
}

export async function ensureAutopilotBooted(): Promise<void> {
  if (g.__synapseAutopilotBooted) return;
  g.__synapseAutopilotBooted = true;
  await syncAutopilotScheduler();
}

export async function getAutopilotPublicState(): Promise<AutopilotPublicState> {
  const db = await getAutopilotDb();
  return {
    ...db,
    isTicking: Boolean(g.__synapseAutopilotTicking),
  };
}
