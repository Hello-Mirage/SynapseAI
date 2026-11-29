import { NextResponse } from "next/server";
import { handleTelegramAutonomousMessage } from "@/lib/telegram-agent";
import { handleTelegramUpdate, TelegramUpdate } from "@/lib/telegram";

export async function POST(req: Request) {
  try {
    const update = (await req.json()) as TelegramUpdate;
    const result = await handleTelegramUpdate(update, async (tgInput) => {
      const res = await handleTelegramAutonomousMessage(tgInput);
      return res.replyText;
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Telegram webhook error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
