import { NextResponse } from "next/server";
import { handleTelegramAutonomousMessage } from "@/lib/telegram-agent";
import {
  getBillsDb,
  getFollowupsDb,
  saveTelegramConfig,
} from "@/lib/store";
import {
  ensureTelegramPoller,
  getTelegramBotStatus,
  pollTelegramUpdates,
  resolveApprovalAction,
  sendTelegramApprovalRequest,
  sendTelegramText,
  verifyAndDetectTelegram,
} from "@/lib/telegram";

const forwardIncomingToAutopilot = async (tgInput: {
  externalId: string;
  from: string;
  subject: string;
  body: string;
}) => {
  const res = await handleTelegramAutonomousMessage(tgInput);
  return res.replyText;
};

export async function GET() {
  try {
    await ensureTelegramPoller(forwardIncomingToAutopilot);
    const [telegram, bills, followups] = await Promise.all([
      getTelegramBotStatus(),
      getBillsDb(),
      getFollowupsDb(),
    ]);
    return NextResponse.json({ telegram, bills, followups });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load Telegram status.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action: "configure" | "poll" | "test" | "resolve" | "simulate-chat";
      botToken?: string;
      chatId?: string;
      decision?: "approve" | "reject";
      kind?: "bill" | "followup";
      id?: string;
      message?: string;
    };

    if (body.action === "configure") {
      if (body.chatId?.trim()) {
        await saveTelegramConfig({
          ...(body.botToken?.trim() ? { botToken: body.botToken.trim() } : {}),
          chatId: body.chatId.trim(),
        });
      }
      const status = await verifyAndDetectTelegram(body.botToken);
      if (status.error) {
        return NextResponse.json({ error: status.error, status }, { status: 400 });
      }
      await ensureTelegramPoller(forwardIncomingToAutopilot);
      return NextResponse.json({ ok: true, status });
    }

    if (body.action === "poll") {
      const res = await pollTelegramUpdates(forwardIncomingToAutopilot);
      await ensureTelegramPoller(forwardIncomingToAutopilot);
      const status = await getTelegramBotStatus();
      return NextResponse.json({ ok: true, ...res, status });
    }

    if (body.action === "test") {
      await ensureTelegramPoller(forwardIncomingToAutopilot);
      const sent = await sendTelegramApprovalRequest({
        kind: "bill",
        id: "test-preview",
        title: "🧪 Synapse Telegram Bot Test",
        lines: [
          "Bot approval flow is connected.",
          "Real bills & follow-up drafts will appear here with Approve / Reject buttons.",
        ],
      });
      if (!sent.ok) {
        return NextResponse.json(
          { error: sent.error || "Could not send test message." },
          { status: 400 }
        );
      }
      return NextResponse.json({ ok: true, messageId: sent.messageId });
    }

    if (body.action === "resolve") {
      if (!body.decision || !body.kind || !body.id) {
        return NextResponse.json(
          { error: "decision, kind, and id are required." },
          { status: 400 }
        );
      }
      const outcome = await resolveApprovalAction({
        action: body.decision,
        kind: body.kind,
        id: body.id,
      });
      if (!outcome.ok) {
        return NextResponse.json({ error: outcome.message }, { status: 404 });
      }
      return NextResponse.json(outcome);
    }

    if (body.action === "simulate-chat") {
      const msg = body.message?.trim();
      if (!msg) {
        return NextResponse.json(
          { error: "message is required." },
          { status: 400 }
        );
      }
      const outcome = await handleTelegramAutonomousMessage({
        externalId: `tg-sim-${Date.now()}`,
        from: "telegram:@synapse_user",
        subject: "Telegram Bot Chat",
        body: msg,
      });
      const sent = await sendTelegramText(outcome.replyText);
      return NextResponse.json({
        ok: true,
        ...outcome,
        telegramSent: sent.ok,
      });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Telegram action failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
