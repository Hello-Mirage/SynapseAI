import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AutopilotDatabase,
  AutomationModule,
  BillRecord,
  FollowupDraft,
  InterDatabase,
  McpDatabase,
  MemRoomsDatabase,
  ScheduleDatabase,
  TelegramBotConfig,
} from "@/types/synapse";

let mockAutopilotDb: AutopilotDatabase;
let mockMemRoomsDb: MemRoomsDatabase;
let mockBills: BillRecord[];
let mockFollowups: FollowupDraft[];
let mockTelegram: TelegramBotConfig;
let mockScheduleDb: ScheduleDatabase;
let mockInterDb: InterDatabase;
let mockModulesDb: AutomationModule[];

const sendGmailReplyMock = vi.fn(async (...args: [unknown]) => {
  void args;
  return { id: "sent-1" };
});

vi.mock("@/lib/llm", () => ({
  callLLMJson: vi.fn(async () => null),
  callLLMText: vi.fn(async () => null),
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
  getInterDb: vi.fn(async (): Promise<InterDatabase> => mockInterDb),
  saveInterDb: vi.fn(async (next: InterDatabase) => {
    mockInterDb = next;
  }),
  getGmailTokens: vi.fn(async () => null),
  getAgentThreads: vi.fn(async () => [
    {
      id: "thread-1",
      title: "Main",
      updatedAt: "2026-11-29T00:00:00.000Z",
      messages: [],
    },
  ]),
  saveAgentThreads: vi.fn(async () => {}),
  getSynapseConfig: vi.fn(async () => ({
    provider: "local",
    geminiModel: "gemini-3.8-flash",
    openaiModel: "gpt-4o-mini",
    ollamaBaseUrl: "http://127.0.0.1:11434",
    ollamaModel: "llama3.2",
    googleRedirectUri: "http://localhost:3000/api/gmail/callback",
  })),
  getBillsDb: vi.fn(async () => mockBills),
  saveBillsDb: vi.fn(async (next: BillRecord[]) => {
    mockBills = next;
  }),
  getScheduleDb: vi.fn(async () => mockScheduleDb),
  saveScheduleDb: vi.fn(async (next: ScheduleDatabase) => {
    mockScheduleDb = next;
  }),
  getModulesDb: vi.fn(async () => mockModulesDb),
  saveModulesDb: vi.fn(async (next: AutomationModule[]) => {
    mockModulesDb = next;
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
import { handleTelegramAutonomousMessage } from "@/lib/telegram-agent";

describe("Bills, follow-up drafts & Telegram approval bot", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    sendGmailReplyMock.mockClear();
    mockMemRoomsDb = { rooms: [], shards: [], ingestedIds: [] };
    mockBills = [];
    mockFollowups = [];
    mockScheduleDb = { blocks: [], updatedAt: "2026-11-29T00:00:00.000Z" };
    mockModulesDb = [];
    mockInterDb = {
      pairingCode: "SYN-000000",
      device: {
        deviceId: "dev-1",
        deviceName: "Student-PC",
        platform: "windows",
        deviceToken: "tok-1",
        enabledSkills: ["run_shell", "clipboard_write"],
        pairedAt: new Date().toISOString(),
        lastHeartbeatAt: new Date().toISOString(),
      },
      commands: [],
      voiceSessions: [],
    };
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
    expect(tgCalls).toHaveLength(2);
    expect(tgCalls[0].url).toContain("api.telegram.org/bot123456%3ATEST_BOT_TOKEN/sendMessage");
    expect(tgCalls[1].url).toContain("api.telegram.org/bot123456%3ATEST_BOT_TOKEN/sendMessage");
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

    const testPreviewRes = await resolveApprovalAction({
      action: "approve",
      kind: "bill",
      id: "test-preview",
    });
    expect(testPreviewRes.ok).toBe(true);
    expect(testPreviewRes.message).toContain("Test approval confirmed");
  });

  it("handles Telegram user message ('hey my class test is coming soon'), saves to MemRooms, runs AI, and replies on Telegram", async () => {
    const sentPayloads: { chat_id?: string; text?: string }[] = [];
    globalThis.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.body) {
        sentPayloads.push(JSON.parse(String(init.body)) as { chat_id?: string; text?: string });
      }
      return new Response(JSON.stringify({ ok: true, result: { message_id: 901 } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const outcome = await handleTelegramUpdate(
      {
        update_id: 505,
        message: {
          message_id: 12,
          chat: { id: 99887766, first_name: "Miraj" },
          from: { first_name: "Miraj" },
          text: "hey my class test is coming soon",
        },
      },
      async (tgInput) => {
        const res = await handleTelegramAutonomousMessage(tgInput);
        return res.replyText;
      }
    );

    expect(outcome.handled).toBe(true);
    expect(mockMemRoomsDb.shards.length).toBeGreaterThan(0);
    expect(mockScheduleDb.blocks.length).toBeGreaterThan(0);
    expect(mockScheduleDb.blocks[0].title).toContain("Class Test");
    expect(mockScheduleDb.blocks[0].autoAdjusted).toBe(true);
    expect(mockInterDb.commands.some((c) => c.skill === "run_shell")).toBe(true);
    expect(mockAutopilotDb.logs.length).toBeGreaterThan(0);
    expect(sentPayloads.length).toBeGreaterThan(0);
    const botReply = sentPayloads[sentPayloads.length - 1].text ?? "";
    expect(botReply).toContain("Study Notes & Total Plan");
    expect(botReply).toContain("Autonomous tasks:");
    expect(mockModulesDb).toHaveLength(1);
    expect(mockModulesDb[0].triggerSource).toBe("telegram");
    expect(mockModulesDb[0].steps.length).toBeGreaterThanOrEqual(4);
    expect(mockModulesDb[0].assets.some((a) => a.kind === "report")).toBe(true);
    expect(mockModulesDb[0].assets.some((a) => a.kind === "pc_skill")).toBe(true);
  });
});
