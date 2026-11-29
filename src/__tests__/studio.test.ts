import { rm } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AutopilotDatabase,
  AutomationModule,
  McpDatabase,
  MemRoomsDatabase,
} from "@/types/synapse";

let mockAutopilotDb: AutopilotDatabase;
let mockMemRoomsDb: MemRoomsDatabase;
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
  syncCalendarToMemRooms: vi.fn(async () => ({
    fetched: 0,
    ingested: 0,
    skipped: 0,
    touchedRooms: [],
    createdShards: [],
  })),
}));

vi.mock("@/lib/gmail", () => ({
  fetchRecentGmailMessages: vi.fn(async () => []),
  sendGmailReply: vi.fn(),
}));

vi.mock("@/lib/mcp", () => ({
  executeMcpTool: vi.fn(),
}));

vi.mock("@/lib/telegram", () => ({
  sendTelegramEventStartNotice: vi.fn(async () => {}),
  ensureTelegramPoller: vi.fn(async () => {}),
  getTelegramBotStatus: vi.fn(async () => ({
    configured: false,
    chatId: "",
  })),
  pollTelegramUpdates: vi.fn(async () => ({ processed: 0 })),
  sendTelegramApprovalRequest: vi.fn(async () => null),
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
  getModulesDb: vi.fn(async () => mockModulesDb),
  saveModulesDb: vi.fn(async (next: AutomationModule[]) => {
    mockModulesDb = next;
  }),
  getMcpDb: vi.fn(async (): Promise<McpDatabase> => ({ servers: [] })),
  getGmailTokens: vi.fn(async () => null),
  getBillsDb: vi.fn(async () => []),
  saveBillsDb: vi.fn(),
  getFollowupsDb: vi.fn(async () => []),
  saveFollowupsDb: vi.fn(),
  getInterDb: vi.fn(async () => ({
    pairingCode: "SYN-000000",
    device: null,
    commands: [],
    voiceSessions: [],
  })),
  saveInterDb: vi.fn(),
}));

import { runAutopilotTick } from "@/lib/autopilot";
import { buildSimplePdfBuffer, runBigStudioAutomation } from "@/lib/studio";

describe("Big Studio Automation & 24/7 Activity Feed", () => {
  const createdRunIds: string[] = [];

  beforeEach(() => {
    (globalThis as Record<string, unknown>).__synapseKillSwitch = false;
    (globalThis as Record<string, unknown>).__synapseAutopilotTicking = false;
    mockAutopilotDb = {
      enabled: true,
      killSwitch: false,
      pollIntervalSec: 60,
      gmailQuery: "newer_than:3d",
      webhookSecret: "sec",
      rules: {
        autoDistillToMemRooms: true,
        autoScheduleCalendar: false,
        autoRunMcpTasks: false,
        autoNotifyInterPc: false,
        autoHandleBills: true,
        autoDraftFollowups: true,
      },
      logs: [],
      activityFeed: [],
    };
    mockMemRoomsDb = { rooms: [], shards: [], ingestedIds: [] };
    mockModulesDb = [];
  });

  afterEach(async () => {
    for (const runId of createdRunIds.splice(0)) {
      await rm(path.join(process.cwd(), ".synapse-data", "artifacts", runId), {
        recursive: true,
        force: true,
      }).catch(() => {});
    }
  });

  it("builds a valid PDF 1.4 buffer", () => {
    const pdf = buildSimplePdfBuffer("Test Briefing", "Line one\nLine two");
    const str = pdf.toString("utf8");
    expect(str.startsWith("%PDF-1.4")).toBe(true);
    expect(str.trimEnd().endsWith("%%EOF")).toBe(true);
  });

  it("declutters inbox, distills to MemRooms, generates Notes/PDF/NotebookLM/Video, and saves to Modules", async () => {
    const mod = await runBigStudioAutomation({
      topic: "Distributed Systems Prep",
      sourceLabel: "sandbox",
      emails: [
        {
          id: "e1",
          from: "prof@uni.edu",
          subject: "Midterm Exam Schedule",
          body: "Distributed Systems midterm is on 2026-12-04 at 10am.",
        },
        {
          id: "e2",
          from: "promo@deals.example",
          subject: "70% OFF Flash Sale Newsletter",
          body: "Unsubscribe anytime. Limited time promotional offer.",
        },
      ],
    });

    const pdfAsset = mod.assets.find((a) => a.kind === "pdf");
    if (pdfAsset?.url) {
      const match = pdfAsset.url.match(/runId=([^&]+)/);
      if (match) createdRunIds.push(decodeURIComponent(match[1]));
    }

    expect(mod.status).toBe("completed");
    expect(mockModulesDb).toHaveLength(1);
    expect(mod.assets.some((a) => a.kind === "email_declutter")).toBe(true);
    expect(mod.assets.some((a) => a.kind === "note")).toBe(true);
    expect(mod.assets.some((a) => a.kind === "pdf" && Boolean(a.url))).toBe(true);
    expect(mod.assets.some((a) => a.kind === "notebooklm" && Boolean(a.url))).toBe(true);
    expect(mod.assets.some((a) => a.kind === "video" && Boolean(a.url))).toBe(true);
    expect(mockMemRoomsDb.shards.length).toBeGreaterThan(0);
  });

  it("records what 24/7 Autopilot is doing vs skipping in activityFeed", async () => {
    await runAutopilotTick();
    expect((mockAutopilotDb.activityFeed ?? []).length).toBeGreaterThanOrEqual(2);
    expect(
      mockAutopilotDb.activityFeed?.some((a) => a.outcome === "skipped")
    ).toBe(true);
  });
});
