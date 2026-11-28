"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { MemRoomsDatabase } from "@/types/synapse";

interface MemRoomsExplorerProps {
  db: MemRoomsDatabase;
  onIngestEmail: (payload: {
    from: string;
    subject: string;
    body: string;
  }) => Promise<void>;
  onDeleteShard: (shardId: string) => Promise<void>;
  onResetDb: (seedSamples: boolean) => Promise<void>;
  isMutating: boolean;
}

const SERIF_FONT = {
  fontFamily: '"Fraunces", "Instrument Serif", Georgia, serif',
};

const BODY_FONT = {
  fontFamily: '"Inter", ui-sans-serif, system-ui, -apple-system, sans-serif',
};

export function MemRoomsExplorer({
  db,
  onIngestEmail,
  onDeleteShard,
  onResetDb,
  isMutating,
}: MemRoomsExplorerProps) {
  const [selectedRoomId, setSelectedRoomId] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [showIngest, setShowIngest] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"reset" | "clear" | null>(
    null
  );
  const [from, setFrom] = useState("alex@partner.io");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");

  const activeRoom = useMemo(
    () => db.rooms.find((r) => r.id === selectedRoomId) ?? null,
    [db.rooms, selectedRoomId]
  );

  const visibleShards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.shards.filter((shard) => {
      if (selectedRoomId !== "all" && !shard.roomIds.includes(selectedRoomId)) {
        return false;
      }
      if (!q) return true;
      const hay = [
        shard.tie,
        shard.fact,
        shard.timeAnchor,
        ...shard.subjects,
        ...shard.objects,
        ...shard.nouns,
        ...shard.roomIds,
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [db.shards, selectedRoomId, search]);

  const handleIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim() || isMutating) return;
    await onIngestEmail({
      from: from.trim() || "manual@synapse.local",
      subject: subject.trim() || "Email Context",
      body: body.trim(),
    });
    setSubject("");
    setBody("");
    setShowIngest(false);
  };

  const handleConfirmedAction = async () => {
    const action = confirmAction;
    setConfirmAction(null);
    if (action === "reset") {
      await onResetDb(true);
    } else if (action === "clear") {
      await onResetDb(false);
    }
  };

  const inputClass =
    "w-full rounded-[6px] border border-[#DCD5C7] bg-[#FAF7F1] px-3 py-2 text-xs text-[#1C1A17] placeholder-[#6B655A]/70 outline-none transition-colors focus:border-[#1C1A17]";

  return (
    <div
      style={BODY_FONT}
      className="flex h-full flex-col overflow-y-auto bg-[#F2EEE6] px-6 py-10 text-[#1C1A17] sm:px-10 sm:py-12"
    >
      <div className="mx-auto w-full max-w-2xl">
        {/* Page Header */}
        <header className="border-b border-[#DCD5C7] pb-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#6B655A]">
                Memory
              </p>
              <h1
                style={SERIF_FONT}
                className="mt-1.5 text-3xl font-normal tracking-tight text-[#1C1A17]"
              >
                All your memories, sorted into quiet rooms.
              </h1>
              <p className="mt-2 text-sm text-[#6B655A]">
                Synapse pulls out the important names, dates, and facts from
                your messages and groups them by topic.
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <button
              type="button"
              onClick={() => setShowIngest((v) => !v)}
              className="font-medium text-[#1C1A17] underline decoration-[#DCD5C7] underline-offset-4 transition-colors hover:decoration-[#1C1A17]"
            >
              {showIngest ? "Close note box" : "Add a note or email"}
            </button>

            <div className="flex items-center gap-4 text-[#6B655A]">
              {confirmAction ? (
                <span className="flex items-center gap-3">
                  <span>
                    {confirmAction === "reset"
                      ? "Reset to sample notes?"
                      : "Clear all notes?"}
                  </span>
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => void handleConfirmedAction()}
                    className="font-medium text-[#1C1A17] underline decoration-[#DCD5C7] underline-offset-4 hover:decoration-[#1C1A17] disabled:opacity-50"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmAction(null)}
                    className="hover:text-[#1C1A17]"
                  >
                    Cancel
                  </button>
                </span>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => setConfirmAction("reset")}
                    className="transition-colors hover:text-[#1C1A17] disabled:opacity-50"
                  >
                    Reset samples
                  </button>
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => setConfirmAction("clear")}
                    className="transition-colors hover:text-[#1C1A17] disabled:opacity-50"
                  >
                    Clear all
                  </button>
                </>
              )}
            </div>
          </div>

          {showIngest && (
            <form
              onSubmit={handleIngest}
              className="mt-5 space-y-3 rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] p-4"
            >
              <div className="text-xs font-medium text-[#1C1A17]">
                Save a message into memory
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  placeholder="From (e.g. alex@acme.com)"
                  className={inputClass}
                />
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Subject (e.g. Friday study plan)"
                  className={inputClass}
                />
              </div>
              <textarea
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Paste a message or type a short note here..."
                className={inputClass}
                required
              />
              <div className="flex justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setShowIngest(false)}
                  className="text-xs text-[#6B655A] hover:text-[#1C1A17]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isMutating}
                  className="rounded-[7px] bg-[#1C1A17] px-4 py-1.5 text-xs font-medium text-[#FAF7F1] transition-colors hover:bg-[#33302A] disabled:opacity-50"
                >
                  {isMutating ? "Saving..." : "Save to Memory"}
                </button>
              </div>
            </form>
          )}
        </header>

        {/* Search */}
        <div className="border-b border-[#DCD5C7] py-6">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B655A]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notes, names, or dates..."
              className="w-full rounded-[6px] border border-[#DCD5C7] bg-[#FAF7F1] py-2 pl-9 pr-4 text-sm text-[#1C1A17] placeholder-[#6B655A]/70 outline-none transition-colors focus:border-[#1C1A17]"
            />
          </div>
        </div>

        {/* Rooms List */}
        <section className="border-b border-[#DCD5C7] py-6">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#6B655A]">
              Rooms ({db.rooms.length})
            </span>
            {selectedRoomId !== "all" && (
              <button
                type="button"
                onClick={() => setSelectedRoomId("all")}
                className="text-xs text-[#6B655A] underline decoration-[#DCD5C7] underline-offset-4 hover:text-[#1C1A17] hover:decoration-[#1C1A17]"
              >
                Show all rooms
              </button>
            )}
          </div>

          <div className="divide-y divide-[#DCD5C7] border-t border-[#DCD5C7]">
            <button
              type="button"
              onClick={() => setSelectedRoomId("all")}
              className={`flex w-full items-baseline justify-between gap-4 px-2 py-3.5 text-left transition-colors ${
                selectedRoomId === "all"
                  ? "bg-[#EBE5D9]/60"
                  : "hover:bg-[#FAF7F1]/70"
              }`}
            >
              <span
                style={SERIF_FONT}
                className="text-lg font-normal text-[#1C1A17]"
              >
                All rooms
              </span>
              <span className="shrink-0 text-xs text-[#6B655A]">
                {db.shards.length} {db.shards.length === 1 ? "item" : "items"}
              </span>
            </button>

            {db.rooms.map((room) => {
              const isSelected = selectedRoomId === room.id;
              return (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => setSelectedRoomId(room.id)}
                  className={`flex w-full items-baseline justify-between gap-4 px-2 py-3.5 text-left transition-colors ${
                    isSelected
                      ? "bg-[#EBE5D9]/60"
                      : "hover:bg-[#FAF7F1]/70"
                  }`}
                >
                  <div className="min-w-0">
                    <div
                      style={SERIF_FONT}
                      className="text-lg font-normal text-[#1C1A17]"
                    >
                      {room.name}
                    </div>
                    {room.keywords.length > 0 && (
                      <div className="mt-0.5 truncate text-[11px] font-normal text-[#6B655A]">
                        {room.keywords.slice(0, 6).join(" · ")}
                      </div>
                    )}
                  </div>
                  <span className="shrink-0 text-xs text-[#6B655A]">
                    {room.shardIds.length}{" "}
                    {room.shardIds.length === 1 ? "item" : "items"}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Opened Room Notes */}
        <section className="py-8">
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h2
              style={SERIF_FONT}
              className="text-xl font-normal text-[#1C1A17]"
            >
              {activeRoom ? activeRoom.name : "All notes"}
            </h2>
            <span className="text-xs text-[#6B655A]">
              {visibleShards.length}{" "}
              {visibleShards.length === 1 ? "note" : "notes"}
            </span>
          </div>

          {visibleShards.length === 0 ? (
            <div className="rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] p-6 text-sm text-[#6B655A]">
              {search.trim()
                ? "Nothing matches your search right now."
                : "This room is empty right now. Connect Gmail or add a note to fill it up."}
            </div>
          ) : (
            <div className="divide-y divide-[#DCD5C7] rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1]">
              {visibleShards.map((shard) => {
                const detailTags = [
                  ...shard.subjects.map((s) => `subject: ${s}`),
                  ...shard.objects.map((o) => `object: ${o}`),
                  ...shard.nouns.map((n) => `token: ${n}`),
                ];

                return (
                  <article key={shard.id} className="p-5">
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="text-[11px] font-normal text-[#6B655A]">
                        {shard.timeAnchor}
                        {shard.roomIds.length > 0
                          ? ` · ${shard.roomIds.join(", ")}`
                          : ""}
                      </span>

                      <button
                        type="button"
                        onClick={() => void onDeleteShard(shard.id)}
                        className="text-[11px] text-[#6B655A] transition-colors hover:text-[#1C1A17]"
                        aria-label="Remove note"
                      >
                        Remove
                      </button>
                    </div>

                    <h3
                      style={SERIF_FONT}
                      className="mt-2 text-lg font-normal text-[#1C1A17]"
                    >
                      {shard.tie}
                    </h3>

                    <p className="mt-1.5 text-sm leading-relaxed text-[#1C1A17]/90">
                      {shard.fact}
                    </p>

                    {(detailTags.length > 0 ||
                      shard.source.from ||
                      shard.source.subject) && (
                      <div className="mt-3 space-y-1 text-[11px] font-normal text-[#6B655A]">
                        {detailTags.length > 0 && (
                          <div className="leading-relaxed">
                            shard · {shard.source.channel} ·{" "}
                            {detailTags.join(" · ")}
                          </div>
                        )}
                        {(shard.source.from || shard.source.subject) && (
                          <div>
                            From {shard.source.from}
                            {shard.source.subject
                              ? ` — ${shard.source.subject}`
                              : ""}
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
