import { callLLMJson } from "@/lib/llm";
import { getMemRoomsDb, getScheduleDb, saveScheduleDb } from "@/lib/store";
import { ScheduleBlock, ScheduleBlockKind } from "@/types/synapse";

export const WEEK_DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

function todayWeekday(): string {
  const idx = (new Date().getDay() + 6) % 7; // Mon=0..Sun=6
  return WEEK_DAYS[idx];
}

function detectWeekdayFromText(text: string): string {
  const lower = text.toLowerCase();
  for (const d of WEEK_DAYS) {
    if (lower.includes(d.toLowerCase())) return d;
  }
  if (lower.includes("tomorrow")) {
    const idx = (new Date().getDay() + 7) % 7;
    return WEEK_DAYS[idx];
  }
  return todayWeekday();
}

function detectTimeRangeFromText(text: string): {
  startTime: string;
  endTime: string;
} {
  const m = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i);
  if (m) {
    let h = Number(m[1]);
    const min = m[2] ? Number(m[2]) : 0;
    const ampm = m[3]?.toLowerCase();
    if (ampm === "pm" && h < 12) h += 12;
    if (ampm === "am" && h === 12) h = 0;
    if (h >= 6 && h <= 22) {
      const start = `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
      const endH = Math.min(23, h + 1);
      const end = `${String(endH).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
      return { startTime: start, endTime: end };
    }
  }
  return { startTime: "17:00", endTime: "18:30" };
}

interface PlannedScheduleAdjustment {
  shouldAdjust?: boolean;
  reason?: string;
  addOrUpdate?: {
    title: string;
    day: string;
    startTime: string;
    endTime: string;
    kind: ScheduleBlockKind;
    location?: string;
    notes?: string;
  }[];
  removeTitles?: string[];
}

