import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MemRoomsDatabase, ScheduleDatabase } from "@/types/synapse";

let mockScheduleDb: ScheduleDatabase;
let mockMemDb: MemRoomsDatabase;

vi.mock("@/lib/llm", () => ({
  callLLMJson: vi.fn(async () => null),
}));

vi.mock("@/lib/store", () => ({
  getScheduleDb: vi.fn(async () => mockScheduleDb),
  saveScheduleDb: vi.fn(async (next: ScheduleDatabase) => {
    mockScheduleDb = next;
  }),
  getMemRoomsDb: vi.fn(async () => mockMemDb),
}));

import { adjustScheduleFromEvent, rebalanceStudentTimetable } from "@/lib/schedule";

describe("Student adaptive timetable & life management", () => {
  beforeEach(() => {
    mockScheduleDb = { blocks: [], updatedAt: "2026-11-29T00:00:00.000Z" };
    mockMemDb = { rooms: [], shards: [], ingestedIds: [] };
  });

  it("adds a study prep block automatically when a class test message arrives", async () => {
    const res = await adjustScheduleFromEvent({
      externalId: "tg-class-1",
      from: "telegram:@student",
      subject: "Telegram Bot Chat",
      body: "hey my class test is coming soon",
    });

    expect(res.adjusted).toBe(true);
    expect(res.addedCount).toBe(1);
    expect(mockScheduleDb.blocks).toHaveLength(1);
    expect(mockScheduleDb.blocks[0].title).toContain("Class Test");
    expect(mockScheduleDb.blocks[0].autoAdjusted).toBe(true);
  });

  it("rebalances timetable around active memory context", async () => {
    const res = await rebalanceStudentTimetable();
    expect(res.blocks.length).toBeGreaterThan(0);
    expect(res.reason.length).toBeGreaterThan(0);
  });
});
