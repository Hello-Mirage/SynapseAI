import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GmailTokens, SynapseConfig } from "@/types/synapse";

let mockTokens: GmailTokens;
let mockConfig: SynapseConfig;

vi.mock("@/lib/store", () => ({
  getGmailTokens: vi.fn(async () => mockTokens),
  saveGmailTokens: vi.fn(async (next: GmailTokens) => {
    mockTokens = next;
  }),
  getSynapseConfig: vi.fn(async () => mockConfig),
}));

import {
  fetchGmailMessagesPage,
  fetchRecentGmailMessages,
} from "@/lib/gmail";
import { callLLMJson } from "@/lib/llm";

describe("Gmail top-50 title-only sync & Google AI Studio key", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    mockTokens = {
      accessToken: "ya29.test-token",
      expiresAt: Date.now() + 3_600_000,
      email: "user@example.com",
    };
    mockConfig = {
      provider: "gemini",
      geminiApiKey: "AIzaSyTestGoogleAIStudioKey",
      geminiModel: "gemini-3.8-flash",
      openaiApiKey: "",
      openaiModel: "gpt-4o-mini",
      ollamaBaseUrl: "http://127.0.0.1:11434",
      ollamaModel: "llama3.2",
      googleClientId: "cid",
      googleClientSecret: "csec",
      googleRedirectUri: "http://localhost:3000/api/gmail/callback",
    };
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("requests top 50 messages by default and fetches metadata-only headers (no full body)", async () => {
    const calledUrls: string[] = [];
    const messageIds = Array.from({ length: 55 }, (_, i) => ({ id: `m-${i + 1}` }));

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calledUrls.push(url);

      if (url.includes("/users/me/messages?")) {
        return new Response(JSON.stringify({ messages: messageIds }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      const idMatch = url.match(/\/messages\/([^?]+)/);
      const id = idMatch ? idMatch[1] : "unknown";
      return new Response(
        JSON.stringify({
          id,
          snippet: "PRIVATE BODY SHOULD NOT BE READ",
          payload: {
            headers: [
              { name: "From", value: "Sarah <sarah@acme.io>" },
              { name: "Subject", value: `Invoice Title #${id}` },
              { name: "Date", value: "2026-11-28T10:00:00Z" },
            ],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    const emails = await fetchRecentGmailMessages({ query: "newer_than:14d" });

    expect(calledUrls[0]).toContain("maxResults=50");
    expect(emails).toHaveLength(50);

    const detailCalls = calledUrls.slice(1);
    expect(detailCalls).toHaveLength(50);
    for (const url of detailCalls) {
      expect(url).toContain("format=metadata");
      expect(url).not.toContain("format=full");
    }

    expect(emails[0].subject).toBe("Invoice Title #m-1");
    expect(emails[0].body).toBe("Invoice Title #m-1");
    expect(emails[0].body).not.toContain("PRIVATE BODY");
  });

  it("caps maxResults above 50 down to 50", async () => {
    let listUrl = "";
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      listUrl = String(input);
      return new Response(JSON.stringify({ messages: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    await fetchRecentGmailMessages({ maxResults: 200 });
    expect(listUrl).toContain("maxResults=50");
  });

  it("allows fetching more than 50 titles and supports pageToken when allowMore is enabled", async () => {
    let listUrl = "";
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/users/me/messages?")) {
        listUrl = url;
        return new Response(
          JSON.stringify({ messages: [{ id: "m-101" }], nextPageToken: "page-2" }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          id: "m-101",
          payload: {
            headers: [
              { name: "From", value: "alex@acme.io" },
              { name: "Subject", value: "Follow-up Roadmap" },
              { name: "Date", value: "2026-11-28T10:00:00Z" },
            ],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    const page = await fetchGmailMessagesPage({
      maxResults: 120,
      allowMore: true,
      pageToken: "prev-token",
    });

    expect(listUrl).toContain("maxResults=120");
    expect(listUrl).toContain("pageToken=prev-token");
    expect(page.nextPageToken).toBe("page-2");
    expect(page.emails[0].subject).toBe("Follow-up Roadmap");
  });

  it("reads full sanitized email body when fullBody is enabled for new Autopilot emails", async () => {
    let detailUrl = "";
    const plainBase64 = Buffer.from("Hi! Please confirm Q4 invoice #4821 tomorrow at 3pm.", "utf8")
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/users/me/messages?")) {
        return new Response(JSON.stringify({ messages: [{ id: "m-full-1" }] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      detailUrl = url;
      return new Response(
        JSON.stringify({
          id: "m-full-1",
          payload: {
            headers: [
              { name: "From", value: "Sarah <sarah@acme.io>" },
              { name: "Subject", value: "Q4 Invoice Follow-up" },
              { name: "Date", value: "2026-11-29T10:00:00Z" },
            ],
            mimeType: "text/plain",
            body: { data: plainBase64 },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    const emails = await fetchRecentGmailMessages({ fullBody: true });
    expect(detailUrl).toContain("format=full");
    expect(emails[0].body).toContain("Q4 invoice #4821 tomorrow at 3pm.");
  });

  it("calls Google AI Studio Gemini endpoint with configured geminiApiKey", async () => {
    let calledEndpoint = "";
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      calledEndpoint = String(input);
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      shards: [
                        {
                          rooms: ["finance"],
                          subjects: ["Acme"],
                          objects: ["Invoice #4821"],
                          nouns: ["invoice"],
                          timeAnchor: "2026-12-01",
                          tie: "Acme sent Invoice #4821",
                          fact: "Invoice #4821 from Acme.",
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    const res = await callLLMJson<{ shards: { rooms: string[] }[] }>(
      "Distill email title",
      "Subject: Invoice #4821"
    );

    expect(calledEndpoint).toContain("generativelanguage.googleapis.com");
    expect(calledEndpoint).toContain("key=AIzaSyTestGoogleAIStudioKey");
    expect(res?.providerUsed).toBe("gemini");
    expect(res?.data?.shards[0].rooms).toEqual(["finance"]);
  });
});
