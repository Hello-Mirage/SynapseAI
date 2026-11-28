import { NextResponse } from "next/server";
import { enqueueInterCommand, toPublicInterState } from "@/lib/inter";
import { generatePairingCode, getInterDb, saveInterDb } from "@/lib/store";
import { InterSkillName } from "@/types/synapse";

export async function GET() {
  const db = await getInterDb();
  return NextResponse.json(toPublicInterState(db));
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action?: "regenerate-code" | "disconnect" | "dispatch" | "clear-history";
      skill?: InterSkillName;
      args?: Record<string, unknown>;
    };

    const db = await getInterDb();

    if (body.action === "regenerate-code") {
      db.pairingCode = generatePairingCode();
      await saveInterDb(db);
      return NextResponse.json(toPublicInterState(db));
    }

    if (body.action === "disconnect") {
      db.device = null;
      db.pairingCode = generatePairingCode();
      await saveInterDb(db);
      return NextResponse.json(toPublicInterState(db));
    }

    if (body.action === "clear-history") {
      db.commands = [];
      db.voiceSessions = [];
      await saveInterDb(db);
      return NextResponse.json(toPublicInterState(db));
    }

    if (body.action === "dispatch" && body.skill) {
      const command = await enqueueInterCommand(
        body.skill,
        body.args ?? {},
        "user"
      );
      const updated = await getInterDb();
      return NextResponse.json({
        command,
        state: toPublicInterState(updated),
      });
    }

    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Synapse Inter request failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
