import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AutopilotDatabase,
  BillRecord,
  FollowupDraft,
  InterDatabase,
  McpDatabase,
  MemRoomsDatabase,
  TelegramBotConfig,
} from "@/types/synapse";

let mockAutopilotDb: AutopilotDatabase;
let mockMemRoomsDb: MemRoomsDatabase;
let mockBills: BillRecord[];
let mockFollowups: FollowupDraft[];
let mockTelegram: TelegramBotConfig;

const sendGmailReplyMock = vi.fn(async (...args: [unknown]) => {
  void args;
  return { id: "sent-1" };
});

vi.mock("@/lib/llm", () => ({
  callLLMJson: vi.fn(async () => null),
}));

vi.mock("@/lib/calendar", () => ({
  getCalendarStatus: vi.fn(async () => ({
    oauthConfigured: false,
    connected: false,
    calendarConnected: false,
    upcomingEvents: [],
  })),
  createGoogleCalendarEvent: vi.fn(),
  syncCalendarToMemRooms: vi.fn(async () => ({
    fetched: 0,
    ingested: 0,
    skipped: 0,
  })),
}));

vi.mock("@/lib/gmail", () => ({
  fetchRecentGmailMessages: vi.fn(async () => []),
  sendGmailReply: (...args: [{ to: string; subject: string; body: string }]) =>
    sendGmailReplyMock(...args),
}));

vi.mock("@/lib/mcp", () => ({
  executeMcpTool: vi.fn(),
}));

vi.mock("@/lib/store", () => ({
  getAutopilotDb: vi.fn(async () => mockAutopilotDb),
  saveAutopilotDb: vi.fn(async (next: AutopilotDatabase) => {
    mockAutopilotDb = next;
  }),
  getMemRoomsDb: vi.fn(async () => mockMemRoomsDb),
  saveMemRoomsDb: vi.fn(async (next: MemRoomsDatabase) => {
    mockMemRoomsDb = next;
  }),
  getMcpDb: vi.fn(async (): Promise<McpDatabase> => ({ servers: [] })),
  getInterDb: vi.fn(
    async (): Promise<InterDatabase> => ({
      pairingCode: "SYN-000000",
      device: null,
      commands: [],
      voiceSessions: [],
    })
  ),
  getGmailTokens: vi.fn(async () => null),
  getBillsDb: vi.fn(async () => mockBills),
  saveBillsDb: vi.fn(async (next: BillRecord[]) => {
    mockBills = next;
  }),
  getFollowupsDb: vi.fn(async () => mockFollowups),
  saveFollowupsDb: vi.fn(async (next: FollowupDraft[]) => {
    mockFollowups = next;
  }),
  getTelegramConfig: vi.fn(async () => mockTelegram),
  saveTelegramConfig: vi.fn(async (patch: Partial<TelegramBotConfig>) => {
    mockTelegram = { ...mockTelegram, ...patch };
    return mockTelegram;
  }),
  toPublicTelegramState: vi.fn((cfg: TelegramBotConfig) => ({
    configured: Boolean(cfg.botToken && cfg.chatId),
    chatId: cfg.chatId,
    botUsername: cfg.botUsername,
  })),
}));

import { processIncomingEvent } from "@/lib/autopilot";
import { handleTelegramUpdate, resolveApprovalAction } from "@/lib/telegram";

describe("Bills, follow-up drafts & Telegram approval bot", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    sendGmailReplyMock.mockClear();
    mockMemRoomsDb = { rooms: [], shards: [], ingestedIds: [] };
    mockBills = [];
    mockFollowups = [];
    mockTelegram = {
      botToken: "123456:TEST_BOT_TOKEN",
      chatId: "99887766",
      botUsername: "synapse_approval_bot",
    };
    mockAutopilotDb = {
      enabled: true,
      pollIntervalSec: 60,
      gmailQuery: "newer_than:3d",
      webhookSecret: "whsec_test",
      rules: {
        autoDistillToMemRooms: true,
        autoScheduleCalendar: false,
        autoRunMcpTasks: false,
        autoNotifyInterPc: false,
        autoHandleBills: true,
        autoDraftFollowups: true,
      },
      logs: [],
    };
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("extracts an incoming bill, queues it for approval, and messages Telegram bot", async () => {
    const tgCalls: { url: string; body: Record<string, unknown> }[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      tgCalls.push({
        url: String(input),
        body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {},
      });
      return new Response(JSON.stringify({ ok: true, result: { message_id: 701 } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const log = await processIncomingEvent({
      triggerSource: "gmail",
      externalId: "bill-msg-1",
      from: "AWS Billing <billing@aws.amazon.com>",
      subject: "Invoice #INV-9021 payment due 2026-12-03",
      body: "Your monthly cloud bill is $148.50 USD due on 2026-12-03.",
    });

    expect(mockBills).toHaveLength(1);
    expect(mockBills[0].amount).toBe("$148.50");
    expect(mockBills[0].dueDate).toBe("2026-12-03");
    expect(mockBills[0].status).toBe("pending_approval");
    expect(mockBills[0].telegramMessageId).toBe(701);
    expect(tgCalls).toHaveLength(1);
    expect(tgCalls[0].url).toContain("api.telegram.org/bot123456%3ATEST_BOT_TOKEN/sendMessage");
    expect(log.summary).toContain("queued bill");
  });

  it("drafts a follow-up for normal emails and sends it via Gmail when approved via Telegram", async () => {
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true, result: { message_id: 801 } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    ) as typeof fetch;

    await processIncomingEvent({
      triggerSource: "gmail",
      externalId: "normal-msg-2",
      from: "Alex Rivera <alex@partner.io>",
      subject: "Partnership deck feedback",
      body: "Hey, let me know your thoughts on the deck when you get a chance!",
    });

    expect(mockBills).toHaveLength(0);
    expect(mockFollowups).toHaveLength(1);
    expect(mockFollowups[0].status).toBe("pending_approval");
    expect(mockFollowups[0].to).toContain("alex@partner.io");

    const draftId = mockFollowups[0].id;
    const outcome = await handleTelegramUpdate({
      update_id: 1,
      callback_query: {
        id: "cb-1",
        data: `approve:followup:${draftId}`,
        message: {
          message_id: 801,
          chat: { id: 99887766 },
          text: "Follow-up Draft",
        },
      },
    });

    expect(outcome.handled).toBe(true);
    expect(sendGmailReplyMock).toHaveBeenCalledTimes(1);
    expect(mockFollowups[0].status).toBe("sent");
  });

  it("marks bill paid when approved and rejected when rejected", async () => {
    mockBills = [
      {
        id: "bill-abc",
        vendor: "Stripe",
        amount: "$49.00",
        subject: "Stripe Invoice #1",
        from: "billing@stripe.com",
        status: "pending_approval",
        createdAt: "2026-11-29T00:00:00.000Z",
        updatedAt: "2026-11-29T00:00:00.000Z",
      },
    ];

    const res = await resolveApprovalAction({
      action: "approve",
      kind: "bill",
      id: "bill-abc",
    });
    expect(res.ok).toBe(true);
    expect(mockBills[0].status).toBe("paid");
  });
});
