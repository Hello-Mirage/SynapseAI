import {
  createGoogleCalendarEvent,
  fetchUpcomingCalendarEvents,
  getCalendarStatus,
} from "@/lib/calendar";
import {
  ALL_INTER_SKILLS,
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

export async function waitForInterCommandResult(
  commandId: string,
  timeoutMs = 2000
): Promise<InterCommand | null> {
  if (process.env.VITEST || timeoutMs <= 0) {
    const db = await getInterDb();
    return db.commands.find((c) => c.id === commandId) ?? null;
  }
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const db = await getInterDb();
    const cmd = db.commands.find((c) => c.id === commandId);
    if (cmd && (cmd.status === "completed" || cmd.status === "failed")) {
      return cmd;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  const db = await getInterDb();
  return db.commands.find((c) => c.id === commandId) ?? null;
}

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
    const skillDetails = ALL_INTER_SKILLS.filter((s) =>
      enabledSkills.includes(s.id)
    ).map((s) => ({
      skill: s.id,
      label: s.label,
      description: s.description,
    }));

    const baseSections: string[] = [
      "You are Synapse, an autonomous iterative automation agent backed by MemRooms memory, Google Calendar, MCP servers, and Synapse Inter PC Computer Use skills.",
      `Current time: ${new Date().toISOString()}`,
      `Matched MemRooms: ${
        routing.matchedRooms.map((r) => `${r.name} (${r.id})`).join(", ") || "none"
      }`,
      `Recalled MemRooms Shards:\n${JSON.stringify(memoryPayload, null, 2)}`,
    ];

    if (calStatus.calendarConnected) {
      baseSections.push(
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
      baseSections.push(
        [
          "Connected MCP Tools:",
          JSON.stringify(activeMcpTools.slice(0, 30), null, 2),
          'You may include mcpCalls: [{ "serverId": "...", "toolName": "...", "args": {} }]',
        ].join("\n")
      );
    }

    if (interConnected && skillDetails.length > 0) {
      baseSections.push(
        [
          `Synapse Inter PC client IS CONNECTED (${interDb.device?.deviceName}).`,
          `Enabled Computer Use Skills:\n${JSON.stringify(skillDetails, null, 2)}`,
          'You may include skillCalls: [{ "skill": "...", "args": {} }]',
        ].join("\n")
      );
    }

    baseSections.push(
      'You can iterate step-by-step: if you need to run skills/tools first and inspect their output before answering, set "done": false and include skillCalls/mcpCalls/calendarCalls. When finished, set "done": true with your final "reply".\nReturn strict JSON: { "done": true | false, "reply": "concise message", "skillCalls": [], "mcpCalls": [], "calendarCalls": [] }'
    );

    const MAX_ITERATIONS = 4;
    const observations: {
      iteration: number;
      skills: { skill: string; status: string; output?: string; error?: string }[];
      calendar: CalendarActionTrace[];
      mcp: McpToolTrace[];
    }[] = [];
    let anyLlmSuccess = false;

    for (let iter = 1; iter <= MAX_ITERATIONS; iter++) {
      const iterPrompt =
        observations.length > 0
          ? `${userPrompt}\n\nPrevious iteration tool/skill observations:\n${JSON.stringify(
              observations,
              null,
              2
            )}\nDecide the next skillCalls/mcpCalls/calendarCalls or set "done": true and write the final reply.`
          : userPrompt;

      const llmJson = await callLLMJson<{
        done?: boolean;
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
      }>(baseSections.join("\n\n"), iterPrompt);

      if (!llmJson) {
        break;
      }

      anyLlmSuccess = true;
      providerUsed = llmJson.providerUsed;
      if (llmJson.data.reply?.trim()) {
        replyText = llmJson.data.reply.trim();
      }

      const stepSkills: {
        skill: string;
        status: string;
        output?: string;
        error?: string;
      }[] = [];
      const stepCalendar: CalendarActionTrace[] = [];
      const stepMcp: McpToolTrace[] = [];

      for (const call of (llmJson.data.skillCalls ?? []).slice(0, 3)) {
        try {
          const cmd = await enqueueInterCommand(
            call.skill,
            call.args ?? {},
            "agent"
          );
          const settled = await waitForInterCommandResult(cmd.id);
          const finalCmd = settled ?? cmd;
          dispatchedCommands.push(finalCmd);
          stepSkills.push({
            skill: finalCmd.skill,
            status: finalCmd.status,
            output: finalCmd.output,
            error: finalCmd.error,
          });
        } catch (err) {
          stepSkills.push({
            skill: call.skill,
            status: "failed",
            error: err instanceof Error ? err.message : "Skill disallowed",
          });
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
            const traceItem: CalendarActionTrace = {
              action: "create",
              summary: ev.summary,
              start: ev.start,
              status: "created",
            };
            calendarActions.push(traceItem);
            stepCalendar.push(traceItem);
          } else if (calCall.action === "list") {
            const events = await fetchUpcomingCalendarEvents(14, 10);
            const traceItem: CalendarActionTrace = {
              action: "list",
              summary: `Fetched ${events.length} upcoming event(s)`,
              status: "ok",
            };
            calendarActions.push(traceItem);
            stepCalendar.push(traceItem);
          }
        } catch (err) {
          const traceItem: CalendarActionTrace = {
            action: calCall.action,
            summary: calCall.summary ?? "Calendar action",
            status: err instanceof Error ? err.message : "failed",
          };
          calendarActions.push(traceItem);
          stepCalendar.push(traceItem);
        }
      }

      for (const mc of (llmJson.data.mcpCalls ?? []).slice(0, 3)) {
        try {
          const res = await executeMcpTool({
            serverId: mc.serverId,
            toolName: mc.toolName,
            args: mc.args ?? {},
          });
          const traceItem: McpToolTrace = {
            serverId: mc.serverId,
            serverName: res.serverName,
            toolName: res.toolName,
            args: mc.args ?? {},
            output: res.output.slice(0, 2000),
            ok: res.ok,
          };
          mcpCalls.push(traceItem);
          stepMcp.push(traceItem);
        } catch (err) {
          const traceItem: McpToolTrace = {
            serverId: mc.serverId,
            serverName: mc.serverId,
            toolName: mc.toolName,
            args: mc.args ?? {},
            output: err instanceof Error ? err.message : "MCP call failed",
            ok: false,
          };
          mcpCalls.push(traceItem);
          stepMcp.push(traceItem);
        }
      }

      const madeToolCalls =
        stepSkills.length > 0 || stepCalendar.length > 0 || stepMcp.length > 0;

      if (madeToolCalls) {
        observations.push({
          iteration: iter,
          skills: stepSkills,
          calendar: stepCalendar,
          mcp: stepMcp,
        });
      }

      if (llmJson.data.done === true || !madeToolCalls) {
        break;
      }
    }

    if (anyLlmSuccess && !replyText && observations.length > 0) {
      const followup = await callLLMText(
        "You are Synapse. Summarize the executed skill and tool results concisely for the user.",
        `User asked: ${prompt}\n\nObservations: ${JSON.stringify(observations)}`
      );
      if (followup) {
        replyText = followup.text;
      }
    } else if (!anyLlmSuccess) {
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
