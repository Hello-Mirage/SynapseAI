import crypto from "crypto";
import { NextResponse } from "next/server";
import { getInterDb, saveInterDb } from "@/lib/store";
import { InterSkillName } from "@/types/synapse";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      pairingCode?: string;
      deviceName?: string;
      platform?: string;
      enabledSkills?: InterSkillName[];
    };

    const code = body.pairingCode?.trim().toUpperCase();
    if (!code) {
      return NextResponse.json(
        { error: "Pairing code is required." },
        { status: 400 }
      );
    }

    const db = await getInterDb();
    if (code !== db.pairingCode.toUpperCase()) {
      return NextResponse.json(
        { error: "Invalid pairing code. Check the Synapse Inter tab in the online app." },
        { status: 401 }
      );
    }

    const now = new Date().toISOString();
    const deviceToken = `sinter_${crypto.randomBytes(24).toString("hex")}`;
    const deviceId = `pc-${crypto.randomBytes(4).toString("hex")}`;

    db.device = {
      deviceId,
      deviceName: body.deviceName?.trim() || "Synapse PC",
      platform: body.platform?.trim() || "windows",
      deviceToken,
      enabledSkills: Array.isArray(body.enabledSkills)
        ? body.enabledSkills
        : [
            "system_info",
            "screenshot",
            "open_url",
            "open_app",
            "mouse_action",
            "keyboard_action",
            "clipboard_read",
            "clipboard_write",
            "run_shell",
          ],
      pairedAt: now,
      lastHeartbeatAt: now,
    };

    await saveInterDb(db);

    return NextResponse.json({
      ok: true,
      deviceId,
      deviceToken,
      deviceName: db.device.deviceName,
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to pair Synapse Inter device." },
      { status: 500 }
    );
  }
}
