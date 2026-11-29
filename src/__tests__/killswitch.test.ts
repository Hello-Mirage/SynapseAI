import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AutopilotDatabase,
  AutomationModule,
  InterDatabase,
  McpDatabase,
  MemRoomsDatabase,
  TelegramBotConfig,
} from "@/types/synapse";

let mockAutopilotDb: AutopilotDatabase;
let mockMemRoomsDb: MemRoomsDatabase;
let mockInterDb: InterDatabase;
let mockTelegram: TelegramBotConfig;
let mockModulesDb: AutomationModule[];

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
  fetchUpcomingCalendarEvents: vi.fn(async () => []),
  syncCalendarToMemRooms: vi.fn(async () => ({
    fetched: 0,
    ingested: 0,
    skipped: 0,
  })),
}));

vi.mock("@/lib/gmail", () => ({
  fetchRecentGmailMessages: vi.fn(async () => []),
  sendGmailReply: vi.fn(),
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
  getInterDb: vi.fn(async () => mockInterDb),
  saveInterDb: vi.fn(async (next: InterDatabase) => {
    mockInterDb = next;
  }),
  getMcpDb: vi.fn(
    async (): Promise<McpDatabase> => ({
      servers: [],
    })
  ),
  getTelegramConfig: vi.fn(async () => mockTelegram),
  saveTelegramConfig: vi.fn(async (patch: Partial<TelegramBotConfig>) => {
    mockTelegram = { ...mockTelegram, ...patch };
    return mockTelegram;
  }),
  getModulesDb: vi.fn(async () => mockModulesDb),
  saveModulesDb: vi.fn(async (next: AutomationModule[]) => {
    mockModulesDb = next;
  }),
  getBillsDb: vi.fn(async () => []),
  saveBillsDb: vi.fn(),
  getFollowupsDb: vi.fn(async () => []),
  saveFollowupsDb: vi.fn(),
}));

import { runSynapseAgent } from "@/lib/agent";
import { processIncomingEvent } from "@/lib/autopilot";
import {
  disengageKillSwitch,
  engageKillSwitch,
  isKillSwitchEngaged,
} from "@/lib/killswitch";
import { handleTelegramUpdate, sendTelegramEventStartNotice } from "@/lib/telegram";

describe("Emergency Kill Switch", () => {
  beforeEach(() => {
    (globalThis as Record<string, unknown>).__synapseKillSwitch = false;
    mockAutopilotDb = {
      enabled: true,
      killSwitch: false,
      pollIntervalSec: 60,
      gmailQuery: "newer_than:3d",
      webhookSecret: "secret",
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
    mockMemRoomsDb = {
      rooms: [],
      shards: [],
      ingestedIds: [],
    };
    mockInterDb = {
      pairingCode: "SYN-000000",
      device: null,
      commands: [
        {
          id: "cmd-1",
          skill: "run_shell",
          args: { command: "echo hi" },
          requestedBy: "agent",
          status: "queued",
          createdAt: "2026-11-29T00:00:00.000Z",
        },
        {
          id: "cmd-2",
          skill: "open_app",
          args: { target: "notepad" },
          requestedBy: "agent",
          status: "running",
          createdAt: "2026-11-29T00:00:00.000Z",
        },
      ],
      voiceSessions: [],
    };
    mockTelegram = {
      botToken: "test-token",
      chatId: "999111",
      lastUpdateId: 0,
    };
    mockModulesDb = [];
  });

  afterEach(() => {
    (globalThis as Record<string, unknown>).__synapseKillSwitch = false;
    vi.restoreAllMocks();
  });

  it("halts autopilot, rejects queued/running PC commands, and blocks agent & incoming events until resumed", async () => {
    await engageKillSwitch("Triggered from Website");

    expect(await isKillSwitchEngaged()).toBe(true);
    expect(mockAutopilotDb.enabled).toBe(false);
    expect(mockAutopilotDb.killSwitch).toBe(true);
    expect(mockInterDb.commands.every((c) => c.status === "rejected")).toBe(
      true
    );
    expect(
      mockAutopilotDb.logs.some((l) =>
        l.eventTitle.includes("Emergency Kill Switch")
      )
    ).toBe(true);

    const agentRes = await runSynapseAgent("Open my notes");
    expect(agentRes.reply).toContain("Emergency Kill Switch is active");

    const eventRes = await processIncomingEvent({
      triggerSource: "webhook",
      from: "webhook@test.local",
      subject: "New invoice",
      body: "Please process",
    });
    expect(eventRes.status).toBe("skipped");
    expect(eventRes.summary).toContain("Kill Switch");

    await disengageKillSwitch();
    expect(await isKillSwitchEngaged()).toBe(false);
    expect(mockAutopilotDb.killSwitch).toBe(false);

    const resumedAgentRes = await runSynapseAgent("Hello Synapse");
    expect(resumedAgentRes.reply).not.toContain("Emergency Kill Switch is active");
  });

  it("sends Telegram event-start notice with inline Kill Switch button and responds to kill callback & /kill /resume commands", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () =>
        new Response(JSON.stringify({ ok: true, result: { message_id: 42 } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );

    await sendTelegramEventStartNotice({
      title: "Calendar Conflict Check",
      source: "Autopilot",
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, init] = fetchSpy.mock.calls[0];
    const body = JSON.parse(String(init?.body)) as {
      text: string;
      reply_markup?: { inline_keyboard: { text: string; callback_data: string }[][] };
    };
    expect(body.text).toContain("Calendar Conflict Check");
    expect(body.reply_markup?.inline_keyboard[0][0].callback_data).toBe(
      "kill:agent:now"
    );

    const cbOutcome = await handleTelegramUpdate({
      update_id: 10,
      callback_query: {
        id: "cb-kill-1",
        data: "kill:agent:now",
        message: { chat: { id: 999111 }, message_id: 42 },
      },
    });
    expect(cbOutcome.handled).toBe(true);
    expect(await isKillSwitchEngaged()).toBe(true);

    const resumeOutcome = await handleTelegramUpdate({
      update_id: 11,
      message: {
        message_id: 43,
        chat: { id: 999111 },
        text: "/resume",
      },
    });
    expect(resumeOutcome.handled).toBe(true);
    expect(await isKillSwitchEngaged()).toBe(false);

    const slashKillOutcome = await handleTelegramUpdate({
      update_id: 12,
      message: {
        message_id: 44,
        chat: { id: 999111 },
        text: "/kill",
      },
    });
    expect(slashKillOutcome.handled).toBe(true);
    expect(await isKillSwitchEngaged()).toBe(true);
  });
});
