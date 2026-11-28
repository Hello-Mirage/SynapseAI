import { NextResponse } from "next/server";
import { processIncomingEvent } from "@/lib/autopilot";
import { handleTelegramUpdate, TelegramUpdate } from "@/lib/telegram";

export async function POST(req: Request) {
  try {
    const update = (await req.json()) as TelegramUpdate;
    const result = await handleTelegramUpdate(update, async (tgInput) => {
      const log = await processIncomingEvent({
        triggerSource: "webhook",
        externalId: tgInput.externalId,
        from: tgInput.from,
        subject: tgInput.subject,
        body: tgInput.body,
      });
      return log.summary;
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Telegram webhook error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
