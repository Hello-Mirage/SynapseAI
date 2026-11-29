"use client";

import { useRef, useState } from "react";
import { ChevronDown, ChevronRight, Loader2, Search } from "lucide-react";
import type { McpPreset } from "@/lib/mcp";
import {
  CalendarStatus,
  GmailStatus,
  McpPublicServer,
  McpTransportType,
  MemRoom,
  MemShard,
} from "@/types/synapse";

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: {
              access_token?: string;
              expires_in?: number;
              error?: string;
            }) => void;
          }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
        };
      };
    };
  }
}

interface ConnectorsPanelProps {
  gmailStatus: GmailStatus | null;
  calendarStatus: CalendarStatus | null;
  mcpServers: McpPublicServer[];
  mcpPresets: McpPreset[];
  oauthNotice: { type: "success" | "error"; message: string } | null;
  onSyncGmail: (options: {
    maxResults: number;
    query: string;
    allowMore?: boolean;
    pageToken?: string;
  }) => Promise<{
    fetched: number;
    ingested: number;
    skipped: number;
    nextPageToken?: string;
    createdShards: MemShard[];
    touchedRooms: MemRoom[];
  }>;
  onSyncCalendar: (daysAhead: number) => Promise<{
    fetched: number;
    ingested: number;
    skipped: number;
  }>;
  onCreateCalendarEvent: (payload: {
    summary: string;
    startIso: string;
    endIso?: string;
    location?: string;
  }) => Promise<void>;
  onDisconnectGmail: () => Promise<void>;
  onSaveGoogleClient: (payload: {
    googleClientId: string;
    googleClientSecret?: string;
  }) => Promise<GmailStatus | null>;
  onRefreshStatus: () => Promise<void>;
  onMcpAction: (payload: Record<string, unknown>) => Promise<{
    servers?: McpPublicServer[];
    discoverError?: string;
    requiresAuth?: boolean;
    authUrl?: string;
    result?: { serverName: string; toolName: string; output: string; ok: boolean };
  }>;
}

const SERIF_FONT = {
  fontFamily: '"Fraunces", "Instrument Serif", Georgia, serif',
};

const BODY_FONT = {
  fontFamily: '"Inter", ui-sans-serif, system-ui, -apple-system, sans-serif',
};

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.google?.accounts?.oauth2) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () =>
        reject(new Error("Failed to load Google Sign-In script."))
      );
      return;
    }

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error("Failed to load Google Sign-In script."));
    document.head.appendChild(script);
  });
}

function parseKeyValueLines(
  raw: string,
  separator: "=" | ":"
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const idx = line.indexOf(separator);
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim();
    if (key) out[key] = val;
  }
  return out;
}

