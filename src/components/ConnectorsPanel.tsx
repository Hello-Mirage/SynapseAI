"use client";

import { useState } from "react";
import {
  AlertCircle,
  Blocks,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Mail,
  MessageCircle,
  Play,
  Plus,
  Power,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Unplug,
  Wrench,
} from "lucide-react";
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
  }) => Promise<{
    fetched: number;
    ingested: number;
    skipped: number;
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

function GoogleLogo() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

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

function parseKeyValueLines(raw: string, separator: "=" | ":"): Record<string, string> {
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
  const [maxResults, setMaxResults] = useState(10);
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
  } | null>(null);

  // Google Calendar state
  const [calSyncing, setCalSyncing] = useState(false);
  const [calMsg, setCalMsg] = useState<string | null>(null);
  const [showNewEvent, setShowNewEvent] = useState(false);
  const [evSummary, setEvSummary] = useState("");
  const [evStart, setEvStart] = useState("");
  const [evLocation, setEvLocation] = useState("");

  // Universal MCP Hub state
  const [presetCategory, setPresetCategory] = useState<string>("All");
  const [presetSearch, setPresetSearch] = useState<string>("");
  const [presetHint, setPresetHint] = useState<string>("");
  const [showMcpForm, setShowMcpForm] = useState(false);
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

  const handleSync = async () => {
    setSyncing(true);
    setSyncError(null);
    try {
      const res = await onSyncGmail({ maxResults, query });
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
        `Synced ${res.fetched} event(s) (${res.ingested} new distilled into MemRooms).`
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
      setCalMsg("Created Google Calendar event & saved to MemRooms.");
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
          "Server saved! Click 'Authorize via OAuth' on the server card below to sign in."
        );
        setShowMcpForm(false);
      } else if (res.discoverError) {
        setMcpError(`Server saved, but discovery returned: ${res.discoverError}`);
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
      setMcpError(err instanceof Error ? err.message : "Failed to add MCP.");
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
        err instanceof Error ? err.message : "MCP tool call failed."
      );
    } finally {
      setMcpBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto px-6 py-6">
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <div>
          <h1 className="text-xl font-semibold text-ink">
            Synapse Connectors (Google + Universal MCP Hub)
          </h1>
          <p className="mt-1 text-sm text-quiet">
            Connect optional Google services (Gmail &amp; Google Calendar) and
            plug in any external app via <strong>MCP</strong> (Discord, Slack,
            GitHub, Notion, Linear, Filesystem, or custom servers).
          </p>
        </div>

        {(oauthNotice || authError) && (
          <div
            className={`flex items-start gap-2.5 rounded-lg border p-3.5 text-xs ${
              oauthNotice?.type === "success" && !authError
                ? "border-line bg-card text-ink"
                : "border-line bg-card text-ink"
            }`}
          >
            {oauthNotice?.type === "success" && !authError ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
            )}
            <span>{authError ?? oauthNotice?.message}</span>
          </div>
        )}

        {/* Google Services: Gmail + Google Calendar */}
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Gmail Card */}
          <section className="rounded-lg border border-line bg-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-card text-quiet">
                  <Mail className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-ink">Gmail</h2>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        gmailStatus?.connected
                          ? "bg-card text-ink"
                          : "bg-card text-quiet"
                      }`}
                    >
                      {gmailStatus?.connected ? "Connected" : "Optional"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-quiet">
                    Distill inbox messages into MemRooms via{" "}
                    <code className="text-quiet">gmail.readonly</code>.
                  </p>
                </div>
              </div>

              {!gmailStatus?.connected ? (
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => void handleConnectGoogle("all")}
                  className="inline-flex items-center gap-2 rounded-lg bg-ink px-3.5 py-2 text-xs font-semibold text-paper hover:opacity-90 disabled:opacity-60"
                >
                  {signingIn ? (
                    <Loader2 className="h-4 w-4 animate-spin text-paper" />
                  ) : (
                    <GoogleLogo />
                  )}
                  Sign in with Google
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void onDisconnectGmail()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs text-quiet hover:bg-card hover:text-ink"
                >
                  <Unplug className="h-3.5 w-3.5" />
                  Disconnect
                </button>
              )}
            </div>

            {gmailStatus?.connected && (
              <div className="mt-4 space-y-3 border-t border-line pt-3">
                <div className="text-xs text-quiet">
                  Account:{" "}
                  <span className="text-ink">
                    {gmailStatus.email ?? "Connected"}
                  </span>{" "}
                  · {gmailStatus.ingestedCount} ingested
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="newer_than:14d"
                    className="min-w-36 flex-1 rounded-lg border border-line bg-paper px-3 py-1.5 text-xs text-ink outline-none focus:border-ink"
                  />
                  <input
                    type="number"
                    min={1}
                    max={25}
                    value={maxResults}
                    onChange={(e) => setMaxResults(Number(e.target.value) || 10)}
                    className="w-16 rounded-lg border border-line bg-paper px-2 py-1.5 text-xs text-ink outline-none focus:border-ink"
                  />
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={() => void handleSync()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-paper hover:opacity-90 disabled:opacity-50"
                  >
                    {syncing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    Sync
                  </button>
                </div>
                {syncError && (
                  <div className="text-xs text-ink">{syncError}</div>
                )}
                {syncResult && (
                  <div className="text-xs text-ink">
                    Fetched {syncResult.fetched}, distilled {syncResult.ingested}{" "}
                    new, skipped {syncResult.skipped}.
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Google Calendar Card */}
          <section className="rounded-lg border border-line bg-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-card text-quiet">
                  <Calendar className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-ink">
                      Google Calendar
                    </h2>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        calendarStatus?.calendarConnected
                          ? "bg-card text-ink"
                          : "bg-card text-quiet"
                      }`}
                    >
                      {calendarStatus?.calendarConnected
                        ? "Connected"
                        : "Optional"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-quiet">
                    Sync meetings into MemRooms and let Synapse Agent schedule
                    or query your calendar.
                  </p>
                </div>
              </div>

              {!calendarStatus?.calendarConnected && (
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => void handleConnectGoogle("calendar")}
                  className="inline-flex items-center gap-2 rounded-lg bg-ink px-3.5 py-2 text-xs font-semibold text-paper hover:opacity-90 disabled:opacity-60"
                >
                  <GoogleLogo />
                  {gmailStatus?.connected ? "Grant Calendar" : "Connect Calendar"}
                </button>
              )}
            </div>

            {calendarStatus?.calendarConnected && (
              <div className="mt-4 space-y-3 border-t border-line pt-3">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={calSyncing}
                    onClick={() => void handleCalendarSync()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-paper hover:opacity-90 disabled:opacity-50"
                  >
                    {calSyncing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    Sync Events → MemRooms
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNewEvent((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs text-ink hover:bg-card"
                  >
                    <CalendarPlus className="h-3.5 w-3.5" />
                    Quick Schedule
                  </button>
                </div>

                {showNewEvent && (
                  <form
                    onSubmit={handleCreateEvent}
                    className="space-y-2 rounded-lg border border-line bg-paper p-3"
                  >
                    <input
                      type="text"
                      value={evSummary}
                      onChange={(e) => setEvSummary(e.target.value)}
                      placeholder="Event title (e.g. Design Sync with Alex)"
                      className="w-full rounded-lg border border-line bg-card px-2.5 py-1.5 text-xs text-ink outline-none focus:border-ink"
                      required
                    />
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input
                        type="datetime-local"
                        value={evStart}
                        onChange={(e) => setEvStart(e.target.value)}
                        className="rounded-lg border border-line bg-card px-2.5 py-1.5 text-xs text-ink outline-none focus:border-ink"
                        required
                      />
                      <input
                        type="text"
                        value={evLocation}
                        onChange={(e) => setEvLocation(e.target.value)}
                        placeholder="Location / Meet link (optional)"
                        className="rounded-lg border border-line bg-card px-2.5 py-1.5 text-xs text-ink outline-none focus:border-ink"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={calSyncing}
                      className="rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-paper hover:opacity-90"
                    >
                      Create Event
                    </button>
                  </form>
                )}

                {calMsg && <div className="text-xs text-quiet">{calMsg}</div>}

                {calendarStatus.upcomingEvents.length > 0 && (
                  <div className="max-h-36 space-y-1.5 overflow-y-auto">
                    {calendarStatus.upcomingEvents.slice(0, 5).map((ev) => (
                      <div
                        key={ev.id}
                        className="rounded-lg border border-line bg-paper px-2.5 py-1.5 text-xs"
                      >
                        <div className="font-medium text-ink">
                          {ev.summary}
                        </div>
                        <div className="text-[11px] text-quiet">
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

        {showSetupPrompt && !gmailStatus?.connected && (
          <form
            onSubmit={handleSaveAndSignIn}
            className="space-y-3 rounded-lg border border-line bg-card p-4"
          >
            <div className="text-xs font-medium text-ink">
              One-time Google Sign-In Client ID (optional — only needed for
              Gmail / Google Calendar)
            </div>
            <p className="text-[11px] leading-relaxed text-quiet">
              Add <code className="text-quiet">http://localhost:3000</code>{" "}
              to Authorized JavaScript origins (and{" "}
              <code className="text-quiet">
                {gmailStatus?.redirectUri ??
                  "http://localhost:3000/api/gmail/callback"}
              </code>{" "}
              if adding a Client Secret).
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={clientIdInput}
                onChange={(e) => setClientIdInput(e.target.value)}
                placeholder="Google OAuth Client ID (required)"
                className="rounded-lg border border-line bg-paper px-3 py-2 text-xs text-ink outline-none focus:border-ink"
                required
              />
              <input
                type="password"
                value={clientSecretInput}
                onChange={(e) => setClientSecretInput(e.target.value)}
                placeholder="Client Secret (optional)"
                className="rounded-lg border border-line bg-paper px-3 py-2 text-xs text-ink outline-none focus:border-ink"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSetupPrompt(false)}
                className="rounded-lg border border-line px-3 py-1.5 text-xs text-quiet hover:bg-card"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={signingIn}
                className="inline-flex items-center gap-2 rounded-lg bg-ink px-3.5 py-1.5 text-xs font-semibold text-paper hover:opacity-90"
              >
                <GoogleLogo />
                Continue with Google
              </button>
            </div>
          </form>
        )}

        {/* Universal MCP Client Hub */}
        <section className="rounded-lg border border-line bg-card p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                <Blocks className="h-5 w-5 text-quiet" />
                Universal MCP Hub (Connect Any App via MCP)
              </h2>
              <p className="mt-1 text-xs text-quiet">
                Add stdio or HTTP/SSE MCP servers (Discord, Slack, GitHub,
                Notion, Linear, Filesystem, or any custom MCP). Discovered tools
                automatically become available to your Synapse Agent.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowMcpForm((v) => !v);
                setMcpError(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3.5 py-2 text-xs font-medium text-paper hover:opacity-90"
            >
              <Plus className="h-4 w-4" />
              Add Custom MCP
            </button>
          </div>

          {/* Categorized Presets Catalog */}
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-quiet">
                Service Catalog ({mcpPresets.length} Ready Presets)
              </div>
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-quiet" />
                <input
                  type="text"
                  value={presetSearch}
                  onChange={(e) => setPresetSearch(e.target.value)}
                  placeholder="Filter Notion, Jira, Todoist..."
                  className="w-full rounded-lg border border-line bg-paper py-1.5 pl-8 pr-2.5 text-xs text-ink placeholder:text-quiet outline-none focus:border-ink"
                />
              </div>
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
                  className={`rounded-full px-2.5 py-1 text-[11px] transition ${
                    presetCategory === cat
                      ? "bg-ink text-paper"
                      : "bg-card text-quiet hover:bg-card hover:text-ink"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {mcpPresets
                .filter((p) => {
                  if (presetCategory !== "All" && p.category !== presetCategory) {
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
                    className="flex flex-col justify-between rounded-lg border border-line bg-paper p-3 text-left transition hover:border-ink hover:bg-card"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-ink">
                          + {preset.name}
                        </span>
                        <span className="rounded bg-card px-1.5 py-0.5 text-[10px] text-quiet">
                          {preset.supportsOAuth
                            ? "OAuth"
                            : preset.transport === "stdio"
                            ? "Local"
                            : "HTTP"}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-[11px] text-quiet">
                        {preset.description}
                      </p>
                    </div>
                  </button>
                ))}
            </div>
          </div>

          {mcpNotice && (
            <div className="mt-3 rounded-lg border border-line bg-card p-2.5 text-xs text-ink">
              {mcpNotice}
            </div>
          )}

          {mcpError && (
            <div className="mt-3 rounded-lg border border-line bg-card p-2.5 text-xs text-ink">
              {mcpError}
            </div>
          )}

          {showMcpForm && (
            <form
              onSubmit={handleAddMcp}
              className="mt-4 space-y-3 rounded-lg border border-line bg-paper p-4"
            >
              {presetHint && (
                <div className="rounded-lg border border-line bg-card px-3 py-2 text-[11px] text-ink">
                  {presetHint}
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  value={mcpName}
                  onChange={(e) => setMcpName(e.target.value)}
                  placeholder="Server Name (e.g. Discord)"
                  className="rounded-lg border border-line bg-card px-3 py-2 text-xs text-ink outline-none focus:border-ink"
                  required
                />
                <input
                  type="text"
                  value={mcpCategory}
                  onChange={(e) => setMcpCategory(e.target.value)}
                  placeholder="Category (e.g. Messaging)"
                  className="rounded-lg border border-line bg-card px-3 py-2 text-xs text-ink outline-none focus:border-ink"
                />
                <select
                  value={mcpTransport}
                  onChange={(e) =>
                    setMcpTransport(e.target.value as McpTransportType)
                  }
                  className="rounded-lg border border-line bg-card px-3 py-2 text-xs text-ink outline-none focus:border-ink"
                >
                  <option value="stdio">stdio (Local npx / binary)</option>
                  <option value="http">Streamable HTTP (Remote MCP)</option>
                  <option value="sse">SSE (Legacy Remote MCP)</option>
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
                      className="rounded-lg border border-line bg-card px-3 py-2 font-mono text-xs text-ink outline-none focus:border-ink"
                      required
                    />
                    <input
                      type="text"
                      value={mcpArgs}
                      onChange={(e) => setMcpArgs(e.target.value)}
                      placeholder="Args (e.g. -y @iqai/mcp-discord)"
                      className="sm:col-span-2 rounded-lg border border-line bg-card px-3 py-2 font-mono text-xs text-ink outline-none focus:border-ink"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={mcpEnvText}
                    onChange={(e) => setMcpEnvText(e.target.value)}
                    placeholder="Env vars, one per line: KEY=VALUE (e.g. DISCORD_TOKEN=...)"
                    className="w-full rounded-lg border border-line bg-card px-3 py-2 font-mono text-xs text-ink outline-none focus:border-ink"
                  />
                </div>
              ) : (
                <div className="space-y-2.5">
                  <input
                    type="text"
                    value={mcpUrl}
                    onChange={(e) => setMcpUrl(e.target.value)}
                    placeholder="Remote MCP URL (e.g. https://mcp.slack.com/mcp)"
                    className="w-full rounded-lg border border-line bg-card px-3 py-2 font-mono text-xs text-ink outline-none focus:border-ink"
                    required
                  />
                  <textarea
                    rows={2}
                    value={mcpHeadersText}
                    onChange={(e) => setMcpHeadersText(e.target.value)}
                    placeholder="HTTP Headers, one per line: Authorization: Bearer ..."
                    className="w-full rounded-lg border border-line bg-card px-3 py-2 font-mono text-xs text-ink outline-none focus:border-ink"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowMcpForm(false)}
                  className="rounded-lg border border-line px-3 py-1.5 text-xs text-quiet hover:bg-card"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={mcpBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-4 py-1.5 text-xs font-medium text-paper hover:opacity-90 disabled:opacity-50"
                >
                  {mcpBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Connect &amp; Discover Tools
                </button>
              </div>
            </form>
          )}

          {/* Connected MCP Servers */}
          <div className="mt-4 space-y-3">
            {mcpServers.length === 0 ? (
              <div className="rounded-lg border border-dashed border-line p-5 text-center text-xs text-quiet">
                No MCP servers connected yet. Pick a preset above or click{" "}
                <strong>Add Custom MCP</strong> to connect Discord, Slack,
                GitHub, Notion, Linear, or any other tool.
              </div>
            ) : (
              mcpServers.map((srv) => (
                <div
                  key={srv.id}
                  className="rounded-lg border border-line bg-paper p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink">
                        {srv.name}
                      </span>
                      <span className="rounded bg-card px-2 py-0.5 font-mono text-[10px] text-quiet">
                        {srv.transport}
                      </span>
                      <span className="rounded bg-card px-2 py-0.5 text-[10px] text-quiet">
                        {srv.tools.length} tool(s)
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {srv.pendingAuthUrl && (
                        <a
                          href={srv.pendingAuthUrl}
                          className="inline-flex items-center gap-1 rounded-lg bg-ink px-2.5 py-1 text-[11px] font-medium text-paper hover:opacity-90"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Authorize via OAuth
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
                                : "Discovery failed"
                            )
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[11px] text-quiet hover:bg-card"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Refresh Tools
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void onMcpAction({
                            action: "toggle",
                            serverId: srv.id,
                          })
                        }
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] ${
                          srv.enabled
                            ? "border-line bg-card text-ink"
                            : "border-line text-quiet"
                        }`}
                      >
                        <Power className="h-3 w-3" />
                        {srv.enabled ? "Enabled" : "Paused"}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void onMcpAction({
                            action: "delete",
                            serverId: srv.id,
                          })
                        }
                        className="rounded-lg p-1.5 text-quiet hover:bg-card hover:text-ink"
                        aria-label={`Remove ${srv.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {srv.lastError && (
                    <div className="mt-2 text-[11px] text-ink">
                      Last error: {srv.lastError}
                    </div>
                  )}

                  {srv.tools.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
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
                          className="inline-flex items-center gap-1 rounded-md border border-line bg-card px-2 py-1 font-mono text-[11px] text-quiet hover:border-ink hover:text-ink"
                        >
                          <Wrench className="h-3 w-3 text-quiet" />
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
              className="mt-4 space-y-2.5 rounded-lg border border-line bg-paper p-4"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono text-quiet">
                  Run MCP Tool: {runningTool.toolName}
                </span>
                <button
                  type="button"
                  onClick={() => setRunningTool(null)}
                  className="text-quiet hover:text-ink"
                >
                  Close
                </button>
              </div>
              <textarea
                rows={2}
                value={toolArgsJson}
                onChange={(e) => setToolArgsJson(e.target.value)}
                placeholder='{"channelId": "..."}'
                className="w-full rounded-lg border border-line bg-card px-3 py-2 font-mono text-xs text-ink outline-none focus:border-ink"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-xs text-quiet">
                  <input
                    type="checkbox"
                    checked={toolIngest}
                    onChange={(e) => setToolIngest(e.target.checked)}
                    className="accent-ink"
                  />
                  Also distill output into MemRooms
                </label>
                <button
                  type="submit"
                  disabled={mcpBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3.5 py-1.5 text-xs font-medium text-paper hover:opacity-90"
                >
                  <Play className="h-3 w-3" />
                  Execute Tool
                </button>
              </div>
              {toolResult !== null && (
                <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-card p-3 font-mono text-[11px] text-ink">
                  {toolResult}
                </pre>
              )}
            </form>
          )}
        </section>

        {/* Upcoming Channels */}
        <div>
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-quiet">
            Next Messaging Bridges
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-line bg-card p-4 opacity-85">
              <div className="flex items-center justify-between">
                <MessageCircle className="h-5 w-5 text-ink" />
                <span className="rounded-full bg-card px-2 py-0.5 text-[10px] text-quiet">
                  Next
                </span>
              </div>
              <h3 className="mt-3 text-sm font-semibold text-ink">
                WhatsApp (Mautrix Bridge)
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-quiet">
                Route Matrix/Mautrix-WhatsApp bridge events straight into
                MemRooms.
              </p>
            </div>

            <div className="rounded-lg border border-line bg-card p-4 opacity-85">
              <div className="flex items-center justify-between">
                <Send className="h-5 w-5 text-quiet" />
                <span className="rounded-full bg-card px-2 py-0.5 text-[10px] text-quiet">
                  Next
                </span>
              </div>
              <h3 className="mt-3 text-sm font-semibold text-ink">
                Telegram Connector
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-quiet">
                Ingest DMs, saved messages, and channels via Telegram or
                Telegram MCP.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
