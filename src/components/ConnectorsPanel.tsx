"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Mail,
  MessageCircle,
  Mic,
  RefreshCw,
  Send,
  Settings,
  Unplug,
} from "lucide-react";
import { GmailStatus, MemRoom, MemShard } from "@/types/synapse";

interface ConnectorsPanelProps {
  gmailStatus: GmailStatus | null;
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
  onDisconnectGmail: () => Promise<void>;
  onOpenSettings: () => void;
}

export function ConnectorsPanel({
  gmailStatus,
  oauthNotice,
  onSyncGmail,
  onDisconnectGmail,
  onOpenSettings,
}: ConnectorsPanelProps) {
  const [query, setQuery] = useState("newer_than:14d");
  const [maxResults, setMaxResults] = useState(10);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncResult, setSyncResult] = useState<{
    fetched: number;
    ingested: number;
    skipped: number;
    createdShards: MemShard[];
    touchedRooms: MemRoom[];
  } | null>(null);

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

  return (
    <div className="flex h-full flex-col overflow-y-auto px-6 py-6">
      <div className="mx-auto w-full max-w-4xl space-y-6">
        <div>
          <h1 className="text-xl font-semibold text-white">
            Synapse Connectors
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Step 1 connects Gmail via OAuth and distills incoming emails into
            MemRooms. Future steps plug in WhatsApp (Mautrix), Telegram, and
            the Tauri voice hotkey client.
          </p>
        </div>

        {oauthNotice && (
          <div
            className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs ${
              oauthNotice.type === "success"
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                : "border-rose-500/40 bg-rose-500/10 text-rose-200"
            }`}
          >
            {oauthNotice.type === "success" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            )}
            <span>{oauthNotice.message}</span>
          </div>
        )}

        <section className="rounded-2xl border border-indigo-500/30 bg-[#111118] p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300">
                <Mail className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-white">
                    Gmail API (OAuth 2.0)
                  </h2>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      gmailStatus?.connected
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-white/10 text-zinc-400"
                    }`}
                  >
                    {gmailStatus?.connected ? "Connected" : "Step 1 Active"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-zinc-400">
                  Reads messages via{" "}
                  <code className="text-indigo-300">gmail.readonly</code> and
                  dissects each email into MemRooms shards without storing raw
                  email blobs.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!gmailStatus?.oauthConfigured ? (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-500"
                >
                  <Settings className="h-3.5 w-3.5" />
                  Configure Google OAuth Keys
                </button>
              ) : !gmailStatus.connected ? (
                <a
                  href="/api/gmail/auth"
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-indigo-500"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Connect Gmail Account
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => void onDisconnectGmail()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-300 hover:bg-white/5 hover:text-rose-300"
                >
                  <Unplug className="h-3.5 w-3.5" />
                  Disconnect
                </button>
              )}
            </div>
          </div>

          <div className="mt-4 grid gap-3 rounded-xl border border-white/10 bg-[#09090d] p-3.5 text-xs sm:grid-cols-3">
            <div>
              <div className="text-zinc-500">Account</div>
              <div className="mt-0.5 font-medium text-zinc-200">
                {gmailStatus?.email ?? "Not connected"}
              </div>
            </div>
            <div>
              <div className="text-zinc-500">Redirect URI</div>
              <div className="mt-0.5 truncate font-mono text-[11px] text-indigo-300">
                {gmailStatus?.redirectUri ??
                  "http://localhost:3000/api/gmail/callback"}
              </div>
            </div>
            <div>
              <div className="text-zinc-500">Emails Distilled</div>
              <div className="mt-0.5 font-medium text-zinc-200">
                {gmailStatus?.ingestedCount ?? 0} ingested
                {gmailStatus?.lastSyncAt
                  ? ` · Last sync ${new Date(
                      gmailStatus.lastSyncAt
                    ).toLocaleTimeString()}`
                  : ""}
              </div>
            </div>
          </div>

          {gmailStatus?.connected && (
            <div className="mt-4 space-y-3 border-t border-white/10 pt-4">
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-48 flex-1">
                  <label className="mb-1 block text-[11px] text-zinc-400">
                    Gmail Search Filter
                  </label>
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="e.g. newer_than:14d or is:unread"
                    className="w-full rounded-lg border border-white/10 bg-[#09090d] px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="w-28">
                  <label className="mb-1 block text-[11px] text-zinc-400">
                    Max Emails
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    value={maxResults}
                    onChange={(e) => setMaxResults(Number(e.target.value) || 10)}
                    className="w-full rounded-lg border border-white/10 bg-[#09090d] px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
                  />
                </div>
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void handleSync()}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-emerald-500 disabled:opacity-50"
                >
                  {syncing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  {syncing ? "Distilling Inbox..." : "Sync & Distill to MemRooms"}
                </button>
              </div>

              {syncError && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-200">
                  {syncError}
                </div>
              )}

              {syncResult && (
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] p-3 text-xs">
                  <div className="font-medium text-emerald-300">
                    Sync Complete: fetched {syncResult.fetched}, distilled{" "}
                    {syncResult.ingested} new email(s), skipped{" "}
                    {syncResult.skipped} duplicate(s).
                  </div>
                  {syncResult.touchedRooms.length > 0 && (
                    <div className="mt-1.5 text-zinc-300">
                      Updated MemRooms:{" "}
                      {syncResult.touchedRooms.map((r) => r.name).join(", ")}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        <div>
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Upcoming Synapse Pipeline Modules
          </h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-white/10 bg-[#111117] p-4 opacity-80">
              <div className="flex items-center justify-between">
                <MessageCircle className="h-5 w-5 text-emerald-400" />
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-zinc-400">
                  Step 2
                </span>
              </div>
              <h3 className="mt-3 text-sm font-semibold text-white">
                WhatsApp (Mautrix Bridge)
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                Connect Matrix/Mautrix-WhatsApp bridge webhooks to route chat
                threads into MemRooms automatically.
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#111117] p-4 opacity-80">
              <div className="flex items-center justify-between">
                <Send className="h-5 w-5 text-sky-400" />
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-zinc-400">
                  Step 3
                </span>
              </div>
              <h3 className="mt-3 text-sm font-semibold text-white">
                Telegram Connector
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                Ingest personal channels, saved messages, and trigger Synapse
                automations directly from Telegram.
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#111117] p-4 opacity-80">
              <div className="flex items-center justify-between">
                <Mic className="h-5 w-5 text-violet-400" />
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-zinc-400">
                  Step 4
                </span>
              </div>
              <h3 className="mt-3 text-sm font-semibold text-white">
                Tauri Voice Hotkey Client
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                Global OS hotkey voice recorder built with Tauri that streams
                transcribed intents straight to your Synapse Agent.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
