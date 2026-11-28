import { NextResponse } from "next/server";
import {
  createGoogleCalendarEvent,
  getCalendarStatus,
  syncCalendarToMemRooms,
} from "@/lib/calendar";

export async function GET() {
  const status = await getCalendarStatus();
  return NextResponse.json(status);
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action?: "sync" | "create";
      daysAhead?: number;
      summary?: string;
      startIso?: string;
      endIso?: string;
      description?: string;
      location?: string;
      attendees?: string[];
    };

    if (body.action === "create") {
      if (!body.summary?.trim() || !body.startIso?.trim()) {
        return NextResponse.json(
          { error: "Event summary and start time are required." },
          { status: 400 }
        );
      }

      const event = await createGoogleCalendarEvent({
        summary: body.summary.trim(),
        startIso: body.startIso.trim(),
        endIso: body.endIso?.trim(),
        description: body.description?.trim(),
        location: body.location?.trim(),
        attendees: body.attendees,
      });

      const status = await getCalendarStatus();
      return NextResponse.json({ event, status });
    }

    const result = await syncCalendarToMemRooms(body.daysAhead ?? 14);
    const status = await getCalendarStatus();
    return NextResponse.json({ ...result, status });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Calendar request failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
