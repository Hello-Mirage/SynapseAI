import {
  createGoogleCalendarEvent,
  fetchUpcomingCalendarEvents,
  getCalendarStatus,
} from "@/lib/calendar";
import {
  enqueueInterCommand,
  isInterDeviceConnected,
  matchFallbackSkillIntent,
} from "@/lib/inter";
import { callLLMJson, callLLMText } from "@/lib/llm";
import { executeMcpTool } from "@/lib/mcp";
import {
  buildLocalAgentReply,
  decomposePromptContexts,
  searchMemRooms,
} from "@/lib/memrooms";
import { getInterDb, getMcpDb, getMemRoomsDb } from "@/lib/store";
import {
  CalendarActionTrace,
  InterCommand,
  InterSkillName,
  McpToolTrace,
  MemRoomTrace,
} from "@/types/synapse";

export async function runSynapseAgent(
  prompt: string,
  history: { role: "user" | "assistant"; content: string }[] = []
): Promise<{ reply: string; trace: MemRoomTrace }> {
  const [db, interDb, mcpDb, calStatus] = await Promise.all([
    getMemRoomsDb(),
    getInterDb(),
    getMcpDb(),
    getCalendarStatus(),
  ]);

  const interConnected = isInterDeviceConnected(interDb);
  const enabledSkills = interDb.device?.enabledSkills ?? [];

  const activeMcpTools = mcpDb.servers
    .filter((s) => s.enabled)
    .flatMap((s) =>
      s.tools.map((t) => ({
        serverId: s.id,
        serverName: s.name,
        toolName: t.name,
        description: t.description ?? "",
        inputSchema: t.inputSchema,
      }))
    );

  // Pass 1: Prompt -> Context Decomposition -> Searchable Tokens
  const decomp = await decomposePromptContexts(prompt, db.rooms);

  // MemRooms Lookup across multiple rooms together
  const routing = searchMemRooms(decomp.contexts, db.rooms, db.shards);

  const memoryPayload = routing.recalledShards.map((s) => ({
    rooms: s.roomIds,
    subjects: s.subjects,
    objects: s.objects,
    nouns: s.nouns,
    timeAnchor: s.timeAnchor,
    tie: s.tie,
    fact: s.fact,
    source: {
      channel: s.source.channel,
      from: s.source.from,
      subject: s.source.subject,
    },
  }));

  const recentHistory = history
    .slice(-6)
    .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
    .join("\n");

  const userPrompt = recentHistory
    ? `Recent conversation:\n${recentHistory}\n\nUser request: ${prompt}`
    : prompt;

  const dispatchedCommands: InterCommand[] = [];
  const mcpCalls: McpToolTrace[] = [];
  const calendarActions: CalendarActionTrace[] = [];
  let replyText: string | null = null;
  let providerUsed = decomp.providerUsed;

  const hasToolSurface =
    (interConnected && enabledSkills.length > 0) ||
    calStatus.calendarConnected ||
    activeMcpTools.length > 0;

  if (hasToolSurface) {
    const sections: string[] = [
      "You are Synapse, a personal automation agent backed by MemRooms memory, Google Calendar, MCP servers, and Synapse Inter Computer Use.",
      `Current time: ${new Date().toISOString()}`,
      `Matched MemRooms: ${
        routing.matchedRooms.map((r) => `${r.name} (${r.id})`).join(", ") || "none"
      }`,
      `Recalled MemRooms Shards:\n${JSON.stringify(memoryPayload, null, 2)}`,
    ];

    if (calStatus.calendarConnected) {
      sections.push(
        [
          "Google Calendar IS CONNECTED.",
          `Cached upcoming events (${calStatus.upcomingEvents.length}): ${JSON.stringify(
            calStatus.upcomingEvents.slice(0, 8)
          )}`,
          'You may include calendarCalls: [{ "action": "list" | "create", "summary": "...", "startIso": "ISO8601", "endIso": "ISO8601", "location": "..." }]',
        ].join("\n")
      );
    }

    if (activeMcpTools.length > 0) {
      sections.push(
        [
          "Connected MCP Tools:",
          JSON.stringify(activeMcpTools.slice(0, 30), null, 2),
          'You may include mcpCalls: [{ "serverId": "...", "toolName": "...", "args": {} }]',
        ].join("\n")
      );
    }

    if (interConnected && enabledSkills.length > 0) {
      sections.push(
        [
          `Synapse Inter PC client IS CONNECTED (${interDb.device?.deviceName}).`,
          `Enabled Computer Use skills: ${enabledSkills.join(", ")}.`,
          'You may include skillCalls: [{ "skill": "...", "args": {} }]',
        ].join("\n")
      );
    }

    sections.push(
      'Return strict JSON: { "reply": "concise message", "skillCalls": [], "mcpCalls": [], "calendarCalls": [] }'
    );

    const llmJson = await callLLMJson<{
      reply?: string;
      skillCalls?: { skill: InterSkillName; args?: Record<string, unknown> }[];
      mcpCalls?: {
        serverId: string;
        toolName: string;
        args?: Record<string, unknown>;
      }[];
      calendarCalls?: {
        action: "list" | "create";
        summary?: string;
        startIso?: string;
        endIso?: string;
        location?: string;
      }[];
    }>(sections.join("\n\n"), userPrompt);

    if (llmJson) {
      providerUsed = llmJson.providerUsed;
      replyText = llmJson.data.reply?.trim() ?? null;

      for (const call of (llmJson.data.skillCalls ?? []).slice(0, 3)) {
        try {
          const cmd = await enqueueInterCommand(
            call.skill,
            call.args ?? {},
            "agent"
          );
          dispatchedCommands.push(cmd);
        } catch {
          // Ignore disallowed skill
        }
      }

      for (const calCall of (llmJson.data.calendarCalls ?? []).slice(0, 2)) {
        try {
          if (calCall.action === "create" && calCall.summary && calCall.startIso) {
            const ev = await createGoogleCalendarEvent({
              summary: calCall.summary,
              startIso: calCall.startIso,
              endIso: calCall.endIso,
              location: calCall.location,
            });
            calendarActions.push({
              action: "create",
              summary: ev.summary,
              start: ev.start,
              status: "created",
            });
          } else if (calCall.action === "list") {
            const events = await fetchUpcomingCalendarEvents(14, 10);
            calendarActions.push({
              action: "list",
              summary: `Fetched ${events.length} upcoming event(s)`,
              status: "ok",
            });
          }
        } catch (err) {
          calendarActions.push({
            action: calCall.action,
            summary: calCall.summary ?? "Calendar action",
            status: err instanceof Error ? err.message : "failed",
          });
        }
      }

      for (const mc of (llmJson.data.mcpCalls ?? []).slice(0, 3)) {
        try {
          const res = await executeMcpTool({
            serverId: mc.serverId,
            toolName: mc.toolName,
            args: mc.args ?? {},
          });
          mcpCalls.push({
            serverId: mc.serverId,
            serverName: res.serverName,
            toolName: res.toolName,
            args: mc.args ?? {},
            output: res.output.slice(0, 2000),
            ok: res.ok,
          });
        } catch (err) {
          mcpCalls.push({
            serverId: mc.serverId,
            serverName: mc.serverId,
            toolName: mc.toolName,
            args: mc.args ?? {},
            output: err instanceof Error ? err.message : "MCP call failed",
            ok: false,
          });
        }
      }

      // If live MCP or Calendar tool outputs returned data, synthesize a final grounded reply
      if (mcpCalls.length > 0 || calendarActions.length > 0) {
        const followup = await callLLMText(
          "You are Synapse. Summarize the tool results concisely for the user.",
          `User asked: ${prompt}\n\nInitial reply: ${
            replyText ?? ""
          }\n\nMCP results: ${JSON.stringify(
            mcpCalls
          )}\n\nCalendar actions: ${JSON.stringify(calendarActions)}`
        );
        if (followup) {
          replyText = followup.text;
        }
      }
    } else {
      // Deterministic offline fallback for PC skills + Calendar list
      if (interConnected) {
        const fallbackSkill = matchFallbackSkillIntent(prompt, enabledSkills);
        if (fallbackSkill) {
          try {
            const cmd = await enqueueInterCommand(
              fallbackSkill.skill,
              fallbackSkill.args,
              "agent"
            );
            dispatchedCommands.push(cmd);
            replyText = `Dispatched **${fallbackSkill.skill}** to connected PC (**${interDb.device?.deviceName}**). Check the Synapse Inter console for live output.`;
          } catch {
            // Ignore
          }
        }
      }

      if (
        !replyText &&
        calStatus.calendarConnected &&
        /\b(calendar|schedule|meetings?|events?|agenda)\b/i.test(prompt)
      ) {
        try {
          const events = await fetchUpcomingCalendarEvents(14, 10);
          calendarActions.push({
            action: "list",
            summary: `Fetched ${events.length} upcoming event(s)`,
            status: "ok",
          });
          replyText =
            events.length === 0
              ? "Your Google Calendar has no upcoming events in the next 14 days."
              : [
                  "Upcoming Google Calendar events:",
                  ...events.map(
                    (e) =>
                      `- **${e.summary}** (${e.start})${
                        e.location ? ` · ${e.location}` : ""
                      }`
                  ),
                ].join("\n");
        } catch (err) {
          replyText =
            err instanceof Error
              ? err.message
              : "Could not load Google Calendar events.";
        }
      }
    }
  } else if (routing.recalledShards.length > 0) {
    const systemPrompt = [
      "You are Synapse, a personal automation agent backed by MemRooms memory.",
      "You have received distilled memory shards recalled from multiple MemRooms matching the user's decomposed contexts.",
      "Answer concisely and accurately using these recalled shards, and mention which MemRoom(s) or time anchors support each detail.",
      `Matched MemRooms: ${routing.matchedRooms
        .map((r) => `${r.name} (${r.id})`)
        .join(", ")}`,
      `Recalled Shards:\n${JSON.stringify(memoryPayload, null, 2)}`,
    ].join("\n\n");

    const llmReply = await callLLMText(systemPrompt, userPrompt);
    if (llmReply) {
      replyText = llmReply.text;
      providerUsed = llmReply.providerUsed;
    }
  } else if (
    matchFallbackSkillIntent(prompt, [
      "system_info",
      "screenshot",
      "open_url",
      "open_app",
      "clipboard_read",
      "run_shell",
    ])
  ) {
    replyText =
      "Synapse Inter is not connected right now. Pair and connect the **Synapse Inter** Tauri app in the **Synapse Inter** tab before Computer Use skills can run.";
  }

  const trace: MemRoomTrace = {
    decomposedContexts: decomp.contexts,
    searchableTokens: routing.searchableTokens,
    matchedRooms: routing.matchedRooms,
    recalledShards: routing.recalledShards,
    dispatchedCommands:
      dispatchedCommands.length > 0 ? dispatchedCommands : undefined,
    mcpCalls: mcpCalls.length > 0 ? mcpCalls : undefined,
    calendarActions:
      calendarActions.length > 0 ? calendarActions : undefined,
    providerUsed,
  };

  return {
    reply: replyText ?? buildLocalAgentReply(prompt, trace),
    trace,
  };
}
