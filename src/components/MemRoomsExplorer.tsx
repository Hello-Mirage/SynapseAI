"use client";

import { useMemo, useState } from "react";
import {
  Boxes,
  Clock,
  Link2,
  MailPlus,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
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
    <div className="flex h-full flex-col overflow-y-auto px-6 py-6">
      <div className="mx-auto w-full max-w-5xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-white">
              MemRooms Explorer
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              Emails are never stored as raw blobs—Synapse dissects them into
              short nouns, subjects, objects, time anchors, and ties inside
              linked rooms.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowIngest((v) => !v)}
              className="flex items-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-indigo-500"
            >
              <MailPlus className="h-4 w-4" />
              Distill Test Email
            </button>
            <button
              type="button"
              disabled={isMutating}
              onClick={() => void onResetDb(true)}
              className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-300 hover:bg-white/5 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Samples
            </button>
            <button
              type="button"
              disabled={isMutating}
              onClick={() => void onResetDb(false)}
              className="rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-400 hover:bg-white/5 hover:text-rose-300 disabled:opacity-50"
            >
              Clear All
            </button>
          </div>
        </div>

        {showIngest && (
          <form
            onSubmit={handleIngest}
            className="mt-5 space-y-3 rounded-xl border border-indigo-500/30 bg-[#111118] p-4"
          >
            <div className="text-xs font-semibold text-indigo-300">
              Test MemRooms Distiller (Email → Shards & Rooms)
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                placeholder="From (e.g. alex@acme.com)"
                className="rounded-lg border border-white/10 bg-[#09090d] px-3 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-indigo-500"
              />
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Subject (e.g. Q1 Roadmap & Contract Renewal)"
                className="rounded-lg border border-white/10 bg-[#09090d] px-3 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-indigo-500"
              />
            </div>
            <textarea
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Paste any email text here. Synapse will dissect it into nouns, subjects, objects, time, and ties—and route them into MemRooms."
              className="w-full rounded-lg border border-white/10 bg-[#09090d] px-3 py-2 text-sm text-white placeholder-zinc-500 outline-none focus:border-indigo-500"
              required
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowIngest(false)}
                className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isMutating}
                className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {isMutating ? "Distilling..." : "Distill into MemRooms"}
              </button>
            </div>
          </form>
        )}

        <div className="mt-6">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Rooms Directory ({db.rooms.length})
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <button
              type="button"
              onClick={() => setSelectedRoomId("all")}
              className={`rounded-xl border p-3.5 text-left transition ${
                selectedRoomId === "all"
                  ? "border-indigo-500/50 bg-indigo-500/10"
                  : "border-white/10 bg-[#111117] hover:border-white/20"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-white">
                  All MemRooms
                </span>
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-zinc-300">
                  {db.shards.length} shards
                </span>
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                Inspect distilled memories across every room
              </p>
            </button>

            {db.rooms.map((room) => (
              <button
                key={room.id}
                type="button"
                onClick={() => setSelectedRoomId(room.id)}
                className={`rounded-xl border p-3.5 text-left transition ${
                  selectedRoomId === room.id
                    ? "border-indigo-500/50 bg-indigo-500/10"
                    : "border-white/10 bg-[#111117] hover:border-white/20"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-white">
                    <Boxes className="h-3.5 w-3.5 text-indigo-400" />
                    {room.name}
                  </span>
                  <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 text-[11px] text-indigo-300">
                    {room.shardIds.length}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {room.keywords.slice(0, 6).map((kw) => (
                    <span
                      key={kw}
                      className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-zinc-400"
                    >
                      {kw}
                    </span>
                  ))}
                </div>
                {room.linkedRoomIds.length > 0 && (
                  <div className="mt-2 flex items-center gap-1 text-[10px] text-zinc-500">
                    <Link2 className="h-3 w-3" />
                    Linked: {room.linkedRoomIds.join(", ")}
                  </div>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="relative mt-6">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter shards by subject, object, noun, time, or tie..."
            className="w-full rounded-xl border border-white/10 bg-[#111117] py-2.5 pl-9 pr-4 text-sm text-white placeholder-zinc-500 outline-none focus:border-indigo-500"
          />
        </div>

        <div className="mt-5 space-y-3">
          {visibleShards.map((shard) => (
            <div
              key={shard.id}
              className="rounded-xl border border-white/10 bg-[#111117] p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {shard.roomIds.map((rid) => (
                    <span
                      key={rid}
                      className="rounded-md bg-indigo-500/20 px-2 py-0.5 font-mono text-[11px] text-indigo-300"
                    >
                      room:{rid}
                    </span>
                  ))}
                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-300">
                    <Clock className="h-3 w-3" />
                    {shard.timeAnchor}
                  </span>
                  <span className="rounded-md bg-white/5 px-2 py-0.5 text-[10px] uppercase text-zinc-400">
                    {shard.source.channel}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => void onDeleteShard(shard.id)}
                  className="rounded p-1 text-zinc-500 hover:bg-white/10 hover:text-rose-400"
                  aria-label="Delete memory shard"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="mt-2.5 text-sm font-medium text-emerald-300">
                Tie: {shard.tie}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-zinc-300">
                {shard.fact}
              </p>

              <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                {shard.subjects.map((s) => (
                  <span
                    key={`s-${s}`}
                    className="rounded bg-cyan-500/15 px-2 py-0.5 text-cyan-300"
                  >
                    subject: {s}
                  </span>
                ))}
                {shard.objects.map((o) => (
                  <span
                    key={`o-${o}`}
                    className="rounded bg-violet-500/15 px-2 py-0.5 text-violet-300"
                  >
                    object: {o}
                  </span>
                ))}
                {shard.nouns.map((n) => (
                  <span
                    key={`n-${n}`}
                    className="rounded bg-white/5 px-2 py-0.5 text-zinc-400"
                  >
                    #{n}
                  </span>
                ))}
              </div>

              {(shard.source.from || shard.source.subject) && (
                <div className="mt-3 border-t border-white/5 pt-2 text-[11px] text-zinc-500">
                  Source pointer: {shard.source.from} — {shard.source.subject}
                </div>
              )}
            </div>
          ))}

          {visibleShards.length === 0 && (
            <div className="rounded-xl border border-dashed border-white/10 p-8 text-center text-sm text-zinc-500">
              No MemRooms shards match this view.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
