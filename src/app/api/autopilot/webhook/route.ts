import { NextRequest, NextResponse } from "next/server";
import { processIncomingEvent } from "@/lib/autopilot";
import { getAutopilotDb } from "@/lib/store";

interface WhatsAppCloudEntry {
  changes?: {
    value?: {
      contacts?: { profile?: { name?: string }; wa_id?: string }[];
      messages?: {
        id?: string;
        from?: string;
        timestamp?: string;
        text?: { body?: string };
      }[];
    };
  }[];
}

function normalizeWebhookPayload(payload: Record<string, unknown>): {
  externalId?: string;
  from: string;
  subject: string;
  body: string;
  receivedAt?: string;
} {
  // 1. Meta WhatsApp Cloud API webhook shape
  const entries = payload.entry as WhatsAppCloudEntry[] | undefined;
  const waMsg = entries?.[0]?.changes?.[0]?.value?.messages?.[0];
  if (waMsg?.text?.body) {
    const contact = entries?.[0]?.changes?.[0]?.value?.contacts?.[0];
    const senderName = contact?.profile?.name;
    const waFrom = waMsg.from || contact?.wa_id || "unknown";
    return {
      externalId: waMsg.id ? `wa-${waMsg.id}` : undefined,
      from: senderName ? `whatsapp:${senderName} (${waFrom})` : `whatsapp:${waFrom}`,
      subject: `WhatsApp · ${senderName || waFrom}`,
      body: waMsg.text.body.trim(),
      receivedAt: waMsg.timestamp
        ? new Date(Number(waMsg.timestamp) * 1000).toISOString()
        : undefined,
    };
  }

  // 2. Mautrix / Baileys / Evolution / generic WhatsApp or custom webhook shapes
  const nested =
    (payload.payload as Record<string, unknown> | undefined) ??
    (payload.data as Record<string, unknown> | undefined);

  const rawBody =
    (payload.body as string | undefined) ??
    (payload.text as string | undefined) ??
    (payload.message as string | undefined) ??
    (payload.conversation as string | undefined) ??
    (nested?.body as string | undefined) ??
    (nested?.text as string | undefined) ??
    (nested?.conversation as string | undefined) ??
    "";

  const rawFrom =
    (payload.from as string | undefined) ??
    (payload.sender as string | undefined) ??
    (payload.senderName as string | undefined) ??
    (nested?.from as string | undefined) ??
    (nested?.senderName as string | undefined) ??
    "webhook@external";

  const chatName =
    (payload.chatName as string | undefined) ??
    (nested?.chatName as string | undefined);

  const rawSubject =
    (payload.subject as string | undefined) ??
    (payload.title as string | undefined) ??
    (chatName ? `WhatsApp · ${chatName}` : "Incoming Webhook Event");

  return {
    externalId: (payload.externalId as string | undefined) ?? (nested?.id as string | undefined),
    from: rawFrom.trim(),
    subject: rawSubject.trim(),
    body: rawBody.trim(),
    receivedAt: payload.receivedAt as string | undefined,
  };
}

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

    const rawPayload = (await req.json()) as Record<string, unknown>;
    const normalized = normalizeWebhookPayload(rawPayload);

    if (!normalized.body) {
      return NextResponse.json(
        { error: "Webhook payload requires 'body', 'text', or 'message'." },
        { status: 400 }
      );
    }

    const log = await processIncomingEvent({
      triggerSource: "webhook",
      externalId: normalized.externalId,
      from: normalized.from,
      subject: normalized.subject,
      body: normalized.body,
      receivedAt: normalized.receivedAt,
    });

    return NextResponse.json({ ok: true, log });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Webhook trigger failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
