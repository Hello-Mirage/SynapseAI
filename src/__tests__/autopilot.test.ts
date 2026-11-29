import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AutopilotDatabase,
  InterDatabase,
  McpDatabase,
  MemRoomsDatabase,
} from "@/types/synapse";

let mockAutopilotDb: AutopilotDatabase;
let mockMemRoomsDb: MemRoomsDatabase;
let mockCalendarConnected = false;
const createCalendarMock = vi.fn(async (input: { summary: string; startIso: string }) => ({
  id: "cal-ev-1",
  summary: input.summary,
  start: input.startIso,
  end: input.startIso,
  htmlLink: "https://calendar.google.com/event?eid=1",
}));

vi.mock("@/lib/llm", () => ({
  callLLMJson: vi.fn(async () => null),
}));

vi.mock("@/lib/calendar", () => ({
  getCalendarStatus: vi.fn(async () => ({
    oauthConfigured: false,
    connected: mockCalendarConnected,
    calendarConnected: mockCalendarConnected,
    upcomingEvents: [],
  })),
  createGoogleCalendarEvent: (...args: [{ summary: string; startIso: string }]) =>
    createCalendarMock(...args),
  syncCalendarToMemRooms: vi.fn(async () => ({
    fetched: 0,
    ingested: 0,
    skipped: 0,
  })),
}));

vi.mock("@/lib/gmail", () => ({
  fetchRecentGmailMessages: vi.fn(async () => []),
}));

vi.mock("@/lib/mcp", () => ({
  executeMcpTool: vi.fn(async () => ({
    serverName: "mock",
    toolName: "mock_tool",
    output: "ok",
    ok: true,
  })),
}));

vi.mock("@/lib/store", () => ({
  getAutopilotDb: vi.fn(async () => mockAutopilotDb),
  saveAutopilotDb: vi.fn(async (next: AutopilotDatabase) => {
    mockAutopilotDb = next;
  }),
  getBillsDb: vi.fn(async () => []),
  saveBillsDb: vi.fn(async () => {}),
  getFollowupsDb: vi.fn(async () => []),
  saveFollowupsDb: vi.fn(async () => {}),
  getScheduleDb: vi.fn(async () => ({ blocks: [], updatedAt: "" })),
  saveScheduleDb: vi.fn(async () => {}),
  getModulesDb: vi.fn(async () => []),
  saveModulesDb: vi.fn(async () => {}),
  getTelegramConfig: vi.fn(async () => ({
    botToken: "",
    chatId: "",
  })),
  saveTelegramConfig: vi.fn(async () => ({
    botToken: "",
    chatId: "",
  })),
  toPublicTelegramState: vi.fn(() => ({
    configured: false,
    chatId: "",
  })),
  getMemRoomsDb: vi.fn(async () => mockMemRoomsDb),
  saveMemRoomsDb: vi.fn(async (next: MemRoomsDatabase) => {
    mockMemRoomsDb = next;
  }),
  getMcpDb: vi.fn(
    async (): Promise<McpDatabase> => ({
      servers: [],
    })
  ),
  getInterDb: vi.fn(
    async (): Promise<InterDatabase> => ({
      pairingCode: "SYN-000000",
      device: null,
      commands: [],
      voiceSessions: [],
    })
  ),
  getGmailTokens: vi.fn(async () => null),
}));

import { processIncomingEvent } from "@/lib/autopilot";

describe("Autopilot event processing", () => {
  beforeEach(() => {
    mockCalendarConnected = false;
    createCalendarMock.mockClear();
    mockMemRoomsDb = { rooms: [], shards: [], ingestedIds: [] };
    mockAutopilotDb = {
      enabled: true,
      pollIntervalSec: 60,
      gmailQuery: "newer_than:2d",
      webhookSecret: "whsec_test_123",
      rules: {
        autoDistillToMemRooms: true,
        autoScheduleCalendar: true,
        autoRunMcpTasks: false,
        autoNotifyInterPc: false,
        autoHandleBills: false,
        autoDraftFollowups: false,
      },
      logs: [],
    };
  });

  it("distills event into MemRooms and skips calendar when disconnected", async () => {
    const log = await processIncomingEvent({
      triggerSource: "webhook",
      externalId: "wh-1",
      from: "whatsapp:+15550101234",
      subject: "Q4 Review Meeting",
      body: "Reminder: Q4 design sync tomorrow at 3:00 pm with Alex.",
    });

    expect(log.triggerSource).toBe("webhook");
    expect(log.distilledShardsCount).toBeGreaterThan(0);
    expect(log.calendarActions).toHaveLength(1);
    expect(log.calendarActions[0].status).toContain("skipped");
    expect(createCalendarMock).not.toHaveBeenCalled();
    expect(mockAutopilotDb.logs).toHaveLength(1);
  });

  it("auto-schedules Google Calendar event when Calendar is connected", async () => {
    mockCalendarConnected = true;

    const log = await processIncomingEvent({
      triggerSource: "gmail",
      externalId: "gm-9",
      from: "alex@company.com",
      subject: "Architecture Sync",
      body: "Scheduled architecture call on 2026-12-12 14:30.",
    });

    expect(createCalendarMock).toHaveBeenCalledTimes(1);
    expect(log.calendarActions[0].status).toBe("created");
    expect(log.status).toBe("completed");
  });
});
