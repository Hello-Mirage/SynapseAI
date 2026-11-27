import { NextResponse } from "next/server";
import { distillEmailToMemRooms } from "@/lib/memrooms";
import {
  getMemRoomsDb,
  resetMemRoomsDb,
  saveMemRoomsDb,
} from "@/lib/store";

export async function GET() {
  const db = await getMemRoomsDb();
  return NextResponse.json(db);
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action?: "ingest" | "reset" | "delete-shard";
      from?: string;
      subject?: string;
      body?: string;
      receivedAt?: string;
      seedSamples?: boolean;
      shardId?: string;
    };

    if (body.action === "reset") {
      const next = await resetMemRoomsDb(Boolean(body.seedSamples));
      return NextResponse.json(next);
    }

    if (body.action === "delete-shard" && body.shardId) {
      const db = await getMemRoomsDb();
      db.shards = db.shards.filter((s) => s.id !== body.shardId);
      db.rooms = db.rooms
        .map((room) => ({
          ...room,
          shardIds: room.shardIds.filter((id) => id !== body.shardId),
        }))
        .filter((room) => room.shardIds.length > 0);
      await saveMemRoomsDb(db);
      return NextResponse.json(db);
    }

    const emailBody = body.body?.trim();
    const subject = body.subject?.trim() || "Untitled Context";
    const from = body.from?.trim() || "manual@synapse.local";

    if (!emailBody) {
      return NextResponse.json(
        { error: "Email body is required to distill into MemRooms." },
        { status: 400 }
      );
    }

    const result = await distillEmailToMemRooms({
      channel: "manual",
      from,
      subject,
      body: emailBody,
      receivedAt: body.receivedAt || new Date().toISOString(),
    });

    const db = await getMemRoomsDb();
    return NextResponse.json({
      ...result,
      db,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "MemRooms operation failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
