import { sendGmailReply } from "@/lib/gmail";
import {
  disengageKillSwitch,
  engageKillSwitch,
  isKillSwitchEngaged,
} from "@/lib/killswitch";
import { distillEmailToMemRooms } from "@/lib/memrooms";
import {
  getBillsDb,
  getFollowupsDb,
  getTelegramConfig,
  saveBillsDb,
  saveFollowupsDb,
  saveTelegramConfig,
  toPublicTelegramState,
} from "@/lib/store";
import { TelegramPublicState } from "@/types/synapse";

export interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number; username?: string; first_name?: string };
    from?: { username?: string; first_name?: string };
    text?: string;
  };
  callback_query?: {
    id: string;
    from?: { username?: string; first_name?: string };
    message?: {
      message_id: number;
      chat: { id: number };
      text?: string;
    };
    data?: string;
  };
}

async function telegramApi<T = unknown>(
  botToken: string,
  method: string,
  payload?: Record<string, unknown>
): Promise<{ ok: boolean; result?: T; description?: string }> {
  const url = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/${method}`;
  const res = await fetch(url, {
    method: payload ? "POST" : "GET",
    headers: payload ? { "Content-Type": "application/json" } : undefined,
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(12000),
  });
  const data = (await res.json()) as {
    ok: boolean;
    result?: T;
    description?: string;
  };
  return data;
}

export async function getTelegramBotStatus(): Promise<TelegramPublicState> {
  const cfg = await getTelegramConfig();
  return toPublicTelegramState(cfg);
}

export async function verifyAndDetectTelegram(
  tokenOverride?: string
): Promise<TelegramPublicState & { error?: string }> {
  const cfg = await getTelegramConfig();
  const botToken = (tokenOverride ?? cfg.botToken).trim();
  if (!botToken) {
    return { configured: false, chatId: cfg.chatId, error: "Bot token is empty." };
  }

  const me = await telegramApi<{ username?: string }>(botToken, "getMe");
  if (!me.ok) {
    return {
      configured: false,
      chatId: cfg.chatId,
      error: me.description || "Invalid Telegram bot token.",
    };
  }

  let detectedChatId = cfg.chatId;
  const updatesRes = await telegramApi<TelegramUpdate[]>(botToken, "getUpdates", {
    limit: 20,
    timeout: 0,
  });

  if (updatesRes.ok && Array.isArray(updatesRes.result)) {
    for (const upd of updatesRes.result) {
      const cid =
        upd.message?.chat?.id ?? upd.callback_query?.message?.chat?.id;
      if (cid) {
        detectedChatId = String(cid);
      }
    }
  }

  const saved = await saveTelegramConfig({
    botToken,
    chatId: detectedChatId,
    botUsername: me.result?.username,
  });

  return toPublicTelegramState(saved);
}

export async function sendTelegramText(
  text: string,
  replyMarkup?: Record<string, unknown>
): Promise<{ ok: boolean; messageId?: number; error?: string }> {
  const cfg = await getTelegramConfig();
  if (!cfg.botToken || !cfg.chatId) {
    return { ok: false, error: "Telegram bot token or chat ID not configured." };
  }

  const res = await telegramApi<{ message_id: number }>(
    cfg.botToken,
    "sendMessage",
    {
      chat_id: cfg.chatId,
      text,
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    }
  );

  if (!res.ok) {
    return { ok: false, error: res.description || "Telegram sendMessage failed." };
  }
  return { ok: true, messageId: res.result?.message_id };
}

export async function sendTelegramApprovalRequest(input: {
  kind: "bill" | "followup";
  id: string;
  title: string;
  lines: string[];
}): Promise<{ ok: boolean; messageId?: number; error?: string }> {
  const approveLabel =
    input.kind === "bill" ? "✅ Approve & Pay" : "✅ Approve & Send";
  const text = [input.title, "", ...input.lines].join("\n");

  return sendTelegramText(text, {
    inline_keyboard: [
      [
        {
          text: approveLabel,
          callback_data: `approve:${input.kind}:${input.id}`,
        },
        {
          text: "❌ Reject",
          callback_data: `reject:${input.kind}:${input.id}`,
        },
      ],
      [
        {
          text: "🛑 Kill Switch (Stop Agent)",
          callback_data: "kill:agent:now",
        },
      ],
    ],
  });
}

/** Send an immediate Telegram alert when an autonomous event starts, with an inline Kill Switch button. */
export async function sendTelegramEventStartNotice(input: {
  title: string;
  source: string;
}): Promise<void> {
  await sendTelegramText(
    `⚡ Event started (${input.source}): ${input.title}\nTap below anytime to stop all automation.`,
    {
      inline_keyboard: [
        [
          {
            text: "🛑 Kill Switch (Stop Now)",
            callback_data: "kill:agent:now",
          },
        ],
      ],
    }
  ).catch(() => {});
}

export async function resolveApprovalAction(input: {
  action: "approve" | "reject";
  kind: "bill" | "followup";
  id: string;
}): Promise<{ ok: boolean; message: string }> {
  const now = new Date().toISOString();

  if (input.id === "test-preview") {
    return {
      ok: true,
      message:
        input.action === "approve"
          ? "Test approval confirmed! Ready for real bills & follow-ups."
          : "Test approval dismissed.",
    };
  }

  if (input.kind === "bill") {
    const bills = await getBillsDb();
    const idx = bills.findIndex((b) => b.id === input.id);
    if (idx === -1) {
      return { ok: false, message: "Bill record not found." };
    }
    const target = bills[idx];
    target.status = input.action === "approve" ? "paid" : "rejected";
    target.updatedAt = now;
    bills[idx] = target;
    await saveBillsDb(bills);

    await distillEmailToMemRooms({
      channel: "manual",
      externalId: `bill-res-${target.id}-${target.status}`,
      from: "Synapse Finance",
      subject: `Bill ${target.status}: ${target.vendor}`,
      body: `Bill from ${target.vendor} (${target.amount ?? "unknown amount"}) was ${target.status}.`,
      receivedAt: now,
    }).catch(() => {});

    return {
      ok: true,
      message:
        input.action === "approve"
          ? `Approved & marked paid: ${target.vendor}${target.amount ? ` (${target.amount})` : ""}`
          : `Rejected bill from ${target.vendor}`,
    };
  }

  const followups = await getFollowupsDb();
  const idx = followups.findIndex((f) => f.id === input.id);
  if (idx === -1) {
    return { ok: false, message: "Follow-up draft not found." };
  }
  const draft = followups[idx];

  if (input.action === "reject") {
    draft.status = "rejected";
    draft.updatedAt = now;
    followups[idx] = draft;
    await saveFollowupsDb(followups);
    return { ok: true, message: `Dismissed follow-up to ${draft.to}` };
  }

  try {
    await sendGmailReply({
      to: draft.to,
      subject: draft.subject,
      body: draft.draftBody,
    });
    draft.status = "sent";
    draft.note = "Sent via Gmail";
  } catch (err) {
    draft.status = "approved";
    draft.note =
      err instanceof Error
        ? `Approved (Gmail send skipped: ${err.message})`
        : "Approved (ready to send)";
  }

  draft.updatedAt = now;
  followups[idx] = draft;
  await saveFollowupsDb(followups);

  return {
    ok: true,
    message:
      draft.status === "sent"
        ? `Sent follow-up email to ${draft.to}`
        : `${draft.note} for ${draft.to}`,
  };
}

export async function handleTelegramUpdate(
  update: TelegramUpdate,
  onIncomingText?: (input: {
    externalId: string;
    from: string;
    subject: string;
    body: string;
  }) => Promise<string>
): Promise<{ handled: boolean; note?: string }> {
  const cfg = await getTelegramConfig();

  if (update.callback_query?.data) {
    const [action, kind, id] = update.callback_query.data.split(":");

    if (action === "kill") {
      await engageKillSwitch("Stopped via Telegram inline Kill Switch.");
      if (cfg.botToken) {
        await telegramApi(cfg.botToken, "answerCallbackQuery", {
          callback_query_id: update.callback_query.id,
          text: "🛑 Kill Switch engaged! All automation stopped.",
        });
        const msg = update.callback_query.message;
        if (msg?.chat?.id && msg?.message_id) {
          await telegramApi(cfg.botToken, "editMessageText", {
            chat_id: msg.chat.id,
            message_id: msg.message_id,
            text: `${msg.text ?? ""}\n\n🛑 KILL SWITCH ENGAGED — Automation stopped. Send /resume to re-enable.`,
          });
        }
      }
      return { handled: true, note: "Kill switch engaged via Telegram." };
    }

    if (
      (action === "approve" || action === "reject") &&
      (kind === "bill" || kind === "followup") &&
      id
    ) {
      const outcome = await resolveApprovalAction({ action, kind, id });
      if (cfg.botToken) {
        await telegramApi(cfg.botToken, "answerCallbackQuery", {
          callback_query_id: update.callback_query.id,
          text: outcome.message.slice(0, 180),
        });
        const msg = update.callback_query.message;
        if (msg?.chat?.id && msg?.message_id) {
          const prefix = action === "approve" ? "✅ APPROVED" : "❌ REJECTED";
          await telegramApi(cfg.botToken, "editMessageText", {
            chat_id: msg.chat.id,
            message_id: msg.message_id,
            text: `${msg.text ?? ""}\n\n${prefix}: ${outcome.message}`,
          });
        }
      }
      return { handled: true, note: outcome.message };
    }
  }

  const message = update.message;
  if (!message?.chat?.id) {
    return { handled: false };
  }

  const chatIdStr = String(message.chat.id);
  if (!cfg.chatId) {
    await saveTelegramConfig({ chatId: chatIdStr });
  }

  const text = (message.text ?? "").trim();
  if (!text) return { handled: false };

  if (text === "/kill" || text === "/stop") {
    await engageKillSwitch("Stopped via Telegram /kill command.");
    if (cfg.botToken) {
      await telegramApi(cfg.botToken, "sendMessage", {
        chat_id: chatIdStr,
        text: "🛑 KILL SWITCH ENGAGED — All Synapse automations, Autopilot, and queued PC tasks have been stopped.\nSend /resume when you want to turn Synapse back on.",
      });
    }
    return { handled: true, note: "Kill switch engaged via Telegram /kill." };
  }

  if (text === "/resume") {
    await disengageKillSwitch();
    if (cfg.botToken) {
      await telegramApi(cfg.botToken, "sendMessage", {
        chat_id: chatIdStr,
        text: "✅ Synapse resumed — Kill Switch cleared.",
      });
    }
    return { handled: true, note: "Kill switch disengaged via Telegram /resume." };
  }

  if (text === "/start" || text === "/status") {
    const [bills, followups, killed] = await Promise.all([
      getBillsDb(),
      getFollowupsDb(),
      isKillSwitchEngaged(),
    ]);
    const pendingBills = bills.filter((b) => b.status === "pending_approval").length;
    const pendingDrafts = followups.filter(
      (f) => f.status === "pending_approval"
    ).length;

    if (cfg.botToken) {
      await telegramApi(cfg.botToken, "sendMessage", {
        chat_id: chatIdStr,
        text: [
          "Synapse Approval & Control Bot connected.",
          `Status: ${killed ? "🛑 STOPPED (Kill Switch active)" : "🟢 Active"}`,
          `Chat ID: ${chatIdStr}`,
          `Pending bills: ${pendingBills}`,
          `Pending follow-ups: ${pendingDrafts}`,
          "",
          "Commands: /kill (stop everything), /resume (re-enable), or send any message/task.",
        ].join("\n"),
      });
    }
    return { handled: true, note: `Replied to ${text} for chat ${chatIdStr}` };
  }

  if (onIncomingText) {
    if (await isKillSwitchEngaged()) {
      if (cfg.botToken) {
        await telegramApi(cfg.botToken, "sendMessage", {
          chat_id: chatIdStr,
          text: "🛑 Synapse Kill Switch is active. Send /resume to re-enable.",
        });
      }
      return { handled: true, note: "Ignored message while kill switch active." };
    }
    const sender =
      message.from?.username
        ? `telegram:@${message.from.username}`
        : `telegram:${message.from?.first_name || chatIdStr}`;
    const replySummary = await onIncomingText({
      externalId: `tg-${update.update_id}`,
      from: sender,
      subject: "Telegram Bot Message",
      body: text,
    });
    if (cfg.botToken) {
      await telegramApi(cfg.botToken, "sendMessage", {
        chat_id: chatIdStr,
        text: replySummary,
      });
    }
    return { handled: true, note: replySummary };
  }

  return { handled: false };
}

export async function pollTelegramUpdates(
  onIncomingText?: (input: {
    externalId: string;
    from: string;
    subject: string;
    body: string;
  }) => Promise<string>
): Promise<{ processed: number; chatId: string }> {
  const cfg = await getTelegramConfig();
  if (!cfg.botToken) {
    return { processed: 0, chatId: cfg.chatId };
  }

  const offset = typeof cfg.lastUpdateId === "number" ? cfg.lastUpdateId + 1 : undefined;
  const res = await telegramApi<TelegramUpdate[]>(cfg.botToken, "getUpdates", {
    ...(offset !== undefined ? { offset } : {}),
    limit: 25,
    timeout: 0,
  });

  if (!res.ok || !Array.isArray(res.result) || res.result.length === 0) {
    return { processed: 0, chatId: cfg.chatId };
  }

  let maxUpdateId = cfg.lastUpdateId ?? 0;
  let processed = 0;

  for (const upd of res.result) {
    if (upd.update_id > maxUpdateId) maxUpdateId = upd.update_id;
    const outcome = await handleTelegramUpdate(upd, onIncomingText);
    if (outcome.handled) processed += 1;
  }

  const refreshed = await getTelegramConfig();
  await saveTelegramConfig({
    lastUpdateId: maxUpdateId,
    chatId: refreshed.chatId,
  });

  return { processed, chatId: refreshed.chatId };
}

const tgGlobal = globalThis as typeof globalThis & {
  __synapseTelegramTimer?: ReturnType<typeof setInterval>;
  __synapseTelegramPolling?: boolean;
};

/** Keep a lightweight 2.5s poller running while Telegram is configured so inline buttons answer promptly on localhost. */
export async function ensureTelegramPoller(
  onIncomingText?: (input: {
    externalId: string;
    from: string;
    subject: string;
    body: string;
  }) => Promise<string>
): Promise<void> {
  const cfg = await getTelegramConfig();
  if (!cfg.botToken || !cfg.chatId) {
    if (tgGlobal.__synapseTelegramTimer) {
      clearInterval(tgGlobal.__synapseTelegramTimer);
      tgGlobal.__synapseTelegramTimer = undefined;
    }
    return;
  }

  if (tgGlobal.__synapseTelegramTimer) return;

  tgGlobal.__synapseTelegramTimer = setInterval(() => {
    if (tgGlobal.__synapseTelegramPolling) return;
    tgGlobal.__synapseTelegramPolling = true;
    void pollTelegramUpdates(onIncomingText)
      .catch(() => {})
      .finally(() => {
        tgGlobal.__synapseTelegramPolling = false;
      });
  }, 2500);
}