export function ConnectorsPanel({
  gmailStatus,
  calendarStatus,
  mcpServers,
  mcpPresets,
  oauthNotice,
  onSyncGmail,
  onSyncCalendar,
  onCreateCalendarEvent,
  onDisconnectGmail,
  onSaveGoogleClient,
  onRefreshStatus,
  onMcpAction,
}: ConnectorsPanelProps) {
  // Google Sign-In & Gmail state
  const [query, setQuery] = useState("newer_than:14d");
  const [maxResults, setMaxResults] = useState(50);
  const [getMoreEmails, setGetMoreEmails] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [showSetupPrompt, setShowSetupPrompt] = useState(false);
  const [clientIdInput, setClientIdInput] = useState("");
  const [clientSecretInput, setClientSecretInput] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncResult, setSyncResult] = useState<{
    fetched: number;
    ingested: number;
    skipped: number;
    nextPageToken?: string;
  } | null>(null);

  // Google Calendar state
  const [calSyncing, setCalSyncing] = useState(false);
  const [calMsg, setCalMsg] = useState<string | null>(null);
  const [showNewEvent, setShowNewEvent] = useState(false);
  const [evSummary, setEvSummary] = useState("");
  const [evStart, setEvStart] = useState("");
  const [evLocation, setEvLocation] = useState("");

  // Universal MCP Hub state
  const [showMoreApps, setShowMoreApps] = useState(mcpServers.length > 0);
  const [presetCategory, setPresetCategory] = useState<string>("All");
  const [presetSearch, setPresetSearch] = useState<string>("");
  const [presetHint, setPresetHint] = useState<string>("");
  const [showMcpForm, setShowMcpForm] = useState(false);
  const mcpFormRef = useRef<HTMLFormElement | null>(null);
  const [mcpName, setMcpName] = useState("");
  const [mcpCategory, setMcpCategory] = useState("Custom MCP");
  const [mcpDescription, setMcpDescription] = useState("");
  const [mcpTransport, setMcpTransport] = useState<McpTransportType>("stdio");
  const [mcpCommand, setMcpCommand] = useState("npx");
  const [mcpArgs, setMcpArgs] = useState("");
  const [mcpEnvText, setMcpEnvText] = useState("");
  const [mcpUrl, setMcpUrl] = useState("");
  const [mcpHeadersText, setMcpHeadersText] = useState("");
  const [mcpBusy, setMcpBusy] = useState(false);
  const [mcpError, setMcpError] = useState<string | null>(null);
  const [mcpNotice, setMcpNotice] = useState<string | null>(null);

  // MCP tool runner state
  const [runningTool, setRunningTool] = useState<{
    serverId: string;
    toolName: string;
  } | null>(null);
  const [toolArgsJson, setToolArgsJson] = useState("{}");
  const [toolIngest, setToolIngest] = useState(true);
  const [toolResult, setToolResult] = useState<string | null>(null);

  // Messaging Webhook Bridge state (WhatsApp & Telegram -> /api/autopilot/webhook)
  const [activeBridge, setActiveBridge] = useState<"whatsapp" | "telegram" | null>(
    null
  );
  const [webhookSecret, setWebhookSecret] = useState<string | null>(null);
  const [bridgeLoading, setBridgeLoading] = useState(false);
  const [bridgeTestMsg, setBridgeTestMsg] = useState("");
  const [bridgeTesting, setBridgeTesting] = useState(false);
  const [bridgeResult, setBridgeResult] = useState<string | null>(null);
  const [bridgeCopied, setBridgeCopied] = useState(false);

  const toggleBridge = async (bridge: "whatsapp" | "telegram") => {
    if (activeBridge === bridge) {
      setActiveBridge(null);
      return;
    }
    setActiveBridge(bridge);
    setBridgeResult(null);
    setBridgeCopied(false);
    if (!webhookSecret) {
      setBridgeLoading(true);
      try {
        const res = await fetch("/api/autopilot");
        if (res.ok) {
          const data = (await res.json()) as {
            state?: { webhookSecret?: string };
          };
          if (data.state?.webhookSecret) {
            setWebhookSecret(data.state.webhookSecret);
          }
        }
      } catch {
        setBridgeResult("Could not load Autopilot webhook secret.");
      } finally {
        setBridgeLoading(false);
      }
    }
  };

  const getBridgeCurl = (bridge: "whatsapp" | "telegram") => {
    const origin =
      typeof window !== "undefined"
        ? window.location.origin
        : "http://localhost:3000";
    const sender =
      bridge === "whatsapp" ? "whatsapp:+15550101234" : "telegram:@synapse_user";
    const title =
      bridge === "whatsapp" ? "WhatsApp Bridge Message" : "Telegram Saved Message";
    return `curl -X POST ${origin}/api/autopilot/webhook \\\n  -H "Authorization: Bearer ${webhookSecret ?? "<WEBHOOK_SECRET>"}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"from":"${sender}","subject":"${title}","body":"Meet Alex tomorrow at 4pm to review Q3 roadmap"}'`;
  };

  const handleCopyBridgeCurl = async (bridge: "whatsapp" | "telegram") => {
    await navigator.clipboard.writeText(getBridgeCurl(bridge));
    setBridgeCopied(true);
    setTimeout(() => setBridgeCopied(false), 1800);
  };

  const handleSendBridgeTest = async (bridge: "whatsapp" | "telegram") => {
    if (!webhookSecret || !bridgeTestMsg.trim()) return;
    setBridgeTesting(true);
    setBridgeResult(null);
    try {
      const res = await fetch("/api/autopilot/webhook", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${webhookSecret}`,
        },
        body: JSON.stringify({
          from:
            bridge === "whatsapp"
              ? "whatsapp:+15550101234"
              : "telegram:@synapse_user",
          subject:
            bridge === "whatsapp"
              ? "WhatsApp Bridge Message"
              : "Telegram Saved Message",
          body: bridgeTestMsg.trim(),
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        log?: {
          summary?: string;
          distilledShardsCount?: number;
          calendarActions?: unknown[];
        };
      };
      if (!res.ok) {
        throw new Error(data.error ?? "Webhook test failed.");
      }
      const ev = data.log;
      setBridgeResult(
        ev?.summary ??
          `Processed (${ev?.distilledShardsCount ?? 0} memory notes, ${ev?.calendarActions?.length ?? 0} calendar events).`
      );
      setBridgeTestMsg("");
      await onRefreshStatus();
    } catch (err) {
      setBridgeResult(
        err instanceof Error ? err.message : "Failed to send webhook."
      );
    } finally {
      setBridgeTesting(false);
    }
  };

  const launchGoogleTokenSignIn = async (
    clientId: string,
    scopeMode: "all" | "calendar" = "all"
  ) => {
    setSigningIn(true);
    setAuthError(null);
    const scopes =
      scopeMode === "calendar"
        ? [
            "https://www.googleapis.com/auth/userinfo.email",
            "https://www.googleapis.com/auth/calendar.readonly",
            "https://www.googleapis.com/auth/calendar.events",
          ]
        : [
            "https://www.googleapis.com/auth/userinfo.email",
            "https://www.googleapis.com/auth/gmail.readonly",
            "https://www.googleapis.com/auth/gmail.send",
            "https://www.googleapis.com/auth/calendar.readonly",
            "https://www.googleapis.com/auth/calendar.events",
          ];

    try {
      await loadGoogleIdentityScript();
      const oauth2 = window.google?.accounts?.oauth2;
      if (!oauth2) {
        throw new Error("Google Identity Services failed to initialize.");
      }

      const tokenClient = oauth2.initTokenClient({
        client_id: clientId,
        scope: scopes.join(" "),
        callback: async (tokenResp) => {
          if (tokenResp.error || !tokenResp.access_token) {
            setAuthError(
              tokenResp.error ?? "Google Sign-In was cancelled or denied."
            );
            setSigningIn(false);
            return;
          }

          try {
            const res = await fetch("/api/gmail/token", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                accessToken: tokenResp.access_token,
                expiresIn: tokenResp.expires_in,
                scopes,
              }),
            });
            if (!res.ok) {
              const err = (await res.json()) as { error?: string };
              throw new Error(err.error ?? "Could not verify Google token.");
            }
            await onRefreshStatus();
            setShowSetupPrompt(false);
            if (scopeMode !== "calendar") {
              try {
                const synced = await onSyncGmail({ maxResults: 50, query });
                setSyncResult(synced);
              } catch {
                // Non-fatal; user can retry via Check Inbox
              }
            }
          } catch (err) {
            setAuthError(
              err instanceof Error ? err.message : "Failed to save session."
            );
          } finally {
            setSigningIn(false);
          }
        },
      });

      tokenClient.requestAccessToken({ prompt: "consent" });
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : "Google Sign-In failed."
      );
      setSigningIn(false);
    }
  };

  const startServerOAuth = async (scopeMode: "all" | "calendar" = "all") => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const res = await fetch(`/api/gmail/auth?format=json&scope=${scopeMode}`);
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error ?? "Failed to initialize Google Sign-In.");
      }
      window.location.assign(data.url);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : "Google Sign-In failed."
      );
      setSigningIn(false);
    }
  };

  const handleConnectGoogle = async (scopeMode: "all" | "calendar" = "all") => {
    setAuthError(null);
    if (gmailStatus?.oauthConfigured) {
      await startServerOAuth(scopeMode);
      return;
    }
    if (gmailStatus?.googleClientId) {
      await launchGoogleTokenSignIn(gmailStatus.googleClientId, scopeMode);
      return;
    }
    setShowSetupPrompt((prev) => !prev);
  };

  const handleSaveAndSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const cid = clientIdInput.trim();
    const secret = clientSecretInput.trim();
    if (!cid) return;

    setSigningIn(true);
    setAuthError(null);
    try {
      const updated = await onSaveGoogleClient({
        googleClientId: cid,
        googleClientSecret: secret || undefined,
      });
      setClientIdInput("");
      setClientSecretInput("");

      if (updated?.oauthConfigured) {
        await startServerOAuth("all");
      } else {
        await launchGoogleTokenSignIn(cid, "all");
      }
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : "Failed to save Google client."
      );
      setSigningIn(false);
    }
  };

  const handleSync = async (pageToken?: string) => {
    setSyncing(true);
    setSyncError(null);
    try {
      const res = await onSyncGmail({
        maxResults,
        query,
        allowMore: getMoreEmails,
        pageToken,
      });
      setSyncResult(res);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : "Gmail sync failed.");
    } finally {
      setSyncing(false);
    }
  };

  const handleCalendarSync = async () => {
    setCalSyncing(true);
    setCalMsg(null);
    try {
      const res = await onSyncCalendar(14);
      setCalMsg(
        `Synced ${res.fetched} event(s) (${res.ingested} new saved into memory).`
      );
    } catch (err) {
      setCalMsg(
        err instanceof Error ? err.message : "Calendar sync failed."
      );
    } finally {
      setCalSyncing(false);
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evSummary.trim() || !evStart.trim()) return;
    setCalSyncing(true);
    setCalMsg(null);
    try {
      await onCreateCalendarEvent({
        summary: evSummary.trim(),
        startIso: new Date(evStart).toISOString(),
        location: evLocation.trim() || undefined,
      });
      setEvSummary("");
      setEvStart("");
      setEvLocation("");
      setShowNewEvent(false);
      setCalMsg("Added event to Google Calendar and saved to memory.");
    } catch (err) {
      setCalMsg(
        err instanceof Error ? err.message : "Failed to create event."
      );
    } finally {
      setCalSyncing(false);
    }
  };

  const applyPreset = (preset: McpPreset) => {
    setShowMcpForm(true);
    setMcpName(preset.name);
    setMcpCategory(preset.category);
    setMcpDescription(preset.description);
    setPresetHint(preset.hint);
    setMcpTransport(preset.transport);
    setMcpCommand(preset.command ?? "npx");
    setMcpArgs((preset.args ?? []).join(" "));
    setMcpEnvText(
      Object.entries(preset.envTemplate ?? {})
        .map(([k, v]) => `${k}=${v}`)
        .join("\n")
    );
    setMcpUrl(preset.url ?? "");
    setMcpHeadersText(
      Object.entries(preset.headersTemplate ?? {})
        .map(([k, v]) => `${k}: ${v}`)
        .join("\n")
    );
    setMcpError(null);
    setMcpNotice(null);
    setTimeout(() => {
      mcpFormRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 20);
  };

  const handleAddMcp = async (e: React.FormEvent) => {
    e.preventDefault();
    setMcpBusy(true);
    setMcpError(null);
    setMcpNotice(null);
    try {
      const res = await onMcpAction({
        action: "add",
        name: mcpName.trim(),
        category: mcpCategory.trim(),
        description: mcpDescription.trim(),
        transport: mcpTransport,
        command: mcpCommand.trim(),
        args: mcpArgs
          .split(/\s+/)
          .map((s) => s.trim())
          .filter(Boolean),
        env: parseKeyValueLines(mcpEnvText, "="),
        url: mcpUrl.trim(),
        headers: parseKeyValueLines(mcpHeadersText, ":"),
        autoDiscover: true,
      });
      if (res.requiresAuth && res.authUrl) {
        setMcpNotice(
          "Saved. Click Sign in on the tool below to finish connecting."
        );
        setShowMcpForm(false);
      } else if (res.discoverError) {
        setMcpError(`Saved, but could not load tools: ${res.discoverError}`);
      } else {
        setShowMcpForm(false);
      }
      setMcpName("");
      setMcpArgs("");
      setMcpEnvText("");
      setMcpUrl("");
      setMcpHeadersText("");
      setPresetHint("");
    } catch (err) {
      setMcpError(err instanceof Error ? err.message : "Failed to add tool.");
    } finally {
      setMcpBusy(false);
    }
  };

  const handleRunMcpTool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!runningTool) return;
    setMcpBusy(true);
    setMcpError(null);
    setToolResult(null);
    try {
      const parsedArgs = JSON.parse(toolArgsJson || "{}") as Record<
        string,
        unknown
      >;
      const res = await onMcpAction({
        action: "call",
        serverId: runningTool.serverId,
        toolName: runningTool.toolName,
        toolArgs: parsedArgs,
        ingestToMemRooms: toolIngest,
      });
      setToolResult(res.result?.output ?? "(no output)");
      await onRefreshStatus();
    } catch (err) {
      setMcpError(
        err instanceof Error ? err.message : "Tool run failed."
      );
    } finally {
      setMcpBusy(false);
    }
  };

  const inputClass =
    "w-full rounded-[6px] border border-[#DCD5C7] bg-[#FAF7F1] px-3 py-2 text-xs text-[#1C1A17] placeholder-[#6B655A]/70 outline-none transition-colors focus:border-[#1C1A17]";

  return (
    <div
      style={BODY_FONT}
      className="flex h-full flex-col overflow-y-auto bg-[#F2EEE6] px-6 py-10 text-[#1C1A17] sm:px-10 sm:py-12"
    >
      <div className="mx-auto w-full max-w-2xl">
        {/* Page Header */}
        <header className="border-b border-[#DCD5C7] pb-8">
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#6B655A]">
            Connectors
          </p>
          <h1
            style={SERIF_FONT}
            className="mt-1.5 text-3xl font-normal tracking-tight text-[#1C1A17]"
          >
            Bring your messages into one calm place.
          </h1>
          <p className="mt-2 text-sm text-[#6B655A]">
            Link your inbox and everyday apps so Synapse can remember what
            matters.
          </p>

          {(oauthNotice || authError) && (
            <p className="mt-4 text-xs text-[#6B655A]">
              {authError ?? oauthNotice?.message}
            </p>
          )}
        </header>

        {/* Primary Connectors List: Gmail, WhatsApp, Telegram */}
        <div className="divide-y divide-[#DCD5C7] border-b border-[#DCD5C7]">
          {/* Gmail Row */}
          <section className="py-7">
            <div className="flex items-start justify-between gap-6">
              <div className="space-y-1">
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <h2
                    style={SERIF_FONT}
                    className="text-xl font-normal text-[#1C1A17]"
                  >
                    Gmail
                  </h2>
                  {gmailStatus?.connected && (
                    <span className="text-xs text-[#6B655A]">
                      Connected
                      {gmailStatus.email ? ` · ${gmailStatus.email}` : ""}
                    </span>
                  )}
                </div>
                <p className="text-sm text-[#6B655A]">
                  Read only the top 50 email titles (subjects) so Synapse can
                  remember dates, people, and plans without reading full bodies.
                </p>
              </div>

              <div className="shrink-0 pt-1">
                {!gmailStatus?.connected ? (
                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={() => void handleConnectGoogle("all")}
                    className="inline-flex items-center gap-2 rounded-[7px] border border-[#1C1A17] bg-[#1C1A17] px-3.5 py-1.5 text-xs font-medium text-[#FAF7F1] transition-colors hover:bg-[#33302A] disabled:opacity-50"
                  >
                    {signingIn ? "Signing in..." : "Sign in with Google"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void onDisconnectGmail()}
                    className="text-xs text-[#6B655A] underline decoration-[#DCD5C7] underline-offset-4 transition-colors hover:text-[#1C1A17] hover:decoration-[#1C1A17]"
                  >
                    Disconnect
                  </button>
                )}
              </div>
            </div>

            {gmailStatus?.connected && (
              <div className="mt-5 space-y-3 rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B655A]">
                  <span>{gmailStatus.email ?? "Signed in"}</span>
                  <span>{gmailStatus.ingestedCount} emails saved</span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="newer_than:14d"
                    className="min-w-36 flex-1 rounded-[6px] border border-[#DCD5C7] bg-[#FAF7F1] px-3 py-1.5 text-xs text-[#1C1A17] outline-none focus:border-[#1C1A17]"
                  />
                  <input
                    type="number"
                    min={1}
                    max={getMoreEmails ? 200 : 50}
                    value={maxResults}
                    onChange={(e) => {
                      const limit = getMoreEmails ? 200 : 50;
                      setMaxResults(
                        Math.min(limit, Math.max(1, Number(e.target.value) || limit))
                      );
                    }}
                    className="w-16 rounded-[6px] border border-[#DCD5C7] bg-[#FAF7F1] px-2.5 py-1.5 text-xs text-[#1C1A17] outline-none focus:border-[#1C1A17]"
                  />
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={() => void handleSync()}
                    className="inline-flex items-center gap-1.5 rounded-[7px] bg-[#1C1A17] px-3.5 py-1.5 text-xs font-medium text-[#FAF7F1] transition-colors hover:bg-[#33302A] disabled:opacity-50"
                  >
                    {syncing && <Loader2 className="h-3 w-3 animate-spin" />}
                    {syncing ? "Reading..." : "Check Inbox"}
                  </button>
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-[#6B655A]">
                  <input
                    type="checkbox"
                    checked={getMoreEmails}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setGetMoreEmails(checked);
                      if (!checked && maxResults > 50) {
                        setMaxResults(50);
                      } else if (checked && maxResults <= 50) {
                        setMaxResults(100);
                      }
                    }}
                    className="accent-[#1C1A17]"
                  />
                  <span>
                    Get more emails (sync up to 200 titles or load older pages)
                  </span>
                </label>

                {syncError && (
                  <p className="text-xs text-[#6B655A]">{syncError}</p>
                )}
                {syncResult && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B655A]">
                    <span>
                      Checked {syncResult.fetched} email titles, saved{" "}
                      {syncResult.ingested} new, skipped {syncResult.skipped}.
                    </span>
                    {getMoreEmails && syncResult.nextPageToken && (
                      <button
                        type="button"
                        disabled={syncing}
                        onClick={() => void handleSync(syncResult.nextPageToken)}
                        className="font-medium text-[#1C1A17] underline decoration-[#DCD5C7] underline-offset-4 hover:decoration-[#1C1A17] disabled:opacity-50"
                      >
                        Load next batch
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {showSetupPrompt && !gmailStatus?.connected && (
              <form
                onSubmit={handleSaveAndSignIn}
                className="mt-5 space-y-4 rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] p-4"
              >
                <div>
                  <div className="text-xs font-medium text-[#1C1A17]">
                    First-time Google Sign-In Setup (1 minute, once per host)
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#6B655A]">
                    Once you save your Google OAuth Client ID here (or set{" "}
                    <code>GOOGLE_CLIENT_ID</code> in <code>.env</code>), every
                    user gets one-click <strong>Sign in with Google</strong>{" "}
                    for Gmail + Calendar.
                  </p>
                </div>

                <div className="space-y-2 rounded-[6px] border border-[#DCD5C7] bg-[#F2EEE6] p-3 text-xs text-[#1C1A17]">
                  <div className="font-medium">
                    Step 1 · Enable APIs &amp; Create Web OAuth Client
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href="https://console.cloud.google.com/apis/library/gmail.googleapis.com"
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-[6px] border border-[#DCD5C7] bg-[#FAF7F1] px-2.5 py-1 text-[11px] hover:border-[#1C1A17]"
                    >
                      1a. Enable Gmail API ↗
                    </a>
                    <a
                      href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com"
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-[6px] border border-[#DCD5C7] bg-[#FAF7F1] px-2.5 py-1 text-[11px] hover:border-[#1C1A17]"
                    >
                      1b. Enable Calendar API ↗
                    </a>
                    <a
                      href="https://console.cloud.google.com/apis/credentials/oauthclient"
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-[6px] border border-[#1C1A17] bg-[#1C1A17] px-2.5 py-1 text-[11px] text-[#FAF7F1] hover:bg-[#33302A]"
                    >
                      2. Create Web OAuth Client ↗
                    </a>
                  </div>

                  <div className="pt-1 text-[11px] text-[#6B655A]">
                    Copy &amp; paste these into your Web OAuth Client:
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[5px] border border-[#DCD5C7] bg-[#FAF7F1] px-2.5 py-1.5 font-mono text-[11px]">
                    <span className="truncate">
                      Origin:{" "}
                      {typeof window !== "undefined"
                        ? window.location.origin
                        : "http://localhost:3000"}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void navigator.clipboard.writeText(
                          typeof window !== "undefined"
                            ? window.location.origin
                            : "http://localhost:3000"
                        )
                      }
                      className="shrink-0 font-sans text-[11px] underline decoration-[#DCD5C7] underline-offset-2 hover:decoration-[#1C1A17]"
                    >
                      Copy
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[5px] border border-[#DCD5C7] bg-[#FAF7F1] px-2.5 py-1.5 font-mono text-[11px]">
                    <span className="truncate">
                      Redirect:{" "}
                      {typeof window !== "undefined"
                        ? `${window.location.origin}/api/gmail/callback`
                        : "http://localhost:3000/api/gmail/callback"}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void navigator.clipboard.writeText(
                          typeof window !== "undefined"
                            ? `${window.location.origin}/api/gmail/callback`
                            : "http://localhost:3000/api/gmail/callback"
                        )
                      }
                      className="shrink-0 font-sans text-[11px] underline decoration-[#DCD5C7] underline-offset-2 hover:decoration-[#1C1A17]"
                    >
                      Copy
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-medium text-[#1C1A17]">
                    Step 2 · Paste Client ID &amp; Sign in
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      value={clientIdInput}
                      onChange={(e) => setClientIdInput(e.target.value)}
                      placeholder="Paste Google Client ID (.apps.googleusercontent.com)"
                      className={inputClass}
                      required
                    />
                    <input
                      type="password"
                      value={clientSecretInput}
                      onChange={(e) => setClientSecretInput(e.target.value)}
                      placeholder="Client Secret (optional for popup)"
                      className={inputClass}
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowSetupPrompt(false)}
                    className="text-xs text-[#6B655A] hover:text-[#1C1A17]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={signingIn}
                    className="rounded-[7px] bg-[#1C1A17] px-3.5 py-1.5 text-xs font-medium text-[#FAF7F1] transition-colors hover:bg-[#33302A] disabled:opacity-50"
                  >
                    {signingIn ? "Opening Google..." : "Save & Sign in with Google"}
                  </button>
                </div>
              </form>
            )}
          </section>

          {(["whatsapp", "telegram"] as const).map((bridge) => {
            const isOpen = activeBridge === bridge;
            const label = bridge === "whatsapp" ? "WhatsApp" : "Telegram";
            const desc =
              bridge === "whatsapp"
                ? "Forward chats and reminders from a WhatsApp bridge directly into Autopilot and MemRooms."
                : "Route saved messages and Telegram bot updates straight into Autopilot and MemRooms.";
            const testPlaceholder =
              bridge === "whatsapp"
                ? "Type a sample WhatsApp message to send via webhook..."
                : "Type a sample Telegram message to send via webhook...";

            return (
              <section key={bridge} className="py-7">
                <div className="flex items-start justify-between gap-6">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-baseline gap-2.5">
                      <h2
                        style={SERIF_FONT}
                        className="text-xl font-normal text-[#1C1A17]"
                      >
                        {label}
                      </h2>
                      <span className="text-xs text-[#6B655A]">
                        Webhook bridge ready
                      </span>
                    </div>
                    <p className="text-sm text-[#6B655A]">{desc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void toggleBridge(bridge)}
                    className="shrink-0 rounded-[7px] border border-[#DCD5C7] bg-[#FAF7F1] px-3.5 py-1.5 text-xs font-medium text-[#1C1A17] transition-colors hover:border-[#1C1A17]"
                  >
                    {isOpen ? "Hide" : "Connect"}
                  </button>
                </div>

                {isOpen && (
                  <div className="mt-5 space-y-3 rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] p-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-[#1C1A17]">
                        Autopilot Webhook Endpoint (POST /api/autopilot/webhook)
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyBridgeCurl(bridge)}
                        disabled={bridgeLoading || !webhookSecret}
                        className="text-xs text-[#6B655A] underline underline-offset-4 hover:text-[#1C1A17] disabled:opacity-50"
                      >
                        {bridgeCopied ? "Copied curl" : "Copy curl"}
                      </button>
                    </div>

                    {bridgeLoading ? (
                      <div className="flex items-center gap-2 text-xs text-[#6B655A]">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Loading webhook credentials...
                      </div>
                    ) : (
                      <pre className="overflow-x-auto rounded-[6px] border border-[#DCD5C7] bg-[#F2EEE6] p-3 font-mono text-[11px] leading-relaxed text-[#1C1A17]">
                        {getBridgeCurl(bridge)}
                      </pre>
                    )}

                    <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                      <input
                        type="text"
                        value={bridgeTestMsg}
                        onChange={(e) => setBridgeTestMsg(e.target.value)}
                        placeholder={testPlaceholder}
                        className={inputClass}
                      />
                      <button
                        type="button"
                        disabled={
                          bridgeTesting || !webhookSecret || !bridgeTestMsg.trim()
                        }
                        onClick={() => void handleSendBridgeTest(bridge)}
                        className="shrink-0 rounded-[7px] bg-[#1C1A17] px-3.5 py-1.5 text-xs font-medium text-[#FAF7F1] transition-colors hover:bg-[#33302A] disabled:opacity-50"
                      >
                        {bridgeTesting ? "Sending..." : "Send to Autopilot"}
                      </button>
                    </div>

                    {bridgeResult && (
                      <p className="text-xs text-[#6B655A]">{bridgeResult}</p>
                    )}
                  </div>
                )}
              </section>
            );
          })}

          {/* Google Calendar Row */}
          <section className="py-7">
            <div className="flex items-start justify-between gap-6">
              <div className="space-y-1">
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <h2
                    style={SERIF_FONT}
                    className="text-xl font-normal text-[#1C1A17]"
                  >
                    Google Calendar
                  </h2>
                  {calendarStatus?.calendarConnected && (
                    <span className="text-xs text-[#6B655A]">Connected</span>
                  )}
                </div>
                <p className="text-sm text-[#6B655A]">
                  Remember upcoming plans and let Synapse check or add events
                  for you.
                </p>
              </div>

              {!calendarStatus?.calendarConnected && (
                <div className="shrink-0 pt-1">
                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={() => void handleConnectGoogle("calendar")}
                    className="text-xs font-medium text-[#1C1A17] underline decoration-[#DCD5C7] underline-offset-4 transition-colors hover:decoration-[#1C1A17] disabled:opacity-50"
                  >
                    {signingIn ? "Connecting..." : "Connect"}
                  </button>
                </div>
              )}
            </div>

            {calendarStatus?.calendarConnected && (
              <div className="mt-5 space-y-3 rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] p-4">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={calSyncing}
                    onClick={() => void handleCalendarSync()}
                    className="inline-flex items-center gap-1.5 rounded-[7px] bg-[#1C1A17] px-3.5 py-1.5 text-xs font-medium text-[#FAF7F1] transition-colors hover:bg-[#33302A] disabled:opacity-50"
                  >
                    {calSyncing && <Loader2 className="h-3 w-3 animate-spin" />}
                    {calSyncing ? "Syncing..." : "Save Events to Memory"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNewEvent((v) => !v)}
                    className="text-xs font-medium text-[#1C1A17] underline decoration-[#DCD5C7] underline-offset-4 hover:decoration-[#1C1A17]"
                  >
                    {showNewEvent ? "Close" : "Add Event"}
                  </button>
                </div>

                {showNewEvent && (
                  <form
                    onSubmit={handleCreateEvent}
                    className="space-y-2.5 border-t border-[#DCD5C7] pt-3"
                  >
                    <input
                      type="text"
                      value={evSummary}
                      onChange={(e) => setEvSummary(e.target.value)}
                      placeholder="Event title (e.g. Study group with Alex)"
                      className={inputClass}
                      required
                    />
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <input
                        type="datetime-local"
                        value={evStart}
                        onChange={(e) => setEvStart(e.target.value)}
                        className={inputClass}
                        required
                      />
                      <input
                        type="text"
                        value={evLocation}
                        onChange={(e) => setEvLocation(e.target.value)}
                        placeholder="Place or link (optional)"
                        className={inputClass}
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={calSyncing}
                      className="rounded-[7px] bg-[#1C1A17] px-3.5 py-1.5 text-xs font-medium text-[#FAF7F1] hover:bg-[#33302A] disabled:opacity-50"
                    >
                      Save Event
                    </button>
                  </form>
                )}

                {calMsg && <p className="text-xs text-[#6B655A]">{calMsg}</p>}

                {calendarStatus.upcomingEvents.length > 0 && (
                  <div className="divide-y divide-[#DCD5C7] border-t border-[#DCD5C7] pt-1">
                    {calendarStatus.upcomingEvents.slice(0, 5).map((ev) => (
                      <div key={ev.id} className="py-2 text-xs">
                        <div className="font-medium text-[#1C1A17]">
                          {ev.summary}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#6B655A]">
                          {new Date(ev.start).toLocaleString()}
                          {ev.location ? ` · ${ev.location}` : ""}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Additional Apps & Tools (MCP Hub) */}
        <section className="py-8">
          <button
            type="button"
            onClick={() => setShowMoreApps((prev) => !prev)}
            className="flex w-full items-start justify-between gap-4 text-left"
          >
            <div>
              <h2
                style={SERIF_FONT}
                className="text-xl font-normal text-[#1C1A17]"
              >
                Other Apps &amp; Tools
              </h2>
              <p className="mt-1 text-sm text-[#6B655A]">
                Connect extra apps like Notion, Slack, or GitHub whenever you
                need them.
              </p>
            </div>
            <div className="mt-1 flex shrink-0 items-center gap-2 text-xs text-[#6B655A]">
              <span>
                {mcpServers.length > 0
                  ? `${mcpServers.length} connected`
                  : "Optional"}
              </span>
              {showMoreApps ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4" />
              )}
            </div>
          </button>

          {showMoreApps && (
            <div className="mt-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B655A]" />
                  <input
                    type="text"
                    value={presetSearch}
                    onChange={(e) => setPresetSearch(e.target.value)}
                    placeholder="Find Notion, Slack, Todoist..."
                    className="w-full rounded-[6px] border border-[#DCD5C7] bg-[#FAF7F1] py-1.5 pl-8 pr-3 text-xs text-[#1C1A17] placeholder-[#6B655A]/70 outline-none focus:border-[#1C1A17]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowMcpForm((v) => !v);
                    setMcpError(null);
                  }}
                  className="text-xs font-medium text-[#1C1A17] underline decoration-[#DCD5C7] underline-offset-4 hover:decoration-[#1C1A17]"
                >
                  {showMcpForm ? "Close form" : "Add custom app"}
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  "All",
                  "Notes & Docs",
                  "Tasks & Projects",
                  "Messaging",
                  "Data & Files",
                  "Dev & Browser",
                  "Design & Billing",
                ].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setPresetCategory(cat)}
                    className={`rounded-[6px] border px-2.5 py-1 text-[11px] transition-colors ${
                      presetCategory === cat
                        ? "border-[#1C1A17] bg-[#1C1A17] text-[#FAF7F1]"
                        : "border-[#DCD5C7] bg-[#FAF7F1] text-[#6B655A] hover:text-[#1C1A17]"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {mcpNotice && (
                <p className="text-xs text-[#6B655A]">{mcpNotice}</p>
              )}
              {mcpError && (
                <p className="text-xs text-[#8A2E24]">{mcpError}</p>
              )}

              {showMcpForm && (
                <form
                  ref={mcpFormRef}
                  onSubmit={handleAddMcp}
                  className="space-y-3 rounded-[8px] border border-[#1C1A17] bg-[#FAF7F1] p-4"
                >
                  {presetHint && (
                    <p className="text-xs text-[#6B655A]">{presetHint}</p>
                  )}
                  <div className="grid gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      value={mcpName}
                      onChange={(e) => setMcpName(e.target.value)}
                      placeholder="App name (e.g. Notion)"
                      className={inputClass}
                      required
                    />
                    <input
                      type="text"
                      value={mcpCategory}
                      onChange={(e) => setMcpCategory(e.target.value)}
                      placeholder="Group (e.g. Notes)"
                      className={inputClass}
                    />
                    <select
                      value={mcpTransport}
                      onChange={(e) =>
                        setMcpTransport(e.target.value as McpTransportType)
                      }
                      className={inputClass}
                    >
                      <option value="stdio">Local app</option>
                      <option value="http">Web link (HTTP)</option>
                      <option value="sse">Web stream (SSE)</option>
                    </select>
                  </div>

                  {mcpTransport === "stdio" ? (
                    <div className="space-y-2.5">
                      <div className="grid gap-3 sm:grid-cols-3">
                        <input
                          type="text"
                          value={mcpCommand}
                          onChange={(e) => setMcpCommand(e.target.value)}
                          placeholder="Command (e.g. npx)"
                          className={inputClass}
                          required
                        />
                        <input
                          type="text"
                          value={mcpArgs}
                          onChange={(e) => setMcpArgs(e.target.value)}
                          placeholder="Options"
                          className={`sm:col-span-2 ${inputClass}`}
                        />
                      </div>
                      <textarea
                        rows={2}
                        value={mcpEnvText}
                        onChange={(e) => setMcpEnvText(e.target.value)}
                        placeholder="Optional keys, one per line: KEY=VALUE"
                        className={inputClass}
                      />
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <input
                        type="text"
                        value={mcpUrl}
                        onChange={(e) => setMcpUrl(e.target.value)}
                        placeholder="Web address (https://...)"
                        className={inputClass}
                        required
                      />
                      <textarea
                        rows={2}
                        value={mcpHeadersText}
                        onChange={(e) => setMcpHeadersText(e.target.value)}
                        placeholder="Optional headers, one per line: Authorization: Bearer ..."
                        className={inputClass}
                      />
                    </div>
                  )}

                  <div className="flex justify-end gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowMcpForm(false)}
                      className="text-xs text-[#6B655A] hover:text-[#1C1A17]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={mcpBusy}
                      className="inline-flex items-center gap-1.5 rounded-[7px] bg-[#1C1A17] px-3.5 py-1.5 text-xs font-medium text-[#FAF7F1] hover:bg-[#33302A] disabled:opacity-50"
                    >
                      {mcpBusy && <Loader2 className="h-3 w-3 animate-spin" />}
                      Connect App
                    </button>
                  </div>
                </form>
              )}

              <div className="grid gap-2.5 sm:grid-cols-2">
                {mcpPresets
                  .filter((p) => {
                    if (
                      presetCategory !== "All" &&
                      p.category !== presetCategory
                    ) {
                      return false;
                    }
                    const q = presetSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      p.name.toLowerCase().includes(q) ||
                      p.description.toLowerCase().includes(q) ||
                      p.category.toLowerCase().includes(q)
                    );
                  })
                  .map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPreset(preset)}
                      className="flex flex-col justify-between rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] p-3 text-left transition-colors hover:border-[#1C1A17]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[#1C1A17]">
                          {preset.name}
                        </span>
                        <span className="text-[11px] text-[#6B655A]">Add</span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-[11px] text-[#6B655A]">
                        {preset.description}
                      </p>
                    </button>
                  ))}
              </div>

              {/* Connected MCP Servers */}
              <div className="divide-y divide-[#DCD5C7] border-t border-[#DCD5C7]">
                {mcpServers.length === 0 ? (
                  <p className="py-4 text-xs text-[#6B655A]">
                    No extra apps added yet. Pick one above whenever you want to
                    connect another tool.
                  </p>
                ) : (
                  mcpServers.map((srv) => (
                    <div key={srv.id} className="py-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-baseline gap-2.5">
                          <span className="text-sm font-medium text-[#1C1A17]">
                            {srv.name}
                          </span>
                          <span className="text-xs text-[#6B655A]">
                            {srv.enabled ? "Connected" : "Paused"} ·{" "}
                            {srv.tools.length} action(s)
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-xs">
                          {srv.pendingAuthUrl && (
                            <a
                              href={srv.pendingAuthUrl}
                              className="font-medium text-[#1C1A17] underline decoration-[#DCD5C7] underline-offset-4 hover:decoration-[#1C1A17]"
                            >
                              Sign in
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={mcpBusy}
                            onClick={() =>
                              void onMcpAction({
                                action: "discover",
                                serverId: srv.id,
                              }).catch((err) =>
                                setMcpError(
                                  err instanceof Error
                                    ? err.message
                                    : "Refresh failed"
                                )
                              )
                            }
                            className="text-[#6B655A] hover:text-[#1C1A17]"
                          >
                            Refresh
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void onMcpAction({
                                action: "toggle",
                                serverId: srv.id,
                              })
                            }
                            className="text-[#6B655A] hover:text-[#1C1A17]"
                          >
                            {srv.enabled ? "Pause" : "Resume"}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void onMcpAction({
                                action: "delete",
                                serverId: srv.id,
                              })
                            }
                            className="text-[#6B655A] hover:text-[#1C1A17]"
                          >
                            Remove
                          </button>
                        </div>
                      </div>

                      {srv.lastError && (
                        <p className="mt-1.5 text-xs text-[#6B655A]">
                          {srv.lastError}
                        </p>
                      )}

                      {srv.tools.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {srv.tools.map((tool) => (
                            <button
                              key={tool.name}
                              type="button"
                              onClick={() => {
                                setRunningTool({
                                  serverId: srv.id,
                                  toolName: tool.name,
                                });
                                setToolArgsJson("{}");
                                setToolResult(null);
                              }}
                              title={tool.description}
                              className="rounded-[6px] border border-[#DCD5C7] bg-[#FAF7F1] px-2 py-1 text-[11px] text-[#6B655A] transition-colors hover:border-[#1C1A17] hover:text-[#1C1A17]"
                            >
                              {tool.name}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {runningTool && (
                <form
                  onSubmit={handleRunMcpTool}
                  className="space-y-3 rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] p-4"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#1C1A17]">
                      Run: {runningTool.toolName}
                    </span>
                    <button
                      type="button"
                      onClick={() => setRunningTool(null)}
                      className="text-[#6B655A] hover:text-[#1C1A17]"
                    >
                      Close
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={toolArgsJson}
                    onChange={(e) => setToolArgsJson(e.target.value)}
                    placeholder='{"channelId": "..."}'
                    className={inputClass}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="flex items-center gap-2 text-xs text-[#6B655A]">
                      <input
                        type="checkbox"
                        checked={toolIngest}
                        onChange={(e) => setToolIngest(e.target.checked)}
                        className="accent-[#1C1A17]"
                      />
                      Also save result to memory
                    </label>
                    <button
                      type="submit"
                      disabled={mcpBusy}
                      className="rounded-[7px] bg-[#1C1A17] px-3.5 py-1.5 text-xs font-medium text-[#FAF7F1] hover:bg-[#33302A] disabled:opacity-50"
                    >
                      Run
                    </button>
                  </div>
                  {toolResult !== null && (
                    <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-[6px] border border-[#DCD5C7] bg-[#F2EEE6] p-3 text-[11px] text-[#1C1A17]">
                      {toolResult}
                    </pre>
                  )}
                </form>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
