import { beforeEach, describe, expect, it, vi } from "vitest";
import type { InterDatabase, McpDatabase, MemRoomsDatabase } from "@/types/synapse";

let mockInterDb: InterDatabase;
let mockMemRoomsDb: MemRoomsDatabase;

const callLLMJsonMock = vi.fn();

vi.mock("@/lib/llm", () => ({
  callLLMJson: (...args: [string, string]) => callLLMJsonMock(...args),
  callLLMText: vi.fn(async () => ({ text: "Fallback summary", providerUsed: "gemini" })),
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
}));

vi.mock("@/lib/mcp", () => ({
  executeMcpTool: vi.fn(),
}));

vi.mock("@/lib/store", () => ({
  getMemRoomsDb: vi.fn(async () => mockMemRoomsDb),
  saveMemRoomsDb: vi.fn(),
  getInterDb: vi.fn(async () => mockInterDb),
  saveInterDb: vi.fn(async (next: InterDatabase) => {
    mockInterDb = next;
  }),
  getMcpDb: vi.fn(async (): Promise<McpDatabase> => ({ servers: [] })),
  getModulesDb: vi.fn(async () => []),
  saveModulesDb: vi.fn(async () => {}),
  getSynapseConfig: vi.fn(async () => ({
    provider: "gemini",
    geminiApiKey: "key",
    geminiModel: "gemini-3.8-flash",
    openaiApiKey: "",
    openaiModel: "gpt-4o-mini",
    ollamaBaseUrl: "http://127.0.0.1:11434",
    ollamaModel: "llama3.2",
    googleClientId: "",
    googleClientSecret: "",
    googleRedirectUri: "http://localhost:3000/api/gmail/callback",
  })),
}));

import { runSynapseAgent } from "@/lib/agent";

describe("Iterative voice/prompt agent loop with skills + MemRooms context", () => {
  beforeEach(() => {
    callLLMJsonMock.mockReset();
    mockMemRoomsDb = {
      rooms: [
        {
          id: "engineering",
          name: "Engineering",
          description: "Builds and workspace tasks",
          keywords: ["repo", "github", "status"],
          shardIds: ["s1"],
          linkedRoomIds: [],
          updatedAt: new Date().toISOString(),
        },
      ],
      shards: [
        {
          id: "s1",
          roomIds: ["engineering"],
          subjects: ["Synapse"],
          objects: ["GitHub repo"],
          nouns: ["repo", "status"],
          timeAnchor: "2026-11-29",
          tie: "Check Synapse repo status",
          fact: "Main repository URL is https://github.com/example/synapse.",
          source: {
            channel: "manual",
            from: "user",
            subject: "Repo",
            receivedAt: new Date().toISOString(),
          },
          createdAt: new Date().toISOString(),
        },
      ],
      ingestedIds: [],
    };
    mockInterDb = {
      pairingCode: "SYN-111111",
      device: {
        deviceId: "dev-pc",
        deviceName: "Hackathon-PC",
        platform: "windows",
        deviceToken: "tok",
        enabledSkills: ["system_info", "open_url"],
        pairedAt: new Date().toISOString(),
        lastHeartbeatAt: new Date().toISOString(),
      },
      commands: [],
      voiceSessions: [],
    };
  });

  it("provides MemRooms context + enabled skills to AI and iterates across tool steps", async () => {
    // Call 1: prompt decomposition returns null -> falls back to local NLP
    // Call 2 (Iteration 1): AI grabs system_info skill first (done: false)
    // Call 3 (Iteration 2): AI sees iteration 1 observation and dispatches open_url + finishes (done: true)
    callLLMJsonMock
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        providerUsed: "gemini",
        data: {
          done: false,
          reply: "Checking PC system info first.",
          skillCalls: [{ skill: "system_info", args: {} }],
        },
      })
      .mockResolvedValueOnce({
        providerUsed: "gemini",
        data: {
          done: true,
          reply: "Checked PC info and opened the Synapse repo.",
          skillCalls: [
            { skill: "open_url", args: { url: "https://github.com/example/synapse" } },
          ],
        },
      });

    const res = await runSynapseAgent("Check my PC and open the Synapse GitHub repo");

    // Iteration 1 system prompt includes skill descriptions & MemRooms context
    const iter1System = callLLMJsonMock.mock.calls[1][0] as string;
    expect(iter1System).toContain("Enabled Computer Use Skills");
    expect(iter1System).toContain("system_info");
    expect(iter1System).toContain("https://github.com/example/synapse");

    // Iteration 2 user prompt includes Iteration 1 skill observations
    const iter2User = callLLMJsonMock.mock.calls[2][1] as string;
    expect(iter2User).toContain("Previous iteration tool/skill observations");
    expect(iter2User).toContain("system_info");

    expect(res.reply).toBe("Checked PC info and opened the Synapse repo.");
    expect(res.trace.dispatchedCommands).toHaveLength(2);
    expect(res.trace.dispatchedCommands?.[0].skill).toBe("system_info");
    expect(res.trace.dispatchedCommands?.[1].skill).toBe("open_url");
  });
});
