import { NextRequest, NextResponse } from "next/server";
import { runSynapseAgent } from "@/lib/memrooms";
import { getAgentThreads, saveAgentThreads } from "@/lib/store";
import { AgentMessage, AgentThread } from "@/types/synapse";

export async function GET() {
  const threads = await getAgentThreads();
  return NextResponse.json({ threads });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action?: "create-thread";
      threadId?: string;
      message?: string;
    };

    const threads = await getAgentThreads();

    if (body.action === "create-thread") {
      const fresh: AgentThread = {
        id: `thread-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: "New Synapse Thread",
        updatedAt: new Date().toISOString(),
        messages: [],
      };
      const updated = [fresh, ...threads];
      await saveAgentThreads(updated);
      return NextResponse.json({ thread: fresh, threads: updated });
    }

    const prompt = body.message?.trim();
    if (!prompt) {
      return NextResponse.json(
        { error: "Message is required." },
        { status: 400 }
      );
    }

    let target = threads.find((t) => t.id === body.threadId) ?? threads[0];
    if (!target) {
      target = {
        id: `thread-${Date.now()}`,
        title: "Synapse Agent",
        updatedAt: new Date().toISOString(),
        messages: [],
      };
      threads.unshift(target);
    }

    const history = target.messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const userMsg: AgentMessage = {
      id: `msg-${Date.now()}-u`,
      role: "user",
      content: prompt,
      createdAt: new Date().toISOString(),
    };

    const { reply, trace } = await runSynapseAgent(prompt, history);

    const assistantMsg: AgentMessage = {
      id: `msg-${Date.now()}-a`,
      role: "assistant",
      content: reply,
      createdAt: new Date().toISOString(),
      trace,
    };

    const now = new Date().toISOString();
    const updatedThreads = threads.map((t) =>
      t.id === target.id
        ? {
            ...t,
            title:
              t.messages.length === 0
                ? prompt.slice(0, 42) + (prompt.length > 42 ? "..." : "")
                : t.title,
            updatedAt: now,
            messages: [...t.messages, userMsg, assistantMsg],
          }
        : t
    );

    await saveAgentThreads(updatedThreads);
    const updatedThread = updatedThreads.find((t) => t.id === target.id)!;

    return NextResponse.json({
      thread: updatedThread,
      threads: updatedThreads,
      assistantMessage: assistantMsg,
      trace,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Agent request failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const threadId = req.nextUrl.searchParams.get("threadId");
  const threads = await getAgentThreads();
  const remaining = threads.filter((t) => t.id !== threadId);
  const finalThreads: AgentThread[] =
    remaining.length > 0
      ? remaining
      : [
          {
            id: `thread-${Date.now()}`,
            title: "Synapse Agent Workspace",
            updatedAt: new Date().toISOString(),
            messages: [],
          },
        ];
  await saveAgentThreads(finalThreads);
  return NextResponse.json({ threads: finalThreads });
}
