"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  Boxes,
  ChevronDown,
  ChevronRight,
  GitBranch,
  Loader2,
  Search,
  Sparkles,
} from "lucide-react";
import { AgentMessage, AgentThread, MemRoomTrace } from "@/types/synapse";

interface AgentWorkspaceProps {
  thread: AgentThread;
  roomCount: number;
  shardCount: number;
  onSendMessage: (message: string) => Promise<void>;
  isSending: boolean;
  onOpenMemRooms: () => void;
}

const STARTER_QUERIES = [
  "What did Sarah email about the Q4 budget and when is my Berlin flight?",
  "What invoices or deadlines do I have in December?",
  "Summarize everything in my travel and finance rooms.",
];

function TraceInspector({ trace }: { trace: MemRoomTrace }) {
  const [open, setOpen] = useState(true);

  return (
    <div className="mt-3 rounded-xl border border-indigo-500/25 bg-[#0a0a10]">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between px-3 py-2 text-left text-[11px] font-medium text-indigo-300"
      >
        <span className="flex items-center gap-2">
          <GitBranch className="h-3.5 w-3.5" />
          MemRooms Recall Trace · {trace.matchedRooms.length} room(s) ·{" "}
          {trace.recalledShards.length} shard(s) · {trace.providerUsed}
        </span>
        {open ? (
          <ChevronDown className="h-3.5 w-3.5" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5" />
        )}
      </button>

      {open && (
        <div className="space-y-3 border-t border-white/10 p-3 text-xs">
          <div>
            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              <Search className="h-3 w-3" />
              1. Prompt Contexts & Searchable Tokens
            </div>
            <div className="space-y-1.5">
              {trace.decomposedContexts.map((ctx, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-white/5 bg-white/[0.02] px-2.5 py-2"
                >
                  <div className="font-medium text-zinc-200">{ctx.label}</div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {ctx.subjects.map((s) => (
                      <span
                        key={`sub-${s}`}
                        className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] text-cyan-300"
                      >
                        subj:{s}
                      </span>
                    ))}
                    {ctx.objects.map((o) => (
                      <span
                        key={`obj-${o}`}
                        className="rounded bg-violet-500/15 px-1.5 py-0.5 text-[10px] text-violet-300"
                      >
                        obj:{o}
                      </span>
                    ))}
                    {ctx.nouns.map((n) => (
                      <span
                        key={`noun-${n}`}
                        className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-zinc-300"
                      >
                        {n}
                      </span>
                    ))}
                    {ctx.timeHints.map((t) => (
                      <span
                        key={`time-${t}`}
                        className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300"
                      >
                        time:{t}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              <Boxes className="h-3 w-3" />
              2. Matched MemRooms (Multi-Room Lookup)
            </div>
            {trace.matchedRooms.length === 0 ? (
              <div className="text-[11px] text-zinc-500">
                No matching rooms indexed yet.
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {trace.matchedRooms.map((room) => (
                  <span
                    key={room.id}
                    className="rounded-md border border-indigo-500/30 bg-indigo-500/15 px-2 py-1 text-[11px] text-indigo-200"
                  >
                    {room.name}{" "}
                    <span className="text-indigo-400">
                      (score {room.score}: {room.matchedTokens.join(", ")})
                    </span>
                  </span>
                ))}
              </div>
            )}
          </div>

          {trace.recalledShards.length > 0 && (
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                3. Recalled Shards
              </div>
              <div className="space-y-1.5">
                  {trace.recalledShards.map((shard) => (
                  <div
                    key={shard.id}
                    className="rounded-lg border border-white/10 bg-[#12121a] p-2 text-[11px]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-emerald-300">
                        {shard.tie}
                      </span>
                      <span className="font-mono text-[10px] text-zinc-400">
                        {shard.timeAnchor} · [{shard.roomIds.join(", ")}]
                      </span>
                    </div>
                    <p className="mt-1 text-zinc-300">{shard.fact}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {trace.dispatchedCommands && trace.dispatchedCommands.length > 0 && (
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                4. Dispatched PC Skills (Synapse Inter)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {trace.dispatchedCommands.map((cmd) => (
                  <span
                    key={cmd.id}
                    className="rounded-md border border-emerald-500/30 bg-emerald-500/15 px-2 py-1 font-mono text-[11px] text-emerald-200"
                  >
                    {cmd.skill} ({cmd.status})
                  </span>
                ))}
              </div>
            </div>
          )}

          {trace.calendarActions && trace.calendarActions.length > 0 && (
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Google Calendar Actions
              </div>
              <div className="flex flex-wrap gap-1.5">
                {trace.calendarActions.map((ca, idx) => (
                  <span
                    key={idx}
                    className="rounded-md border border-sky-500/30 bg-sky-500/15 px-2 py-1 text-[11px] text-sky-200"
                  >
                    {ca.action}: {ca.summary} ({ca.status})
                  </span>
                ))}
              </div>
            </div>
          )}

          {trace.mcpCalls && trace.mcpCalls.length > 0 && (
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                MCP Tool Calls
              </div>
              <div className="space-y-1.5">
                {trace.mcpCalls.map((mc, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-violet-500/30 bg-violet-500/10 p-2 text-[11px]"
                  >
                    <div className="font-mono text-violet-200">
                      {mc.serverName} :: {mc.toolName} ({mc.ok ? "ok" : "error"})
                    </div>
                    <div className="mt-1 line-clamp-3 text-zinc-300">
                      {mc.output}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function AgentWorkspace({
  thread,
  roomCount,
  shardCount,
  onSendMessage,
  isSending,
  onOpenMemRooms,
}: AgentWorkspaceProps) {
  const [input, setInput] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [thread.messages.length, isSending]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isSending) return;
    setInput("");
    await onSendMessage(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      const trimmed = input.trim();
      if (trimmed && !isSending) {
        setInput("");
        void onSendMessage(trimmed);
      }
    }
  };

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-6 py-3.5">
        <div>
          <h1 className="text-sm font-semibold text-white">{thread.title}</h1>
          <p className="text-xs text-zinc-400">
            Two-stage MemRooms Agent · Prompt Decomposition → Multi-Room Recall
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenMemRooms}
          className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-zinc-300 transition hover:border-indigo-500/40 hover:bg-indigo-500/10"
        >
          <Boxes className="h-3.5 w-3.5 text-indigo-400" />
          {roomCount} Rooms · {shardCount} Shards
        </button>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        {thread.messages.length === 0 ? (
          <div className="mx-auto flex max-w-2xl flex-col items-center pt-8 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/15 ring-1 ring-indigo-500/30">
              <Sparkles className="h-6 w-6 text-indigo-400" />
            </div>
            <h2 className="text-xl font-semibold text-white">
              Synapse MemRooms Agent
            </h2>
            <p className="mt-2 max-w-lg text-sm text-zinc-400">
              Ask a question across your synced emails and distilled rooms.
              Synapse decomposes your prompt into searchable contexts, routes to
              multiple MemRooms together, and answers with full recall traces.
            </p>

            <div className="mt-7 grid w-full gap-3 text-left sm:grid-cols-3">
              {STARTER_QUERIES.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setInput(q)}
                  className="rounded-xl border border-white/10 bg-[#111117] p-3.5 text-xs leading-relaxed text-zinc-300 transition hover:border-indigo-500/40 hover:bg-indigo-500/5"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-5">
            {thread.messages.map((msg: AgentMessage) => (
              <div
                key={msg.id}
                className={`flex ${
                  msg.role === "user" ? "justify-end" : "justify-start"
                }`}
              >
                <div
                  className={`max-w-[92%] rounded-2xl px-4 py-3 sm:max-w-[85%] ${
                    msg.role === "user"
                      ? "bg-indigo-600 text-white"
                      : "border border-white/10 bg-[#121219] text-zinc-100"
                  }`}
                >
                  <div className="whitespace-pre-wrap text-sm leading-relaxed">
                    {msg.content}
                  </div>
                  {msg.role === "assistant" && msg.trace && (
                    <TraceInspector trace={msg.trace} />
                  )}
                </div>
              </div>
            ))}

            {isSending && (
              <div className="flex justify-start">
                <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-[#121219] px-4 py-3 text-xs text-zinc-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
                  Decomposing prompt & routing across MemRooms...
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      <div className="border-t border-white/10 bg-[#0b0b10] p-4">
        <form onSubmit={handleSubmit} className="mx-auto max-w-3xl">
          <div className="flex items-end gap-2 rounded-2xl border border-white/10 bg-[#121219] p-2 focus-within:border-indigo-500/60">
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask across your MemRooms (e.g. 'What did Sarah say about the invoice and when is Berlin?')"
              className="max-h-40 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm text-white placeholder-zinc-500 outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim() || isSending}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Send prompt"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
