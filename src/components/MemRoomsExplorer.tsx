"use client";

import { useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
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
  const [from, setFrom] = useState("alex@partner.io");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");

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

  return (
    <div className="flex h-full flex-col overflow-y-auto px-8 py-10">
      <div className="mx-auto w-full max-w-xl">
        <div>
          <h1 className="font-serif text-4xl text-ink">Rooms</h1>
          <p className="mt-3 text-sm leading-relaxed text-quiet">
            Mail is turned into short notes. The full emails are not kept.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => setShowIngest((v) => !v)}
              className="btn"
            >
              Try an email
            </button>
            <button
              type="button"
              disabled={isMutating}
              onClick={() => void onResetDb(true)}
              className="btn-quiet disabled:opacity-40"
            >
              Restore samples
            </button>
            <button
              type="button"
              disabled={isMutating}
              onClick={() => void onResetDb(false)}
              className="btn-quiet disabled:opacity-40"
            >
              Clear all
            </button>
          </div>
        </div>

        {showIngest && (
          <form onSubmit={handleIngest} className="mt-10 space-y-3">
            <div className="text-sm text-ink">Paste an email. We will keep a short note.</div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                placeholder="From"
                className="field"
              />
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Subject"
                className="field"
              />
            </div>
            <textarea
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Paste the email here."
              className="field"
              required
            />
            <div className="flex items-center gap-5">
              <button
                type="submit"
                disabled={isMutating}
                className="btn"
              >
                {isMutating ? "Saving" : "Save note"}
              </button>
              <button
                type="button"
                onClick={() => setShowIngest(false)}
                className="btn-quiet"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        <div className="mt-12">
          <div className="text-[11px] tracking-wide text-quiet">
            01 · Rooms ({db.rooms.length})
          </div>
          <div className="mt-2 border-t border-line">
            <button
              type="button"
              onClick={() => setSelectedRoomId("all")}
              className={`flex w-full items-baseline justify-between border-b border-line py-4 text-left ${
                selectedRoomId === "all" ? "text-ink" : "text-quiet"
              }`}
            >
              <span>
                <span className="mr-3 text-[11px]">All</span>
                Every room
              </span>
              <span className="text-[11px]">{db.shards.length}</span>
            </button>

            {db.rooms.map((room) => (
              <button
                key={room.id}
                type="button"
                onClick={() => setSelectedRoomId(room.id)}
                className={`block w-full border-b border-line py-4 text-left ${
                  selectedRoomId === room.id ? "text-ink" : "text-quiet"
                }`}
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm">{room.name}</span>
                  <span className="text-[11px]">{room.shardIds.length}</span>
                </div>
                <div className="mt-1 text-[11px] text-quiet">
                  {room.keywords.slice(0, 6).join(" · ")}
                </div>
                {room.linkedRoomIds.length > 0 && (
                  <div className="mt-1 text-[11px] text-quiet">
                    Linked: {room.linkedRoomIds.join(", ")}
                  </div>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-10">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search notes"
            className="field"
          />
        </div>

        <div className="mt-8">
          <div className="text-[11px] tracking-wide text-quiet">02 · Notes</div>
          <div className="mt-2 border-t border-line">
            {visibleShards.map((shard) => (
              <div key={shard.id} className="border-b border-line py-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="text-[11px] text-quiet">
                    {shard.roomIds.map((rid) => `room:${rid}`).join(" · ")}
                    {" · "}
                    {shard.timeAnchor}
                    {" · "}
                    {shard.source.channel}
                  </div>
                  <button
                    type="button"
                    onClick={() => void onDeleteShard(shard.id)}
                    className="text-quiet hover:text-ink"
                    aria-label="Delete memory shard"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="mt-2 text-sm text-ink">{shard.tie}</div>
                <p className="mt-1 text-sm leading-relaxed text-quiet">
                  {shard.fact}
                </p>

                <div className="mt-3 text-[11px] leading-relaxed text-quiet">
                  {shard.subjects.map((s) => `subject: ${s}`).join(" · ")}
                  {shard.subjects.length > 0 && shard.objects.length > 0
                    ? " · "
                    : ""}
                  {shard.objects.map((o) => `object: ${o}`).join(" · ")}
                  {(shard.subjects.length > 0 || shard.objects.length > 0) &&
                  shard.nouns.length > 0
                    ? " · "
                    : ""}
                  {shard.nouns.map((n) => `#${n}`).join(" · ")}
                </div>

                {(shard.source.from || shard.source.subject) && (
                  <div className="mt-3 text-[11px] text-quiet">
                    From {shard.source.from} — {shard.source.subject}
                  </div>
                )}
              </div>
            ))}

            {visibleShards.length === 0 && (
              <div className="border-b border-line py-10 text-sm text-quiet">
                Nothing here yet.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