export async function adjustScheduleFromEvent(input: {
  externalId?: string;
  from: string;
  subject: string;
  body: string;
}): Promise<{ adjusted: boolean; reason?: string; addedCount: number }> {
  const combined = `${input.subject}\n${input.body}`;
  const isStudentCue =
    /\b(class\s*test|exam|midterm|final|quiz|lecture|lab|class|assignment|homework|study|timetable|schedule|revision|rescheduled|moved\s+to|cancelled)\b/i.test(
      combined
    );

  if (!isStudentCue) {
    return { adjusted: false, addedCount: 0 };
  }

  const db = await getScheduleDb();
  if (
    input.externalId &&
    db.blocks.some((b) => b.externalId === input.externalId)
  ) {
    return { adjusted: false, addedCount: 0 };
  }

  const systemPrompt = [
    "You are the Synapse Student Timetable & Life Management Planner.",
    `Today is ${todayWeekday()} (${new Date().toISOString().slice(0, 10)}).`,
    `Current timetable blocks: ${JSON.stringify(db.blocks.slice(0, 25))}`,
    "Given an incoming message (e.g., class test announcement, lecture reschedule, assignment deadline, or study note), decide how to add or adjust the student's timetable.",
    'Return strict JSON: { "shouldAdjust": true, "reason": "short explanation", "addOrUpdate": [{ "title": "...", "day": "Monday..Sunday", "startTime": "HH:MM", "endTime": "HH:MM", "kind": "class|study|exam|assignment|personal", "location": "...", "notes": "..." }], "removeTitles": [] }',
  ].join("\n\n");

  const userPrompt = `From: ${input.from}\nSubject: ${input.subject}\nMessage:\n${input.body.slice(0, 2500)}`;

  const llm = await callLLMJson<PlannedScheduleAdjustment>(
    systemPrompt,
    userPrompt
  );

  let plan = llm?.data ?? null;
  if (!plan || !plan.shouldAdjust || !plan.addOrUpdate?.length) {
    // Deterministic fallback for student messages (e.g. "hey my class test is coming soon")
    const day = detectWeekdayFromText(combined);
    const { startTime, endTime } = detectTimeRangeFromText(combined);
    const isExam = /\b(class\s*test|exam|midterm|final|quiz)\b/i.test(combined);
    const isAssignment = /\b(assignment|homework|project|submission)\b/i.test(
      combined
    );
    const kind: ScheduleBlockKind = isExam
      ? "study"
      : isAssignment
        ? "assignment"
        : /\b(lecture|lab|class)\b/i.test(combined)
          ? "class"
          : "study";

    const title = isExam
      ? "Class Test Revision & Prep"
      : input.subject && input.subject !== "Telegram Bot Chat"
        ? input.subject.slice(0, 64)
        : input.body.slice(0, 56).trim() || "Study Block";

    plan = {
      shouldAdjust: true,
      reason: isExam
        ? `Added study prep block on ${day} (${startTime}–${endTime}) for upcoming class test.`
        : `Updated timetable on ${day} (${startTime}–${endTime}).`,
      addOrUpdate: [
        {
          title,
          day,
          startTime,
          endTime,
          kind,
          notes: input.body.slice(0, 180),
        },
      ],
    };
  }

  const now = new Date().toISOString();
  let nextBlocks = [...db.blocks];

  if (Array.isArray(plan.removeTitles) && plan.removeTitles.length > 0) {
    const rmSet = new Set(plan.removeTitles.map((t) => t.toLowerCase()));
    nextBlocks = nextBlocks.filter((b) => !rmSet.has(b.title.toLowerCase()));
  }

  let addedCount = 0;
  for (const item of (plan.addOrUpdate ?? []).slice(0, 3)) {
    if (!item.title) continue;
    const normalizedDay =
      WEEK_DAYS.find((d) => d.toLowerCase() === item.day?.toLowerCase()) ??
      todayWeekday();
    const block: ScheduleBlock = {
      id: `sch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: item.title.trim(),
      day: normalizedDay,
      startTime: item.startTime || "17:00",
      endTime: item.endTime || "18:30",
      kind: item.kind || "study",
      location: item.location,
      notes: item.notes,
      autoAdjusted: true,
      externalId: input.externalId,
      updatedAt: now,
    };
    // Replace existing auto-adjusted block with same title+day if present
    nextBlocks = nextBlocks.filter(
      (b) =>
        !(
          b.title.toLowerCase() === block.title.toLowerCase() &&
          b.day === block.day
        )
    );
    nextBlocks.push(block);
    addedCount += 1;
  }

  if (addedCount > 0) {
    nextBlocks.sort((a, b) => a.startTime.localeCompare(b.startTime));
    await saveScheduleDb({
      blocks: nextBlocks,
      lastAdjustedReason: plan.reason,
      updatedAt: now,
    });
  }

  return {
    adjusted: addedCount > 0,
    reason: plan.reason,
    addedCount,
  };
}

export async function rebalanceStudentTimetable(): Promise<{
  reason: string;
  blocks: ScheduleBlock[];
}> {
  const [scheduleDb, memDb] = await Promise.all([
    getScheduleDb(),
    getMemRoomsDb(),
  ]);

  const recentFacts = memDb.shards
    .slice(0, 12)
    .map((s) => `${s.timeAnchor}: ${s.fact}`);

  const llm = await callLLMJson<PlannedScheduleAdjustment>(
    [
      "You are the Synapse Student Life Management & Timetable Optimizer.",
      `Existing timetable: ${JSON.stringify(scheduleDb.blocks)}`,
      `Recent MemRooms context:\n${recentFacts.join("\n")}`,
      'Suggest 1-3 focused study or revision blocks around existing classes and upcoming exams/deadlines. Return strict JSON: { "shouldAdjust": true, "reason": "...", "addOrUpdate": [{ "title": "...", "day": "Monday..Sunday", "startTime": "HH:MM", "endTime": "HH:MM", "kind": "study", "notes": "..." }] }',
    ].join("\n\n"),
    "Optimize my student timetable for upcoming tests, assignments, and classes."
  );

  const now = new Date().toISOString();
  const additions =
    llm?.data?.addOrUpdate && llm.data.addOrUpdate.length > 0
      ? llm.data.addOrUpdate
      : [
          {
            title: "Focused Study & MemRooms Review",
            day: todayWeekday(),
            startTime: "19:00",
            endTime: "20:00",
            kind: "study" as const,
            notes: "Auto-scheduled review block based on active memory shards.",
          },
        ];

  const nextBlocks = [...scheduleDb.blocks];
  for (const item of additions.slice(0, 3)) {
    const day =
      WEEK_DAYS.find((d) => d.toLowerCase() === item.day?.toLowerCase()) ??
      todayWeekday();
    if (
      !nextBlocks.some(
        (b) =>
          b.title.toLowerCase() === item.title.toLowerCase() && b.day === day
      )
    ) {
      nextBlocks.push({
        id: `sch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: item.title,
        day,
        startTime: item.startTime || "19:00",
        endTime: item.endTime || "20:00",
        kind: item.kind || "study",
        notes: item.notes,
        autoAdjusted: true,
        updatedAt: now,
      });
    }
  }

  const reason =
    llm?.data?.reason ||
    "Balanced study blocks around your active classes and MemRooms deadlines.";
  await saveScheduleDb({
    blocks: nextBlocks.sort((a, b) => a.startTime.localeCompare(b.startTime)),
    lastAdjustedReason: reason,
    updatedAt: now,
  });

  return { reason, blocks: nextBlocks };
}
