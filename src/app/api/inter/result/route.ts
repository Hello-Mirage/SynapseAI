import { NextResponse } from "next/server";
import { getInterDb, saveInterDb } from "@/lib/store";

export async function POST(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "").trim();

  const db = await getInterDb();
  if (!token || !db.device || db.device.deviceToken !== token) {
    return NextResponse.json({ error: "Unauthorized device." }, { status: 401 });
  }

  const body = (await req.json()) as {
    commandId?: string;
    status?: "completed" | "failed" | "rejected";
    output?: string;
    screenshotBase64?: string;
    error?: string;
  };

  if (!body.commandId) {
    return NextResponse.json(
      { error: "commandId is required." },
      { status: 400 }
    );
  }

  const now = new Date().toISOString();
  db.device.lastHeartbeatAt = now;
  db.commands = db.commands.map((cmd) =>
    cmd.id === body.commandId
      ? {
          ...cmd,
          status: body.status ?? "completed",
          output: body.output,
          screenshotBase64: body.screenshotBase64,
          error: body.error,
          completedAt: now,
        }
      : cmd
  );

  await saveInterDb(db);
  return NextResponse.json({ ok: true });
}
