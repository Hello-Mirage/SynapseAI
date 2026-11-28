import { NextResponse } from "next/server";
import { transcribeAudioChunk } from "@/lib/inter";
import { runSynapseAgent } from "@/lib/agent";
import { decomposePromptContexts, searchMemRooms } from "@/lib/memrooms";
import {
  getAgentThreads,
  getInterDb,
  getMemRoomsDb,
  saveAgentThreads,
  saveInterDb,
} from "@/lib/store";
import { AgentMessage } from "@/types/synapse";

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
        const threads = await getAgentThreads();
        const target = threads[0];
        const history =
          target?.messages.map((m) => ({
            role: m.role,
            content: m.content,
          })) ?? [];

        const agentRes = await runSynapseAgent(finalText, history);
        agentReply = agentRes.reply;
        matchedRooms = agentRes.trace.matchedRooms.map((r) => r.id);
        session.agentReply = agentReply;

        if (target) {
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
          const updatedThreads = threads.map((t) =>
            t.id === target.id
              ? {
                  ...t,
                  updatedAt: now,
                  messages: [...t.messages, userMsg, assistantMsg],
                }
              : t
          );
          await saveAgentThreads(updatedThreads);
        }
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
      agentReply,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Voice transcription failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
