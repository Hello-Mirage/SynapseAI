import { NextResponse } from "next/server";
import { getInterDb, saveInterDb } from "@/lib/store";
import { InterCommand, InterSkillName } from "@/types/synapse";

export async function POST(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "").trim();

  const db = await getInterDb();
  if (!token || !db.device || db.device.deviceToken !== token) {
    return NextResponse.json(
      { connected: false, error: "Device not paired or disconnected." },
      { status: 401 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    enabledSkills?: InterSkillName[];
    deviceName?: string;
  };

  db.device.lastHeartbeatAt = new Date().toISOString();
  if (Array.isArray(body.enabledSkills)) {
    db.device.enabledSkills = body.enabledSkills;
  }
  if (body.deviceName?.trim()) {
    db.device.deviceName = body.deviceName.trim();
  }

  const pending: InterCommand[] = [];
  db.commands = db.commands.map((cmd) => {
    if (cmd.status === "queued") {
      const running: InterCommand = { ...cmd, status: "running" };
      pending.push(running);
      return running;
    }
    return cmd;
  });

  await saveInterDb(db);

  return NextResponse.json({
    connected: true,
    commands: pending,
  });
}
