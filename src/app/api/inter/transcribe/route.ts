import { NextResponse } from "next/server";
import { transcribeAudioChunk } from "@/lib/inter";
import { runSynapseAgent } from "@/lib/agent";
import { decomposePromptContexts, searchMemRooms } from "@/lib/memrooms";
import { recordAutomationModule } from "@/lib/modules";
import {
  getAgentThreads,
  getInterDb,
  getMemRoomsDb,
  saveAgentThreads,
  saveInterDb,
} from "@/lib/store";
import { AgentMessage, AgentThread, ModuleAsset, ModuleStep } from "@/types/synapse";

export async function POST(req: Request) {
  try {
    const auth = req.headers.get("authorization") ?? "";
    const token = auth.replace(/^Bearer\s+/i, "").trim();

    const db = await getInterDb();
    if (!token || !db.device || db.device.deviceToken !== token) {
      return NextResponse.json(
        { error: "Synapse Inter must be connected to transcribe and execute voice commands." },
        { status: 401 }
      );
    }

    const body = (await req.json()) as {
      sessionId?: string;
      chunkIndex?: number;
      audioBase64?: string;
      mimeType?: string;
      durationMs?: number;
      isFinal?: boolean;
      clientTranscript?: string;
    };

    const sessionId = body.sessionId?.trim() || `voice-${Date.now()}`;
    const now = new Date().toISOString();
    db.device.lastHeartbeatAt = now;

    let session = db.voiceSessions.find((s) => s.id === sessionId);
    if (!session) {
      session = {
        id: sessionId,
        status: "listening",
        chunks: [],
        fullTranscript: "",
        startedAt: now,
      };
      db.voiceSessions = [session, ...db.voiceSessions].slice(0, 15);
    }

    let chunkTranscript = "";
    let providerUsed = "none";

    if (body.audioBase64 || body.clientTranscript?.trim()) {
      const res = await transcribeAudioChunk({
        audioBase64: body.audioBase64 ?? "",
        mimeType: body.mimeType ?? "audio/wav",
        clientTranscript: body.clientTranscript,
      });
      chunkTranscript = res.transcript;
      providerUsed = res.providerUsed;

      if (chunkTranscript) {
        session.chunks.push({
          index: body.chunkIndex ?? session.chunks.length + 1,
          transcript: chunkTranscript,
          durationMs: body.durationMs ?? 0,
          providerUsed,
          createdAt: now,
        });
        session.fullTranscript = session.chunks
          .map((c) => c.transcript)
          .join(" ")
          .trim();
      }
    }

    let agentReply: string | undefined;
    let matchedRooms: string[] = [];
    let createdThreadId: string | undefined;
    let createdModuleId: string | undefined;

    if (!body.isFinal && session.fullTranscript.trim()) {
      // Pre-warm MemRooms context as soon as a voice chunk is transcribed
      const memDb = await getMemRoomsDb();
      const decomp = await decomposePromptContexts(
        session.fullTranscript.trim(),
        memDb.rooms
      );
      const routing = searchMemRooms(decomp.contexts, memDb.rooms, memDb.shards);
      matchedRooms = routing.matchedRooms.map((r) => r.id);
    }

    if (body.isFinal) {
      session.status = "completed";
      session.completedAt = now;

      const finalText = session.fullTranscript.trim();
      if (finalText) {
        const steps: ModuleStep[] = [
          {
            label: "Voice Transcription",
            detail: `Captured ${session.chunks.length} chunk(s) from Synapse Inter desktop client.`,
            status: "done",
          },
        ];
        const assets: ModuleAsset[] = [
          {
            kind: "note",
            title: "Transcribed Voice Input",
            detail: finalText,
          },
        ];
        let moduleStatus: "completed" | "partial" = "completed";

        try {
          const threads = await getAgentThreads();
          const agentRes = await runSynapseAgent(finalText, [], {
            skipModuleRecord: true,
          });
          agentReply = agentRes.reply;
          matchedRooms = agentRes.trace.matchedRooms.map((r) => r.id);
          session.agentReply = agentReply;

          const userMsg: AgentMessage = {
            id: `msg-${Date.now()}-vu`,
            role: "user",
            content: `[Voice · Synapse Inter] ${finalText}`,
            createdAt: now,
          };
          const assistantMsg: AgentMessage = {
            id: `msg-${Date.now()}-va`,
            role: "assistant",
            content: agentRes.reply,
            createdAt: now,
            trace: agentRes.trace,
          };

          const titleSnippet = finalText.slice(0, 42);
          const newThread: AgentThread = {
            id: `thread-voice-${Date.now()}`,
            title: `Voice: ${titleSnippet}${finalText.length > 42 ? "…" : ""}`,
            updatedAt: now,
            messages: [userMsg, assistantMsg],
          };
          createdThreadId = newThread.id;
          await saveAgentThreads([newThread, ...threads]);

          steps.push({
            label: "MemRooms Recall",
            detail: `Matched ${agentRes.trace.matchedRooms.length} room(s), recalled ${agentRes.trace.recalledShards.length} shard(s).`,
            status: "done",
          });
          if (agentRes.trace.dispatchedCommands?.length) {
            steps.push({
              label: "PC Skills",
              detail: agentRes.trace.dispatchedCommands
                .map((c) => `${c.skill} (${c.status})`)
                .join(", "),
              status: "done",
            });
          }
          if (agentRes.trace.calendarActions?.length) {
            steps.push({
              label: "Google Calendar",
              detail: agentRes.trace.calendarActions
                .map((c) => `${c.summary} (${c.status})`)
                .join(", "),
              status: "done",
            });
          }
          if (agentRes.trace.mcpCalls?.length) {
            steps.push({
              label: "MCP Tools",
              detail: agentRes.trace.mcpCalls
                .map((m) => `${m.serverName}:${m.toolName}`)
                .join(", "),
              status: "done",
            });
          }

          for (const s of agentRes.trace.recalledShards.slice(0, 5)) {
            assets.push({
              kind: "memroom_shard",
              title: s.tie || s.roomIds.join(", "),
              detail: s.fact,
            });
          }
          for (const c of agentRes.trace.dispatchedCommands ?? []) {
            assets.push({
              kind: "pc_skill",
              title: c.skill,
              detail: c.output || c.status,
            });
          }
          for (const c of agentRes.trace.calendarActions ?? []) {
            assets.push({
              kind: "calendar_event",
              title: c.summary,
              detail: c.status,
            });
          }
          for (const m of agentRes.trace.mcpCalls ?? []) {
            assets.push({
              kind: "mcp_call",
              title: `${m.serverName} · ${m.toolName}`,
              detail: m.output.slice(0, 200),
            });
          }
          assets.push({
            kind: "report",
            title: "Agent Synthesis Report",
            detail: agentReply.slice(0, 400),
          });
        } catch (agentErr) {
          moduleStatus = "partial";
          const errMsg =
            agentErr instanceof Error ? agentErr.message : "Agent execution failed.";
          agentReply = `Transcribed voice saved, but agent run failed: ${errMsg}`;
          steps.push({
            label: "Agent Execution",
            detail: errMsg,
            status: "blocked",
          });
        }

        const mod = await recordAutomationModule({
          title: `Voice: ${finalText.slice(0, 64)}`,
          triggerSource: "voice",
          status: moduleStatus,
          inputSummary: finalText,
          report: agentReply ?? finalText,
          steps,
          assets,
        });
        createdModuleId = mod.id;
      }
    }

    await saveInterDb(db);

    return NextResponse.json({
      sessionId: session.id,
      chunkTranscript,
      providerUsed,
      fullTranscript: session.fullTranscript,
      status: session.status,
      matchedRooms,
      threadId: createdThreadId,
      moduleId: createdModuleId,
      agentReply,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Voice transcription failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
