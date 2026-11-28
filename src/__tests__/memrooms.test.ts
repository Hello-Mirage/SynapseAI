import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MemRoomsDatabase } from "@/types/synapse";

let mockDb: MemRoomsDatabase;

vi.mock("@/lib/llm", () => ({
  callLLMJson: vi.fn(async () => null),
}));

vi.mock("@/lib/store", () => ({
  getMemRoomsDb: vi.fn(async () => mockDb),
  saveMemRoomsDb: vi.fn(async (next: MemRoomsDatabase) => {
    mockDb = next;
  }),
}));

import {
  decomposePromptContexts,
  distillEmailToMemRooms,
  searchMemRooms,
} from "@/lib/memrooms";

describe("MemRooms distillation & retrieval", () => {
  beforeEach(() => {
    mockDb = {
      rooms: [
        {
          id: "finance",
          name: "Finance",
          description: "Invoices and budgets",
          keywords: ["invoice", "stripe", "budget"],
          shardIds: [],
          linkedRoomIds: [],
          updatedAt: "2026-11-01T00:00:00.000Z",
        },
      ],
      shards: [],
      ingestedIds: [],
    };
  });

  it("distills an incoming message into rooms and shards using local NLP fallback", async () => {
    const result = await distillEmailToMemRooms({
      channel: "gmail",
      externalId: "msg-100",
      from: "Sarah Chen <sarah@acme.io>",
      subject: "Stripe Invoice #9910 payment due 2026-12-05",
      body: "Please approve the Q4 cloud budget invoice for Stripe before 2026-12-05.",
      receivedAt: "2026-11-28T10:00:00.000Z",
    });

    expect(result.providerUsed).toBe("local-nlp");
    expect(result.createdShards.length).toBeGreaterThan(0);
    expect(mockDb.shards.length).toBe(result.createdShards.length);
    expect(result.touchedRooms.some((r) => r.id === "finance")).toBe(true);
    expect(result.createdShards[0].timeAnchor).toBe("2026-12-05");
  });

  it("deduplicates repeated messages with the same externalId", async () => {
    const first = await distillEmailToMemRooms({
      channel: "webhook",
      externalId: "dup-42",
      from: "alex@partner.io",
      subject: "Flight Berlin Lufthansa",
      body: "Booked Lufthansa flight to Berlin on 2026-12-10.",
      receivedAt: "2026-11-28T12:00:00.000Z",
    });
    expect(first.createdShards.length).toBeGreaterThan(0);

    const second = await distillEmailToMemRooms({
      channel: "webhook",
      externalId: "dup-42",
      from: "alex@partner.io",
      subject: "Flight Berlin Lufthansa",
      body: "Booked Lufthansa flight to Berlin on 2026-12-10.",
      receivedAt: "2026-11-28T12:00:00.000Z",
    });
    expect(second.createdShards).toEqual([]);
  });

  it("decomposes a prompt and retrieves matching MemRooms shards", async () => {
    await distillEmailToMemRooms({
      channel: "manual",
      externalId: "note-1",
      from: "user",
      subject: "Acme Stripe Invoice",
      body: "Sarah Chen approved Stripe invoice #4821 for December.",
      receivedAt: "2026-11-28T09:00:00.000Z",
    });

    const { contexts, providerUsed } = await decomposePromptContexts(
      "What did Sarah say about the Stripe invoice?",
      mockDb.rooms
    );
    expect(providerUsed).toBe("local-nlp");
    expect(contexts.length).toBeGreaterThan(0);

    const searchRes = searchMemRooms(contexts, mockDb.rooms, mockDb.shards);
    expect(searchRes.recalledShards.length).toBeGreaterThan(0);
    expect(searchRes.recalledShards[0].fact.toLowerCase()).toContain("stripe");
  });
});
