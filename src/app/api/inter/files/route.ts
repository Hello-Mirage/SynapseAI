import { NextResponse } from "next/server";
import { distillEmailToMemRooms } from "@/lib/memrooms";
import {
  detectExfiltrationOrInjection,
  sanitizeUntrustedContent,
} from "@/lib/security";
import { getInterDb, getMemRoomsDb, saveInterDb } from "@/lib/store";

interface IncomingWatchedFile {
  folder: string;
  fileName: string;
  filePath: string;
  content: string;
  modifiedAt?: string;
  hash?: string;
}

export async function POST(req: Request) {
  try {
    const auth = req.headers.get("authorization") ?? "";
    const token = auth.replace(/^Bearer\s+/i, "").trim();

    const db = await getInterDb();
    if (!token || !db.device || db.device.deviceToken !== token) {
      return NextResponse.json(
        { error: "Synapse Inter must be connected to sync watched folders." },
        { status: 401 }
      );
    }

    db.device.lastHeartbeatAt = new Date().toISOString();
    await saveInterDb(db);

    const body = (await req.json()) as { files?: IncomingWatchedFile[] };
    const files = Array.isArray(body.files) ? body.files.slice(0, 25) : [];

    const memDb = await getMemRoomsDb();
    const seen = new Set(memDb.ingestedIds);

    let ingested = 0;
    let skipped = 0;
    let blocked = 0;
    const touchedRooms = new Set<string>();

    for (const file of files) {
      const content = (file.content ?? "").trim();
      if (!content) {
        skipped += 1;
        continue;
      }

      const externalId = `folder:${file.filePath}:${file.hash || file.modifiedAt || content.length}`;
      if (seen.has(externalId)) {
        skipped += 1;
        continue;
      }

      const sanitized = sanitizeUntrustedContent(content);
      const sec = detectExfiltrationOrInjection({
        from: `folder:${file.folder}`,
        subject: file.fileName,
        body: sanitized.cleanText,
      });

      if (sec.blocked) {
        blocked += 1;
        continue;
      }

      const res = await distillEmailToMemRooms({
        channel: "folder",
        externalId,
        from: `PC Folder · ${file.folder}`,
        subject: file.fileName,
        body: sanitized.cleanText.slice(0, 6000),
        receivedAt: file.modifiedAt || new Date().toISOString(),
      });

      seen.add(externalId);
      ingested += 1;
      for (const room of res.touchedRooms) {
        touchedRooms.add(room.id);
      }
    }

    return NextResponse.json({
      ok: true,
      ingested,
      skipped,
      blocked,
      touchedRooms: Array.from(touchedRooms),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to sync watched folder files.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
