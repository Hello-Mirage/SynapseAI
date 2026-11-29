import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockProcessIncomingEvent = vi.fn(async (...args: [unknown]) => {
  void args;
  return {
  id: "log-1",
  triggerSource: "webhook",
  eventTitle: "Incoming Webhook Event",
  from: "telegram:@synapse_user",
  distilledRooms: ["general"],
  distilledShardsCount: 1,
  calendarActions: [],
  mcpActions: [],
  interActions: [],
  summary: "Distilled 1 memory note",
  status: "completed",
  createdAt: "2026-11-28T00:00:00.000Z",
  };
});

vi.mock("@/lib/store", () => ({
  getAutopilotDb: vi.fn(async () => ({
    enabled: true,
    pollIntervalSec: 60,
    gmailQuery: "newer_than:2d",
    webhookSecret: "whsec_valid_secret",
    rules: {
      autoDistillToMemRooms: true,
      autoScheduleCalendar: true,
      autoRunMcpTasks: true,
      autoNotifyInterPc: false,
    },
    logs: [],
  })),
}));

vi.mock("@/lib/autopilot", () => ({
  processIncomingEvent: (...args: [unknown]) =>
    mockProcessIncomingEvent(...args),
}));

import { POST } from "@/app/api/autopilot/webhook/route";

describe("POST /api/autopilot/webhook", () => {
  beforeEach(() => {
    mockProcessIncomingEvent.mockClear();
  });

  it("returns 401 when webhook secret is missing or invalid", async () => {
    const req = new NextRequest("http://localhost:3000/api/autopilot/webhook", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: "hello" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mockProcessIncomingEvent).not.toHaveBeenCalled();
  });

  it("returns 400 when payload has no body, text, or message", async () => {
    const req = new NextRequest("http://localhost:3000/api/autopilot/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer whsec_valid_secret",
      },
      body: JSON.stringify({ from: "bot" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("returns 200 and dispatches event with valid Bearer token", async () => {
    const req = new NextRequest("http://localhost:3000/api/autopilot/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer whsec_valid_secret",
      },
      body: JSON.stringify({
        from: "telegram:@synapse_user",
        subject: "Telegram Saved Message",
        body: "Meet Alex tomorrow at 4pm",
      }),
    });
    const res = await POST(req);
    const json = (await res.json()) as { ok: boolean; log: { id: string } };
    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.log.id).toBe("log-1");
    expect(mockProcessIncomingEvent).toHaveBeenCalledTimes(1);
  });

  it("accepts ?secret= query parameter as fallback auth", async () => {
    const req = new NextRequest(
      "http://localhost:3000/api/autopilot/webhook?secret=whsec_valid_secret",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "Hello from query auth" }),
      }
    );
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockProcessIncomingEvent).toHaveBeenCalledTimes(1);
  });

  it("normalizes full Meta WhatsApp Cloud API & Mautrix WhatsApp message payloads", async () => {
    const req = new NextRequest("http://localhost:3000/api/autopilot/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer whsec_valid_secret",
      },
      body: JSON.stringify({
        entry: [
          {
            changes: [
              {
                value: {
                  contacts: [{ profile: { name: "Alex" }, wa_id: "15550101234" }],
                  messages: [
                    {
                      id: "wamid-99",
                      from: "15550101234",
                      timestamp: "1764390000",
                      text: { body: "Hey, let's meet tomorrow at 5pm about the AWS bill." },
                    },
                  ],
                },
              },
            ],
          },
        ],
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockProcessIncomingEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        triggerSource: "webhook",
        externalId: "wa-wamid-99",
        from: "whatsapp:Alex (15550101234)",
        subject: "WhatsApp · Alex",
        body: "Hey, let's meet tomorrow at 5pm about the AWS bill.",
      })
    );
  });
});
