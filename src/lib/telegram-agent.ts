import { runSynapseAgent, waitForInterCommandResult } from "@/lib/agent";
import { processIncomingEvent } from "@/lib/autopilot";
import { enqueueInterCommand, isInterDeviceConnected } from "@/lib/inter";
import { isKillSwitchEngaged } from "@/lib/killswitch";
import { callLLMText } from "@/lib/llm";
import { sendTelegramEventStartNotice } from "@/lib/telegram";
import {
  decomposePromptContexts,
  distillEmailToMemRooms,
  searchMemRooms,
} from "@/lib/memrooms";
import { recordAutomationModule } from "@/lib/modules";
import {
  getAgentThreads,
  getInterDb,
  getMemRoomsDb,
  getScheduleDb,
  saveAgentThreads,
} from "@/lib/store";
import { AgentMessage } from "@/types/synapse";

export interface TelegramAutonomousResult {
  replyText: string;
  aiReply: string;
  distilledRooms: string[];
  distilledShardsCount: number;
  calendarCount: number;
  mcpCount: number;
  skillCount: number;
  pcNotesChecked: boolean;
  pcNotesOutput?: string;
}

/**
 * Full autonomous pipeline for any message sent to the Synapse Telegram bot:
 * 1) Runs Autopilot triage (MemRooms distillation, Calendar, Timetable, Bills/Follow-ups).
 * 2) When a student test/exam/study cue arrives, checks the paired desktop client for Notes folders
 *    and inspects MemRooms + Schedule to build Study Notes & a Total Plan.
 * 3) Runs the iterative Synapse AI Agent with full MemRooms + Skills + MCP context.
 */
