import { NextRequest, NextResponse } from "next/server";
import { processIncomingEvent } from "@/lib/autopilot";
import { getAutopilotDb } from "@/lib/store";

export async function POST(req: NextRequest) {
  try {
    const db = await getAutopilotDb();
    const authHeader = req.headers.get("authorization") ?? "";
    const bearer = authHeader.replace(/^Bearer\s+/i, "").trim();
    const querySecret = req.nextUrl.searchParams.get("secret")?.trim() ?? "";

    const providedSecret = bearer || querySecret;
    if (!providedSecret || providedSecret !== db.webhookSecret) {
      return NextResponse.json(
        { error: "Unauthorized webhook secret." },
        { status: 401 }
      );
    }

    const payload = (await req.json()) as {
      externalId?: string;
      from?: string;
      sender?: string;
      subject?: string;
      title?: string;
      body?: string;
      text?: string;
      message?: string;
      receivedAt?: string;
    };

    const bodyText =
      payload.body?.trim() ||
      payload.text?.trim() ||
      payload.message?.trim() ||
      "";

    if (!bodyText) {
      return NextResponse.json(
        { error: "Webhook payload requires 'body', 'text', or 'message'." },
        { status: 400 }
      );
    }

    const log = await processIncomingEvent({
      triggerSource: "webhook",
      externalId: payload.externalId,
      from: payload.from?.trim() || payload.sender?.trim() || "webhook@external",
      subject:
        payload.subject?.trim() || payload.title?.trim() || "Incoming Webhook Event",
      body: bodyText,
      receivedAt: payload.receivedAt,
    });

    return NextResponse.json({ ok: true, log });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Webhook trigger failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
