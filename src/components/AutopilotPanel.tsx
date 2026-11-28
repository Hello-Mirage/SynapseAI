"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  Calendar,
  Check,
  Copy,
  Loader2,
  Play,
  Power,
  RefreshCw,
  Send,
  Trash2,
  Webhook,
  Zap,
} from "lucide-react";
import { AutopilotPublicState, AutopilotRules } from "@/types/synapse";

interface AutopilotPanelProps {
  state: AutopilotPublicState;
  onRefresh: () => Promise<void>;
  onAction: (payload: Record<string, unknown>) => Promise<void>;
}

export function AutopilotPanel({
  state,
  onRefresh,
  onAction,
}: AutopilotPanelProps) {
  const [busy, setBusy] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [simFrom, setSimFrom] = useState("sarah@acmecorp.com");
  const [simSubject, setSimSubject] = useState(
    "Meeting: Q4 Cloud Budget Review"
  );
  const [simBody, setSimBody] = useState(
    "Hi! Let's schedule a meeting tomorrow at 3:00 PM on Google Meet to finalize the Q4 cloud budget and Stripe invoice #4821."
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      void onRefresh();
    }, 4000);
    return () => clearInterval(timer);
  }, [onRefresh]);

  const runAction = async (payload: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await onAction(payload);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Autopilot action failed."
      );
    } finally {
      setBusy(false);
    }
  };

  const toggleRule = (key: keyof AutopilotRules) => {
    void runAction({
      action: "update",
      rules: { [key]: !state.rules[key] },
    });
  };

  const handleCopyWebhook = async () => {
    const snippet = `curl -X POST http://localhost:3000/api/autopilot/webhook \\\n  -H "Authorization: Bearer ${state.webhookSecret}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"from":"whatsapp-bridge","subject":"Client Call","body":"Sync tomorrow at 4pm about project launch"}'`;
    await navigator.clipboard.writeText(snippet);
    setCopiedSecret(true);
    setTimeout(() => setCopiedSecret(false), 1800);
  };

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!simBody.trim()) return;
    await runAction({
      action: "simulate",
      from: simFrom.trim(),
      subject: simSubject.trim(),
      body: simBody.trim(),
    });
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto px-6 py-6">
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-white">
              Synapse Autopilot (Event Triggers)
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              Automatically triggers on incoming emails, calendar updates, and
              external webhooks — distilling context into MemRooms, scheduling
              Calendar events, and running enabled MCP actions.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void runAction({ action: "run-now" })}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/10 disabled:opacity-50"
            >
              {busy || state.isTicking ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
              ) : (
                <Play className="h-3.5 w-3.5 text-indigo-400" />
              )}
              Run Trigger Check Now
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction({ action: "toggle", enabled: !state.enabled })
              }
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
                state.enabled
                  ? "bg-emerald-600 text-white hover:bg-emerald-500"
                  : "bg-indigo-600 text-white hover:bg-indigo-500"
              }`}
            >
              <Power className="h-3.5 w-3.5" />
              {state.enabled ? "Autopilot ON" : "Enable Autopilot"}
            </button>
          </div>
        </div>

        {(error || state.lastError) && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
            {error ?? state.lastError}
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          {/* Rules & Poll Schedule */}
          <section className="rounded-2xl border border-indigo-500/30 bg-[#111118] p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Zap className="h-4 w-4 text-amber-400" />
              Automation Rules &amp; Polling
            </h2>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">
                  Background Poll Interval
                </label>
                <select
                  value={state.pollIntervalSec}
                  onChange={(e) =>
                    void runAction({
                      action: "update",
                      pollIntervalSec: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#09090d] px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
                >
                  <option value={30}>Every 30 seconds</option>
                  <option value={60}>Every 1 minute</option>
                  <option value={120}>Every 2 minutes</option>
                  <option value={300}>Every 5 minutes</option>
                  <option value={900}>Every 15 minutes</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">
                  Gmail Watch Query
                </label>
                <input
                  type="text"
                  defaultValue={state.gmailQuery}
                  onBlur={(e) => {
                    if (e.target.value !== state.gmailQuery) {
                      void runAction({
                        action: "update",
                        gmailQuery: e.target.value,
                      });
                    }
                  }}
                  className="w-full rounded-lg border border-white/10 bg-[#09090d] px-3 py-2 font-mono text-xs text-white outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="mt-4 space-y-2">
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-white/10 bg-[#09090d] p-3 text-xs">
                <input
                  type="checkbox"
                  checked={state.rules.autoDistillToMemRooms}
                  onChange={() => toggleRule("autoDistillToMemRooms")}
                  className="mt-0.5 accent-indigo-500"
                />
                <div>
                  <div className="font-medium text-white">
                    Auto-Distill Everything into MemRooms
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    Dissects every incoming email, calendar event, or webhook
                    into subjects, objects, nouns, time anchors, and ties.
                  </div>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-white/10 bg-[#09090d] p-3 text-xs">
                <input
                  type="checkbox"
                  checked={state.rules.autoScheduleCalendar}
                  onChange={() => toggleRule("autoScheduleCalendar")}
                  className="mt-0.5 accent-indigo-500"
                />
                <div>
                  <div className="font-medium text-white">
                    Auto-Add Meetings &amp; Deadlines to Google Calendar
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    Extracts dates/times from incoming emails or messages and
                    creates events on your connected Google Calendar.
                  </div>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-white/10 bg-[#09090d] p-3 text-xs">
                <input
                  type="checkbox"
                  checked={state.rules.autoRunMcpTasks}
                  onChange={() => toggleRule("autoRunMcpTasks")}
                  className="mt-0.5 accent-indigo-500"
                />
                <div>
                  <div className="font-medium text-white">
                    Auto-Run Connected MCP Tools
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    Lets Synapse automatically invoke enabled MCP tools (e.g.
                    Todoist, Notion, Linear, Slack) on actionable events.
                  </div>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-white/10 bg-[#09090d] p-3 text-xs">
                <input
                  type="checkbox"
                  checked={state.rules.autoNotifyInterPc}
                  onChange={() => toggleRule("autoNotifyInterPc")}
                  className="mt-0.5 accent-indigo-500"
                />
                <div>
                  <div className="font-medium text-white">
                    Copy Trigger Summary to Connected PC Clipboard
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    Sends a brief note to Synapse Inter when your PC is paired.
                  </div>
                </div>
              </label>
            </div>
          </section>

          {/* Webhook + Trigger Simulator */}
          <section className="space-y-4 rounded-2xl border border-white/10 bg-[#111117] p-5">
            <div>
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Webhook className="h-4 w-4 text-sky-400" />
                  Incoming Event Webhook
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    void runAction({ action: "regenerate-secret" })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-[11px] text-zinc-300 hover:bg-white/5"
                >
                  <RefreshCw className="h-3 w-3" />
                  Rotate Secret
                </button>
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                Point WhatsApp (Mautrix), Telegram bots, Discord, or n8n/Zapier
                at{" "}
                <code className="text-sky-300">
                  POST /api/autopilot/webhook
                </code>{" "}
                to trigger Synapse instantaneously.
              </p>
              <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#09090d] px-3 py-2 font-mono text-[11px] text-zinc-300">
                <span className="truncate">{state.webhookSecret}</span>
                <button
                  type="button"
                  onClick={() => void handleCopyWebhook()}
                  className="inline-flex shrink-0 items-center gap-1 rounded bg-white/10 px-2 py-1 text-[10px] text-white hover:bg-white/20"
                >
                  {copiedSecret ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" />
                      Copied curl
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Copy curl
                    </>
                  )}
                </button>
              </div>
            </div>

            <form
              onSubmit={handleSimulate}
              className="space-y-2.5 border-t border-white/10 pt-4"
            >
              <div className="text-xs font-semibold text-white">
                Test Trigger Pipeline (Simulate Incoming Email / Message)
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={simFrom}
                  onChange={(e) => setSimFrom(e.target.value)}
                  placeholder="From"
                  className="rounded-lg border border-white/10 bg-[#09090d] px-3 py-1.5 text-xs text-white outline-none focus:border-indigo-500"
                />
                <input
                  type="text"
                  value={simSubject}
                  onChange={(e) => setSimSubject(e.target.value)}
                  placeholder="Subject"
                  className="rounded-lg border border-white/10 bg-[#09090d] px-3 py-1.5 text-xs text-white outline-none focus:border-indigo-500"
                />
              </div>
              <textarea
                rows={3}
                value={simBody}
                onChange={(e) => setSimBody(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#09090d] px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
                required
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                Fire Automated Trigger
              </button>
            </form>
          </section>
        </div>

        {/* Autopilot Execution Log */}
        <section className="rounded-2xl border border-white/10 bg-[#111117] p-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Activity className="h-4 w-4 text-emerald-400" />
              Autopilot Trigger Feed
              {state.lastRunAt && (
                <span className="text-xs font-normal text-zinc-500">
                  · Last tick {new Date(state.lastRunAt).toLocaleTimeString()}
                </span>
              )}
            </h2>
            <button
              type="button"
              onClick={() => void runAction({ action: "clear-logs" })}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-zinc-400 hover:bg-white/5 hover:text-rose-300"
            >
              <Trash2 className="h-3 w-3" />
              Clear Feed
            </button>
          </div>

          <div className="mt-4 space-y-3">
            {state.logs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-zinc-500">
                No automated triggers recorded yet. Enable Autopilot, send a
                webhook, or run the test trigger simulator above.
              </div>
            ) : (
              state.logs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-white/10 bg-[#09090d] p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-indigo-500/20 px-2 py-0.5 font-mono text-[10px] uppercase text-indigo-300">
                        {log.triggerSource}
                      </span>
                      <span className="font-semibold text-white">
                        {log.eventTitle}
                      </span>
                      <span className="text-zinc-500">from {log.from}</span>
                    </div>
                    <span className="text-[11px] text-zinc-500">
                      {new Date(log.createdAt).toLocaleTimeString()}
                    </span>
                  </div>

                  <p className="mt-1.5 text-zinc-300">{log.summary}</p>

                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {log.distilledRooms.map((r) => (
                      <span
                        key={r}
                        className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] text-emerald-300"
                      >
                        room:{r}
                      </span>
                    ))}
                    {log.calendarActions.map((ca, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1 rounded bg-sky-500/15 px-2 py-0.5 text-[10px] text-sky-300"
                      >
                        <Calendar className="h-3 w-3" />
                        {ca.summary} ({ca.status})
                      </span>
                    ))}
                    {log.mcpActions.map((mc, idx) => (
                      <span
                        key={idx}
                        className="rounded bg-violet-500/15 px-2 py-0.5 font-mono text-[10px] text-violet-300"
                      >
                        {mc.serverName}::{mc.toolName}
                      </span>
                    ))}
                    {log.interActions.map((ia, idx) => (
                      <span
                        key={idx}
                        className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-300"
                      >
                        PC: {ia}
                      </span>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
