import { NextResponse } from "next/server";
import { fetchGmailMessagesPage } from "@/lib/gmail";
import { distillEmailToMemRooms } from "@/lib/memrooms";
import { getMemRoomsDb } from "@/lib/store";
import { MemRoom, MemShard } from "@/types/synapse";

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      maxResults?: number;
      query?: string;
      allowMore?: boolean;
      pageToken?: string;
    };

    const { emails, nextPageToken } = await fetchGmailMessagesPage({
      maxResults: body.maxResults,
      query: body.query,
      allowMore: body.allowMore,
      pageToken: body.pageToken,
    });

    const existingDb = await getMemRoomsDb();
    const seen = new Set(existingDb.ingestedIds);

    const allCreatedShards: MemShard[] = [];
    const touchedRoomsMap = new Map<string, MemRoom>();
    let ingested = 0;
    let skipped = 0;

    for (const email of emails) {
      if (seen.has(email.id)) {
        skipped += 1;
        continue;
      }

      const result = await distillEmailToMemRooms({
        channel: "gmail",
        externalId: email.id,
        from: email.from,
        subject: email.subject,
        body: email.body,
        receivedAt: email.receivedAt,
      });

      seen.add(email.id);
      ingested += 1;
      allCreatedShards.push(...result.createdShards);
      for (const room of result.touchedRooms) {
        touchedRoomsMap.set(room.id, room);
      }
    }

    return NextResponse.json({
      fetched: emails.length,
      ingested,
      skipped,
      nextPageToken,
      createdShards: allCreatedShards,
      touchedRooms: Array.from(touchedRoomsMap.values()),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to sync Gmail messages.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
