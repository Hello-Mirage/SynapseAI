import { NextResponse } from "next/server";
import { rebalanceStudentTimetable, WEEK_DAYS } from "@/lib/schedule";
import { getScheduleDb, saveScheduleDb } from "@/lib/store";
import { ScheduleBlock, ScheduleBlockKind } from "@/types/synapse";

export async function GET() {
  const db = await getScheduleDb();
  return NextResponse.json(db);
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action: "add" | "toggle-done" | "delete" | "rebalance";
      id?: string;
      title?: string;
      day?: string;
      startTime?: string;
      endTime?: string;
      kind?: ScheduleBlockKind;
      location?: string;
      notes?: string;
    };

    if (body.action === "rebalance") {
      await rebalanceStudentTimetable();
      return NextResponse.json(await getScheduleDb());
    }

    const db = await getScheduleDb();
    const now = new Date().toISOString();

    if (body.action === "add") {
      if (!body.title?.trim()) {
        return NextResponse.json(
          { error: "Title is required." },
          { status: 400 }
        );
      }
      const day =
        WEEK_DAYS.find((d) => d.toLowerCase() === body.day?.toLowerCase()) ??
        WEEK_DAYS[0];
      const block: ScheduleBlock = {
        id: `sch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: body.title.trim(),
        day,
        startTime: body.startTime?.trim() || "09:00",
        endTime: body.endTime?.trim() || "10:00",
        kind: body.kind || "class",
        location: body.location?.trim() || undefined,
        notes: body.notes?.trim() || undefined,
        autoAdjusted: false,
        updatedAt: now,
      };
      const next = [...db.blocks, block].sort((a, b) =>
        a.startTime.localeCompare(b.startTime)
      );
      await saveScheduleDb({
        blocks: next,
        lastAdjustedReason: `Added "${block.title}" on ${block.day}.`,
        updatedAt: now,
      });
      return NextResponse.json(await getScheduleDb());
    }

    if (body.action === "toggle-done" && body.id) {
      const next = db.blocks.map((b) =>
        b.id === body.id
          ? { ...b, completed: !b.completed, updatedAt: now }
          : b
      );
      await saveScheduleDb({ ...db, blocks: next, updatedAt: now });
      return NextResponse.json(await getScheduleDb());
    }

    if (body.action === "delete" && body.id) {
      const next = db.blocks.filter((b) => b.id !== body.id);
      await saveScheduleDb({ ...db, blocks: next, updatedAt: now });
      return NextResponse.json(await getScheduleDb());
    }

    return NextResponse.json({ error: "Invalid schedule action." }, { status: 400 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Schedule operation failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
