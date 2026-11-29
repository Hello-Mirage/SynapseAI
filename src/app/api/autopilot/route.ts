import { NextResponse } from "next/server";
import {
  getAutopilotPublicState,
  processIncomingEvent,
  runAutopilotTick,
  syncAutopilotScheduler,
} from "@/lib/autopilot";
import {
  generateWebhookSecret,
  getAutopilotDb,
  saveAutopilotDb,
} from "@/lib/store";
import { disengageKillSwitch, engageKillSwitch } from "@/lib/killswitch";
import { AutopilotRules } from "@/types/synapse";

export async function GET() {
  await syncAutopilotScheduler();
  const state = await getAutopilotPublicState();
  return NextResponse.json(state);
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action?:
        | "toggle"
        | "update"
        | "run-now"
        | "simulate"
        | "regenerate-secret"
        | "clear-logs"
        | "kill-switch"
        | "resume-from-killswitch";
      enabled?: boolean;
      pollIntervalSec?: number;
      gmailQuery?: string;
      rules?: Partial<AutopilotRules>;
      from?: string;
      subject?: string;
      body?: string;
    };

    const db = await getAutopilotDb();

    if (body.action === "kill-switch") {
      await engageKillSwitch("Stopped via Website Kill Switch.");
      return NextResponse.json(await getAutopilotPublicState());
    }

    if (body.action === "resume-from-killswitch") {
      await disengageKillSwitch();
      return NextResponse.json(await getAutopilotPublicState());
    }

    if (body.action === "toggle") {
      db.enabled = typeof body.enabled === "boolean" ? body.enabled : !db.enabled;
      await saveAutopilotDb(db);
      await syncAutopilotScheduler();
      return NextResponse.json(await getAutopilotPublicState());
    }

    if (body.action === "update") {
      if (typeof body.enabled === "boolean") db.enabled = body.enabled;
      if (typeof body.pollIntervalSec === "number") {
        db.pollIntervalSec = Math.min(Math.max(body.pollIntervalSec, 15), 3600);
      }
      if (typeof body.gmailQuery === "string") {
        db.gmailQuery = body.gmailQuery.trim() || "newer_than:3d";
      }
      if (body.rules) {
        db.rules = { ...db.rules, ...body.rules };
      }
      await saveAutopilotDb(db);
      await syncAutopilotScheduler();
      return NextResponse.json(await getAutopilotPublicState());
    }

    if (body.action === "regenerate-secret") {
      db.webhookSecret = generateWebhookSecret();
      await saveAutopilotDb(db);
      return NextResponse.json(await getAutopilotPublicState());
    }

    if (body.action === "clear-logs") {
      db.logs = [];
      await saveAutopilotDb(db);
      return NextResponse.json(await getAutopilotPublicState());
    }

    if (body.action === "run-now") {
      const tickRes = await runAutopilotTick();
      return NextResponse.json({
        tickRes,
        state: await getAutopilotPublicState(),
      });
    }

    if (body.action === "simulate") {
      if (!body.body?.trim()) {
        return NextResponse.json(
          { error: "Event body is required to simulate trigger." },
          { status: 400 }
        );
      }
      const log = await processIncomingEvent({
        triggerSource: "manual",
        from: body.from?.trim() || "alex@acme.com",
        subject: body.subject?.trim() || "Incoming Automated Event",
        body: body.body.trim(),
      });
      return NextResponse.json({
        log,
        state: await getAutopilotPublicState(),
      });
    }

    return NextResponse.json({ error: "Invalid autopilot action." }, { status: 400 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Autopilot request failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

