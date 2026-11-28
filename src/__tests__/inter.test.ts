import { beforeEach, describe, expect, it, vi } from "vitest";
import type { InterDatabase } from "@/types/synapse";

let mockInterDb: InterDatabase;

vi.mock("@/lib/store", () => ({
  getInterDb: vi.fn(async () => mockInterDb),
  saveInterDb: vi.fn(async (next: InterDatabase) => {
    mockInterDb = next;
  }),
  getSynapseConfig: vi.fn(async () => ({
    defaultProvider: "openai",
    openaiModel: "gpt-4o-mini",
    geminiModel: "gemini-3.8-flash",
  })),
}));

import {
  enqueueInterCommand,
  isInterDeviceConnected,
  toPublicInterState,
} from "@/lib/inter";

describe("Synapse Inter bridge", () => {
  beforeEach(() => {
    mockInterDb = {
      pairingCode: "SYN-123456",
      device: {
        deviceId: "dev-1",
        deviceName: "Lab-PC",
        platform: "windows",
        deviceToken: "super-secret-device-token",
        enabledSkills: ["screenshot", "open_url"],
        pairedAt: new Date().toISOString(),
        lastHeartbeatAt: new Date().toISOString(),
      },
      commands: [],
      voiceSessions: [],
    };
  });

  it("reports connected when heartbeat is fresh and disconnected when stale", () => {
    expect(isInterDeviceConnected(mockInterDb)).toBe(true);

    mockInterDb.device!.lastHeartbeatAt = new Date(
      Date.now() - 60_000
    ).toISOString();
    expect(isInterDeviceConnected(mockInterDb)).toBe(false);
  });

  it("redacts deviceToken from public state", () => {
    const pub = toPublicInterState(mockInterDb);
    expect(pub.connected).toBe(true);
    expect(pub.device?.deviceName).toBe("Lab-PC");
    expect((pub.device as Record<string, unknown>)?.deviceToken).toBeUndefined();
  });

  it("enqueues enabled skills when connected and rejects disabled or disconnected skills", async () => {
    const cmd = await enqueueInterCommand("screenshot", {}, "user");
    expect(cmd.skill).toBe("screenshot");
    expect(cmd.status).toBe("queued");
    expect(mockInterDb.commands).toHaveLength(1);

    await expect(
      enqueueInterCommand("run_shell", { command: "dir" }, "agent")
    ).rejects.toThrow(/disabled/i);

    mockInterDb.device = null;
    await expect(
      enqueueInterCommand("screenshot", {}, "user")
    ).rejects.toThrow(/not connected/i);
  });
});
