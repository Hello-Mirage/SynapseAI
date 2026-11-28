"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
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

function renderFormattedText(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={index} className="font-medium text-ink">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={index}>{part}</span>;
  });
}

function TraceInspector({ trace }: { trace: MemRoomTrace }) {
  const [open, setOpen] = useState(true);

  return (
    <div className="card mt-4">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full cursor-pointer items-center justify-between px-4 py-3 text-left text-xs text-quiet transition-colors duration-200 hover:text-ink"
      >
        <span>
          How this was found · {trace.matchedRooms.length} rooms ·{" "}
          {trace.recalledShards.length} notes · {trace.providerUsed}
        </span>
        {open ? (
          <ChevronDown className="h-3.5 w-3.5" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5" />
        )}
      </button>

      {open && (
        <div className="space-y-5 border-t border-line px-4 py-4 text-xs">
          <div>
            <div className="mb-2 text-[11px] tracking-wide text-quiet">
              01 · What you asked
            </div>
            <div className="space-y-2">
              {trace.decomposedContexts.map((ctx, idx) => {
                const terms = Array.from(
                  new Set([
                    ...ctx.subjects,
                    ...ctx.objects,
                    ...ctx.nouns,
                    ...ctx.timeHints,
                  ])
                );
                return (
                  <div key={idx} className="border-t border-line pt-2">
                    <div className="text-ink">{ctx.label}</div>
                    {terms.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {terms.map((term, termIdx) => (
                          <span
                            key={`${idx}-${termIdx}-${term}`}
                            className="rounded-[6px] border border-line bg-paper px-2 py-0.5 text-[11px] text-quiet"
                          >
                            {term}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-2 text-[11px] tracking-wide text-quiet">
              02 · Rooms used
            </div>
            {trace.matchedRooms.length === 0 ? (
              <div className="text-quiet">No rooms yet.</div>
            ) : (
              <div className="space-y-1.5">
                {trace.matchedRooms.map((room) => (
                  <div key={room.id} className="text-ink">
                    {room.name}{" "}
                    {room.matchedTokens.length > 0 && (
                      <span className="text-quiet">
                        · {room.matchedTokens.join(", ")}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {trace.recalledShards.length > 0 && (
            <div>
              <div className="mb-2 text-[11px] tracking-wide text-quiet">
                03 · Notes used
              </div>
              <div className="space-y-3">
                {trace.recalledShards.map((shard) => (
                  <div key={shard.id} className="border-t border-line pt-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-ink">{shard.tie}</span>
                      <span className="text-[11px] text-quiet">
                        {shard.timeAnchor} · {shard.roomIds.join(", ")}
                      </span>
                    </div>
                    <p className="mt-1 text-quiet">{shard.fact}</p>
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
    <div className="flex h-full flex-col bg-paper">
      <header className="border-b border-line px-6 py-5 sm:px-8">
        <div className="mx-auto flex max-w-2xl flex-wrap items-baseline justify-between gap-4">
          <h1 className="font-serif text-xl text-ink">{thread.title}</h1>

          <button type="button" onClick={onOpenMemRooms} className="btn-quiet">
            {roomCount} rooms · {shardCount} notes
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-6 py-8 sm:px-8">
        {thread.messages.length === 0 ? (
          <div className="mx-auto flex max-w-2xl flex-col pt-10 sm:pt-16">
            <h2 className="font-serif text-3xl text-ink sm:text-4xl">
              Just ask.
            </h2>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-quiet">
              Ask about your mail and the notes saved in your rooms.
            </p>

            <div className="mt-12 flex flex-col">
              {STARTER_QUERIES.map((q, index) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setInput(q)}
                  className="cursor-pointer border-t border-line py-4 text-left text-sm leading-relaxed text-ink transition-opacity duration-200 last:border-b hover:opacity-70"
                >
                  <span className="mr-3 text-quiet tabular-nums">
                    0{index + 1}
                  </span>
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-2xl space-y-8">
            {thread.messages.map((msg: AgentMessage) => (
              <div
                key={msg.id}
                className={`flex ${
                  msg.role === "user" ? "justify-end" : "justify-start"
                }`}
              >
                <div
                  className={
                    msg.role === "user"
                      ? "card max-w-[92%] px-4 py-3 text-ink sm:max-w-[85%]"
                      : "max-w-[92%] text-ink sm:max-w-[85%]"
                  }
                >
                  <div className="whitespace-pre-wrap text-sm leading-relaxed">
                    {renderFormattedText(msg.content)}
                  </div>
                  {msg.role === "assistant" && msg.trace && (
                    <TraceInspector trace={msg.trace} />
                  )}
                </div>
              </div>
            ))}

            {isSending && (
              <p className="text-sm text-quiet">Looking through your notes…</p>
            )}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      <div className="border-t border-line px-6 py-5 sm:px-8">
        <form
          onSubmit={handleSubmit}
          className="mx-auto flex max-w-2xl items-end gap-3"
        >
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Just ask."
            className="field max-h-40 resize-none"
          />
          <button
            type="submit"
            disabled={!input.trim() || isSending}
            className="btn"
            aria-label="Send prompt"
          >
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
