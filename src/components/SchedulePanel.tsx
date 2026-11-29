"use client";

import { useEffect, useState } from "react";
import { CalendarClock, Check, Plus, Sparkles, Trash2 } from "lucide-react";
import {
  ScheduleBlockKind,
  ScheduleDatabase,
} from "@/types/synapse";

const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

const SERIF_FONT = {
  fontFamily: '"Fraunces", "Instrument Serif", Georgia, serif',
};

const BODY_FONT = {
  fontFamily: '"Inter", ui-sans-serif, system-ui, -apple-system, sans-serif',
};

export function SchedulePanel() {
  const [db, setDb] = useState<ScheduleDatabase>({
    blocks: [],
    updatedAt: "",
  });
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [day, setDay] = useState<string>("Monday");
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:30");
  const [kind, setKind] = useState<ScheduleBlockKind>("class");
  const [location, setLocation] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const sync = async () => {
      try {
        const res = await fetch("/api/schedule");
        if (res.ok && active) {
          const data = (await res.json()) as ScheduleDatabase;
          setDb(data);
        }
      } catch {
        // Non-fatal
      }
    };
    const initial = setTimeout(() => void sync(), 0);
    const timer = setInterval(() => void sync(), 5000);
    return () => {
      active = false;
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, []);

  const runScheduleAction = async (payload: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as ScheduleDatabase & { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Schedule update failed.");
      setDb(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update schedule."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAddBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await runScheduleAction({
      action: "add",
      title,
      day,
      startTime,
      endTime,
      kind,
      location,
    });
    setTitle("");
    setLocation("");
  };

  return (
    <div
      style={BODY_FONT}
      className="flex h-full flex-col overflow-y-auto bg-[#F2EEE6] px-6 py-10 text-[#1C1A17] sm:px-10 sm:py-12"
    >
      <div className="mx-auto w-full max-w-2xl">
        <header className="border-b border-[#DCD5C7] pb-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#6B655A]">
                Student Life Management · Adaptive Timetable
              </p>
              <h1
                style={SERIF_FONT}
                className="mt-1.5 text-3xl font-normal tracking-tight text-[#1C1A17]"
              >
                Your living student schedule.
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#6B655A]">
                Automatically updates when class tests, lecture changes, or
                assignments arrive in email, WhatsApp, or Telegram.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runScheduleAction({ action: "rebalance" })}
              className="inline-flex items-center gap-1.5 rounded-[7px] bg-[#1C1A17] px-4 py-2 text-xs font-medium text-[#FAF7F1] transition-colors hover:bg-[#33302A] disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {busy ? "Updating..." : "Optimize Timetable"}
            </button>
          </div>

          {db.lastAdjustedReason && (
            <div className="mt-5 flex items-start gap-2 rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] px-4 py-3 text-xs text-[#6B655A]">
              <CalendarClock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1C1A17]" />
              <span>{db.lastAdjustedReason}</span>
            </div>
          )}

          {error && <p className="mt-3 text-xs text-[#9f2d20]">{error}</p>}
        </header>

        {/* Add Class / Exam / Study Block */}
        <section className="border-b border-[#DCD5C7] py-7">
          <form
            onSubmit={handleAddBlock}
            className="space-y-3 rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] p-4"
          >
            <div className="text-xs font-medium text-[#1C1A17]">
              Add class, exam, assignment, or study block
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Algorithms Lecture or Midterm Prep"
                className="w-full rounded-[6px] border border-[#DCD5C7] bg-[#F2EEE6] px-3 py-2 text-xs text-[#1C1A17] outline-none focus:border-[#1C1A17]"
                required
              />
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Room / Link (optional)"
                className="w-full rounded-[6px] border border-[#DCD5C7] bg-[#F2EEE6] px-3 py-2 text-xs text-[#1C1A17] outline-none focus:border-[#1C1A17]"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <select
                value={day}
                onChange={(e) => setDay(e.target.value)}
                className="rounded-[6px] border border-[#DCD5C7] bg-[#F2EEE6] px-2.5 py-2 text-xs text-[#1C1A17] outline-none focus:border-[#1C1A17]"
              >
                {DAYS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>

              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as ScheduleBlockKind)}
                className="rounded-[6px] border border-[#DCD5C7] bg-[#F2EEE6] px-2.5 py-2 text-xs text-[#1C1A17] outline-none focus:border-[#1C1A17]"
              >
                <option value="class">Class</option>
                <option value="study">Study</option>
                <option value="exam">Exam / Test</option>
                <option value="assignment">Assignment</option>
                <option value="personal">Personal</option>
              </select>

              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="rounded-[6px] border border-[#DCD5C7] bg-[#F2EEE6] px-2.5 py-2 text-xs text-[#1C1A17] outline-none focus:border-[#1C1A17]"
              />

              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="rounded-[6px] border border-[#DCD5C7] bg-[#F2EEE6] px-2.5 py-2 text-xs text-[#1C1A17] outline-none focus:border-[#1C1A17]"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-[7px] bg-[#1C1A17] px-3.5 py-1.5 text-xs font-medium text-[#FAF7F1] hover:bg-[#33302A] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add to Timetable
              </button>
            </div>
          </form>
        </section>

        {/* Weekly Timetable */}
        <section className="space-y-6 py-8">
          {db.blocks.length === 0 ? (
            <div className="rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] px-5 py-8 text-center text-sm text-[#6B655A]">
              No timetable blocks yet. Add your classes above or send a message
              like &ldquo;hey my class test is coming soon&rdquo; on Telegram to
              auto-build your study schedule.
            </div>
          ) : (
            DAYS.map((dayName) => {
              const dayBlocks = db.blocks.filter((b) => b.day === dayName);
              if (dayBlocks.length === 0) return null;
              return (
                <div key={dayName} className="space-y-2">
                  <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#6B655A]">
                    {dayName}
                  </div>
                  {dayBlocks.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-start justify-between gap-3 rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] px-4 py-3"
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            void runScheduleAction({
                              action: "toggle-done",
                              id: b.id,
                            })
                          }
                          aria-label="Toggle completed"
                          className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                            b.completed
                              ? "border-[#1C1A17] bg-[#1C1A17] text-[#FAF7F1]"
                              : "border-[#DCD5C7] bg-[#F2EEE6]"
                          }`}
                        >
                          {b.completed && <Check className="h-3 w-3" />}
                        </button>
                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-xs font-medium ${
                              b.completed
                                ? "text-[#6B655A] line-through"
                                : "text-[#1C1A17]"
                            }`}
                          >
                            {b.title}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#6B655A]">
                            <span>
                              {b.startTime}–{b.endTime}
                            </span>
                            <span>· {b.kind}</span>
                            {b.location && <span>· {b.location}</span>}
                            {b.autoAdjusted && (
                              <span className="rounded border border-[#DCD5C7] bg-[#F2EEE6] px-1.5 py-0.5 text-[10px] text-[#1C1A17]">
                                Auto-adjusted
                              </span>
                            )}
                          </div>
                          {b.notes && (
                            <p className="mt-1 text-xs text-[#6B655A]">
                              {b.notes}
                            </p>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void runScheduleAction({ action: "delete", id: b.id })
                        }
                        aria-label="Delete block"
                        className="shrink-0 p-1 text-[#6B655A] hover:text-[#1C1A17]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              );
            })
          )}
        </section>
      </div>
    </div>
  );
}