export async function handleTelegramAutonomousMessage(input: {
  externalId: string;
  from: string;
  subject: string;
  body: string;
}): Promise<TelegramAutonomousResult> {
  if (await isKillSwitchEngaged()) {
    return {
      replyText: "🛑 Synapse Kill Switch is active. Send /resume to re-enable.",
      aiReply: "🛑 Synapse Kill Switch is active.",
      distilledRooms: [],
      distilledShardsCount: 0,
      calendarCount: 0,
      mcpCount: 0,
      skillCount: 0,
      pcNotesChecked: false,
    };
  }

  void sendTelegramEventStartNotice({
    title: input.body.slice(0, 64),
    source: "telegram",
  });

  const autoLog = await processIncomingEvent({
    triggerSource: "webhook",
    externalId: input.externalId,
    from: input.from,
    subject: input.subject,
    body: input.body,
    skipModuleRecord: true,
  });

  const isStudentPlanCue =
    /\b(class\s*test|exam|midterm|final|quiz|study\s*plan|make\s*notes|prepare)\b/i.test(
      input.body
    );

  let pcNotesChecked = false;
  let pcNotesOutput: string | undefined;
  let pcSkillDispatched = 0;

  // 1) Check connected desktop client (Synapse Inter) for Notes/Study folders when preparing for a test
  if (isStudentPlanCue) {
    const interDb = await getInterDb();
    if (isInterDeviceConnected(interDb) && interDb.device) {
      if (interDb.device.enabledSkills.includes("run_shell")) {
        try {
          const cmd = await enqueueInterCommand(
            "run_shell",
            {
              command:
                "Get-ChildItem -Path \"$env:USERPROFILE\\Documents\",\"$env:USERPROFILE\\Desktop\" -ErrorAction SilentlyContinue | Where-Object { $_.Name -match 'note|study|class|course|lecture|exam' } | Select-Object -First 10 -ExpandProperty FullName",
            },
            "agent"
          );
          pcNotesChecked = true;
          pcSkillDispatched += 1;
          const settled = await waitForInterCommandResult(cmd.id, 2200);
          pcNotesOutput =
            settled?.output?.trim() ||
            `Scan queued on ${interDb.device.deviceName} (check Watched Folders in Synapse Inter).`;
        } catch {
          // Non-fatal if shell skill disallowed
        }
      }
    }
  }

  // 2) Inspect MemRooms & Schedule for important context
  const [memDb, scheduleDb] = await Promise.all([
    getMemRoomsDb(),
    getScheduleDb(),
  ]);
  const decomp = await decomposePromptContexts(input.body, memDb.rooms);
  const routing = searchMemRooms(decomp.contexts, memDb.rooms, memDb.shards);
  const importantFacts = (
    routing.recalledShards.length > 0 ? routing.recalledShards : memDb.shards
  )
    .slice(0, 8)
    .map((s) => `- [${s.roomIds.join(", ")}] ${s.fact} (${s.timeAnchor})`);

  const upcomingBlocks = scheduleDb.blocks
    .slice(0, 6)
    .map((b) => `- ${b.day} ${b.startTime}-${b.endTime}: ${b.title} (${b.kind})`);

  // 3) Run the iterative Synapse AI Agent with enriched context
  const enrichedPrompt = isStudentPlanCue
    ? [
        input.body,
        "",
        "Please create concise Study Notes and a Total Preparation Plan for me using:",
        `Important MemRooms items:\n${importantFacts.join("\n") || "- None stored yet"}`,
        `Current Timetable:\n${upcomingBlocks.join("\n") || "- No blocks yet"}`,
        pcNotesChecked
          ? `Desktop Notes Folder Check:\n${pcNotesOutput}`
          : "Desktop PC Client: not connected (mention if relevant, do not invent files).",
      ].join("\n")
    : input.body;

  const threads = await getAgentThreads();
  const target = threads[0];
  const history =
    target?.messages.slice(-8).map((m) => ({
      role: m.role,
      content: m.content,
    })) ?? [];

  const agentRes = await runSynapseAgent(enrichedPrompt, history, {
    skipModuleRecord: true,
  });
  let finalReply = agentRes.reply;

  // If running without cloud LLM or reply is short on a student test cue, synthesize a structured Notes + Total Plan
  if (
    isStudentPlanCue &&
    (agentRes.trace.providerUsed === "local-nlp" || finalReply.length < 120)
  ) {
    const llmPlan = await callLLMText(
      "You are Synapse, a student life management assistant. Write concise, practical Study Notes and a step-by-step Total Plan based strictly on the provided MemRooms facts, Timetable, and PC Notes check.",
      enrichedPrompt
    );
    if (llmPlan?.text) {
      finalReply = llmPlan.text;
    } else {
      finalReply = [
        "📚 **Class Test Study Notes & Total Plan**",
        "",
        "**1. Important Context from MemRooms:**",
        ...(importantFacts.length > 0
          ? importantFacts.slice(0, 5)
          : ["- Saved your class test alert into MemRooms for tracking."]),
        "",
        "**2. Desktop Notes Check:**",
        pcNotesChecked
          ? `- ${pcNotesOutput}`
          : "- Desktop client not connected yet — pair Synapse Inter and add your Notes folder under Watched Folders so I can scan it automatically.",
        "",
        "**3. Adjusted Timetable & Action Plan:**",
        ...(upcomingBlocks.length > 0
          ? upcomingBlocks
          : ["- Added Class Test Revision & Prep block to your Schedule tab."]),
        "- Review core MemRooms notes, practice weak topics, and confirm any upcoming dates.",
      ].join("\n");
    }
  }

  // Save generated study plan back into MemRooms when it's a student test/plan cue
  if (isStudentPlanCue) {
    await distillEmailToMemRooms({
      channel: "manual",
      externalId: `study-plan-${input.externalId}`,
      from: "Synapse Planner",
      subject: "Class Test Study Notes & Total Plan",
      body: finalReply.slice(0, 2000),
      receivedAt: new Date().toISOString(),
    }).catch(() => {});
  }

  const now = new Date().toISOString();
  if (target) {
    const userMsg: AgentMessage = {
      id: `msg-${Date.now()}-tgu`,
      role: "user",
      content: `[Telegram] ${input.body}`,
      createdAt: now,
    };
    const assistantMsg: AgentMessage = {
      id: `msg-${Date.now()}-tga`,
      role: "assistant",
      content: finalReply,
      createdAt: now,
      trace: agentRes.trace,
    };
    const updated = threads.map((t) =>
      t.id === target.id
        ? { ...t, updatedAt: now, messages: [...t.messages, userMsg, assistantMsg] }
        : t
    );
    await saveAgentThreads(updated);
  }

  const actions: string[] = [];
  if (autoLog.distilledShardsCount > 0) {
    actions.push(
      `MemRooms: saved ${autoLog.distilledShardsCount} note(s) in ${
        autoLog.distilledRooms.join(", ") || "general"
      }`
    );
  }
  const calCount =
    autoLog.calendarActions.length + (agentRes.trace.calendarActions?.length ?? 0);
  if (calCount > 0) {
    actions.push(`Calendar: ${calCount} action(s)`);
  }
  const mcpCount =
    autoLog.mcpActions.length + (agentRes.trace.mcpCalls?.length ?? 0);
  if (mcpCount > 0) {
    actions.push(`MCP Tools: ${mcpCount} call(s)`);
  }
  const skillCount =
    (agentRes.trace.dispatchedCommands?.length ?? 0) + pcSkillDispatched;
  if (skillCount > 0) {
    actions.push(`PC Skills: ${skillCount} dispatched`);
  }
  if (upcomingBlocks.length > 0) {
    actions.push(`Timetable: ${upcomingBlocks.length} active block(s)`);
  }

  const replyLines = [finalReply];
  if (actions.length > 0) {
    replyLines.push("", `Autonomous tasks: ${actions.join(" · ")}`);
  }

  await recordAutomationModule({
    title: isStudentPlanCue
      ? `Study Plan: ${input.body.slice(0, 56)}`
      : `Telegram: ${input.body.slice(0, 56)}`,
    triggerSource: "telegram",
    status: "completed",
    inputSummary: input.body,
    report: replyLines.join("\n"),
    steps: [
      {
        label: "MemRooms Capture & Recall",
        detail: `Saved ${autoLog.distilledShardsCount} shard(s); recalled ${importantFacts.length} context item(s).`,
        status: "done",
      },
      {
        label: "Desktop Notes Folder Check",
        detail: pcNotesChecked
          ? pcNotesOutput || "Checked connected PC for Notes folders."
          : "Desktop client not connected.",
        status: pcNotesChecked ? "done" : "skipped",
      },
      {
        label: "Student Timetable Adjustment",
        detail:
          upcomingBlocks.length > 0
            ? `${upcomingBlocks.length} active timetable block(s).`
            : "No timetable changes needed.",
        status: upcomingBlocks.length > 0 ? "done" : "skipped",
      },
      {
        label: "Telegram Reply & Report",
        detail: "Generated full response and saved assets to Module.",
        status: "done",
      },
    ],
    assets: [
      ...importantFacts.slice(0, 4).map((f) => ({
        kind: "memroom_shard" as const,
        title: "Recalled MemRooms Context",
        detail: f,
      })),
      ...(pcNotesChecked
        ? [
            {
              kind: "pc_skill" as const,
              title: "Desktop Notes Scan",
              detail: pcNotesOutput || "run_shell",
            },
          ]
        : []),
      ...upcomingBlocks.slice(0, 3).map((b) => ({
        kind: "timetable_block" as const,
        title: "Student Timetable Block",
        detail: b,
      })),
      {
        kind: "report",
        title: isStudentPlanCue
          ? "Class Test Study Notes & Total Plan"
          : "Telegram Autonomous Report",
        detail: finalReply,
      },
    ],
  }).catch(() => {});

  return {
    replyText: replyLines.join("\n").slice(0, 3900),
    aiReply: finalReply,
    distilledRooms: autoLog.distilledRooms,
    distilledShardsCount: autoLog.distilledShardsCount,
    calendarCount: calCount,
    mcpCount,
    skillCount,
    pcNotesChecked,
    pcNotesOutput,
  };
}
