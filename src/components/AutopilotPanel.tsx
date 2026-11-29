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
  RotateCcw,
  Send,
  ShieldAlert,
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

const SERIF_FONT = {
  fontFamily: '"Fraunces", "Instrument Serif", Georgia, serif',
};

const BODY_FONT = {
  fontFamily: '"Inter", ui-sans-serif, system-ui, -apple-system, sans-serif',
};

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
  const [tgToken, setTgToken] = useState("");
  const [tgChatId, setTgChatId] = useState<string | null>(null);
  const [tgNotice, setTgNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const displayedChatId = tgChatId ?? state.telegram?.chatId ?? "";

  const runTelegramAction = async (payload: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    setTgNotice(null);
    try {
      const res = await fetch("/api/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        error?: string;
        message?: string;
        processed?: number;
        status?: { chatId?: string; botUsername?: string };
      };
      if (!res.ok) {
        throw new Error(data.error ?? "Telegram action failed.");
      }
      if (data.status?.chatId) setTgChatId(data.status.chatId);
      if (data.message) setTgNotice(data.message);
      else if (typeof data.processed === "number") {
        setTgNotice(`Polled Telegram: ${data.processed} update(s) processed.`);
      } else if (data.status?.botUsername) {
        setTgNotice(
          `Connected @${data.status.botUsername}${data.status.chatId
            ? ` (Chat ID: ${data.status.chatId})`
            : " — send /start to your bot then click Poll Bot Now."
          }`
        );
      } else {
        setTgNotice("Sent approval test to Telegram.");
      }
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Telegram action failed.");
    } finally {
      setBusy(false);
    }
  };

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

  const inputClass =
    "w-full rounded-[6px] border border-[#DCD5C7] bg-[#FAF7F1] px-3 py-2 text-xs text-[#1C1A17] placeholder-[#6B655A]/70 outline-none transition-colors focus:border-[#1C1A17]";

  return (
    <div
      style={BODY_FONT}
      className="flex h-full flex-col overflow-y-auto bg-[#F2EEE6] px-6 py-10 text-[#1C1A17] sm:px-10 sm:py-12"
    >
      <div className="mx-auto w-full max-w-3xl">
        {/* Header */}
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DCD5C7] pb-8">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#6B655A]">
              Autopilot
            </p>
            <h1
              style={SERIF_FONT}
              className="mt-1.5 text-3xl font-normal tracking-tight text-[#1C1A17]"
            >
              Let Synapse act on its own.
            </h1>
            <p className="mt-2 max-w-xl text-sm text-[#6B655A]">
              Incoming emails, calendar updates, and webhooks automatically
              distill into Rooms, schedule meetings, and run enabled tools.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void runAction({ action: "run-now" })}
              className="inline-flex items-center gap-1.5 rounded-[7px] border border-[#DCD5C7] bg-[#FAF7F1] px-3.5 py-2 text-xs font-medium text-[#1C1A17] transition-colors hover:bg-[#EBE5D9]/60 disabled:opacity-50"
            >
              {busy || state.isTicking ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#6B655A]" />
              ) : (
                <Play className="h-3.5 w-3.5 text-[#1C1A17]" />
              )}
              Run Check Now
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction({ action: "toggle", enabled: !state.enabled })
              }
              className={`inline-flex items-center gap-2 rounded-[7px] px-4 py-2 text-xs font-medium transition-colors disabled:opacity-50 ${state.enabled
                ? "border border-[#1C1A17] bg-[#1C1A17] text-[#FAF7F1] hover:bg-[#33302A]"
                : "border border-[#DCD5C7] bg-[#FAF7F1] text-[#1C1A17] hover:bg-[#EBE5D9]/60"
                }`}
            >
              <Power className="h-3.5 w-3.5" />
              {state.enabled ? "Autopilot On" : "Enable Autopilot"}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction({
                  action: state.killSwitch
                    ? "resume-from-killswitch"
                    : "kill-switch",
                })
              }
              className={`inline-flex items-center gap-2 rounded-[7px] border px-4 py-2 text-xs font-medium transition-colors disabled:opacity-50 ${state.killSwitch
                ? "border-[#8A2E24] bg-[#8A2E24] text-[#FAF7F1] hover:bg-[#70241C]"
                : "border-[#C97B72] bg-[#FAF7F1] text-[#8A2E24] hover:bg-[#F5E6E4]"
                }`}
            >
              {state.killSwitch ? (
                <>
                  <RotateCcw className="h-3.5 w-3.5" />
                  Resume Agent
                </>
              ) : (
                <>
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Kill Switch
                </>
              )}
            </button>
          </div>
        </header>

        {state.killSwitch && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[#C97B72] bg-[#FAF7F1] px-4 py-3 text-xs text-[#8A2E24]">
            <div>
              <p className="font-medium">
                Emergency Kill Switch is engaged — all autonomous runs are halted.
              </p>
              <p className="mt-0.5 text-[#6B655A]">
                Autopilot triggers, Telegram autonomous actions, and queued PC
                commands are stopped
                {state.killSwitchAt
                  ? ` since ${new Date(state.killSwitchAt).toLocaleString()}`
                  : ""}
                . You can also send <code>/resume</code> on Telegram.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction({ action: "resume-from-killswitch" })
              }
              className="inline-flex items-center gap-1.5 rounded-[7px] border border-[#8A2E24] bg-[#8A2E24] px-3 py-1.5 text-xs font-medium text-[#FAF7F1] hover:bg-[#70241C] disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Resume
            </button>
          </div>
        )}

        {(error || state.lastError) && (
          <div className="mt-6 rounded-[8px] border border-[#C97B72] bg-[#FAF7F1] px-4 py-3 text-xs text-[#8A2E24]">
            {error ?? state.lastError}
          </div>
        )}

        {/* Section 1: Rules & Polling */}
        <section className="border-b border-[#DCD5C7] py-8">
          <h2
            style={SERIF_FONT}
            className="flex items-center gap-2 text-xl font-normal text-[#1C1A17]"
          >
            <Zap className="h-4 w-4 text-[#6B655A]" />
            Rules &amp; Check Schedule
          </h2>
          <p className="mt-1 text-sm text-[#6B655A]">
            Choose how often Synapse checks for new mail and what it should do
            automatically.
          </p>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-[11px] font-medium text-[#6B655A]">
                Check Interval
              </label>
              <select
                value={state.pollIntervalSec}
                onChange={(e) =>
                  void runAction({
                    action: "update",
                    pollIntervalSec: Number(e.target.value),
                  })
                }
                className={inputClass}
              >
                <option value={30}>Every 30 seconds</option>
                <option value={60}>Every 1 minute</option>
                <option value={120}>Every 2 minutes</option>
                <option value={300}>Every 5 minutes</option>
                <option value={900}>Every 15 minutes</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-[11px] font-medium text-[#6B655A]">
                Gmail Watch Filter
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
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>

          <div className="mt-5 divide-y divide-[#DCD5C7] overflow-hidden rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1]">
            <label className="flex cursor-pointer items-start gap-3.5 px-4 py-3.5 transition-colors hover:bg-[#EBE5D9]/40">
              <input
                type="checkbox"
                checked={state.rules.autoDistillToMemRooms}
                onChange={() => toggleRule("autoDistillToMemRooms")}
                className="mt-0.5 h-3.5 w-3.5 accent-[#1C1A17]"
              />
              <div>
                <div className="text-xs font-medium text-[#1C1A17]">
                  Save incoming emails &amp; events into Rooms
                </div>
                <div className="mt-0.5 text-xs text-[#6B655A]">
                  Distills each message into short subjects, objects, nouns, and
                  dates without keeping raw clutter.
                </div>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-3.5 px-4 py-3.5 transition-colors hover:bg-[#EBE5D9]/40">
              <input
                type="checkbox"
                checked={state.rules.autoScheduleCalendar}
                onChange={() => toggleRule("autoScheduleCalendar")}
                className="mt-0.5 h-3.5 w-3.5 accent-[#1C1A17]"
              />
              <div>
                <div className="text-xs font-medium text-[#1C1A17]">
                  Add meetings &amp; deadlines to Google Calendar
                </div>
                <div className="mt-0.5 text-xs text-[#6B655A]">
                  Extracts dates and times from incoming messages and creates
                  events on your connected calendar.
                </div>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-3.5 px-4 py-3.5 transition-colors hover:bg-[#EBE5D9]/40">
              <input
                type="checkbox"
                checked={state.rules.autoRunMcpTasks}
                onChange={() => toggleRule("autoRunMcpTasks")}
                className="mt-0.5 h-3.5 w-3.5 accent-[#1C1A17]"
              />
              <div>
                <div className="text-xs font-medium text-[#1C1A17]">
                  Run connected MCP tools automatically
                </div>
                <div className="mt-0.5 text-xs text-[#6B655A]">
                  Lets Synapse trigger enabled tools (Todoist, Notion, Linear,
                  Slack) when clear action items arrive.
                </div>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-3.5 px-4 py-3.5 transition-colors hover:bg-[#EBE5D9]/40">
              <input
                type="checkbox"
                checked={state.rules.autoNotifyInterPc}
                onChange={() => toggleRule("autoNotifyInterPc")}
                className="mt-0.5 h-3.5 w-3.5 accent-[#1C1A17]"
              />
              <div>
                <div className="text-xs font-medium text-[#1C1A17]">
                  Copy trigger summary to connected PC clipboard
                </div>
                <div className="mt-0.5 text-xs text-[#6B655A]">
                  Sends a short summary note to Synapse Inter while your PC is
                  paired.
                </div>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-3.5 px-4 py-3.5 transition-colors hover:bg-[#EBE5D9]/40">
              <input
                type="checkbox"
                checked={state.rules.autoHandleBills}
                onChange={() => toggleRule("autoHandleBills")}
                className="mt-0.5 h-3.5 w-3.5 accent-[#1C1A17]"
              />
              <div>
                <div className="text-xs font-medium text-[#1C1A17]">
                  Extract bills &amp; invoices for approval
                </div>
                <div className="mt-0.5 text-xs text-[#6B655A]">
                  Detects vendor, amount, and due date from incoming bills and
                  requests approval on Telegram before marking paid.
                </div>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-3.5 px-4 py-3.5 transition-colors hover:bg-[#EBE5D9]/40">
              <input
                type="checkbox"
                checked={state.rules.autoDraftFollowups}
                onChange={() => toggleRule("autoDraftFollowups")}
                className="mt-0.5 h-3.5 w-3.5 accent-[#1C1A17]"
              />
              <div>
                <div className="text-xs font-medium text-[#1C1A17]">
                  Draft follow-ups to normal emails (Telegram approval)
                </div>
                <div className="mt-0.5 text-xs text-[#6B655A]">
                  Writes a reply draft for incoming human emails and asks your
                  Telegram bot before sending via Gmail.
                </div>
              </div>
            </label>
          </div>
        </section>

        {/* Section 1B: Telegram Approval Bot & Pending Approvals */}
        <section className="border-b border-[#DCD5C7] py-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2
                style={SERIF_FONT}
                className="text-xl font-normal text-[#1C1A17]"
              >
                Telegram Approval Bot
              </h2>
              <p className="mt-1 text-sm text-[#6B655A]">
                {state.telegram?.configured
                  ? `Connected${state.telegram.botUsername ? ` as @${state.telegram.botUsername}` : ""} (Chat ID: ${state.telegram.chatId}).`
                  : "Connect a @BotFather token so bills and email follow-ups ask for your approval on Telegram."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void runTelegramAction({ action: "poll" })}
                className="rounded-[7px] border border-[#DCD5C7] bg-[#FAF7F1] px-3 py-1.5 text-xs font-medium text-[#1C1A17] hover:bg-[#EBE5D9]/60 disabled:opacity-50"
              >
                Poll Bot Now
              </button>
              <button
                type="button"
                disabled={busy || !state.telegram?.configured}
                onClick={() => void runTelegramAction({ action: "test" })}
                className="rounded-[7px] bg-[#1C1A17] px-3 py-1.5 text-xs font-medium text-[#FAF7F1] hover:bg-[#33302A] disabled:opacity-50"
              >
                Send Test Approval
              </button>
            </div>
          </div>

          <div className="mt-4 grid gap-3 rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] p-4 sm:grid-cols-[1fr_170px_auto]">
            <input
              type="password"
              value={tgToken}
              onChange={(e) => setTgToken(e.target.value)}
              placeholder={
                state.telegram?.configured
                  ? "Bot token saved (paste to replace)"
                  : "Paste Telegram Bot Token from @BotFather"
              }
              className="w-full rounded-[6px] border border-[#DCD5C7] bg-[#F2EEE6] px-3 py-2 text-xs text-[#1C1A17] outline-none focus:border-[#1C1A17]"
            />
            <input
              type="text"
              value={displayedChatId}
              onChange={(e) => setTgChatId(e.target.value)}
              placeholder="Chat ID (auto-detected)"
              className="w-full rounded-[6px] border border-[#DCD5C7] bg-[#F2EEE6] px-3 py-2 text-xs text-[#1C1A17] outline-none focus:border-[#1C1A17]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runTelegramAction({
                  action: "configure",
                  botToken: tgToken,
                  chatId: displayedChatId,
                })
              }
              className="rounded-[7px] bg-[#1C1A17] px-3.5 py-2 text-xs font-medium text-[#FAF7F1] hover:bg-[#33302A] disabled:opacity-50"
            >
              Save &amp; Detect
            </button>
          </div>

          {tgNotice && (
            <p className="mt-2.5 text-xs text-[#6B655A]">{tgNotice}</p>
          )}

          {((state.bills?.length ?? 0) > 0 ||
            (state.followups?.length ?? 0) > 0) && (
              <div className="mt-5 space-y-2.5">
                <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#6B655A]">
                  Bills &amp; Follow-up Approvals
                </div>

                {(state.bills ?? []).slice(0, 8).map((bill) => (
                  <div
                    key={bill.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] px-4 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-[#1C1A17]">
                        Bill: {bill.vendor}
                        {bill.amount ? ` · ${bill.amount}` : ""}
                        {bill.dueDate ? ` · Due ${bill.dueDate}` : ""}
                      </div>
                      <div className="mt-0.5 truncate text-xs text-[#6B655A]">
                        {bill.subject} · Status: {bill.status}
                      </div>
                    </div>
                    {bill.status === "pending_approval" && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runTelegramAction({
                              action: "resolve",
                              decision: "approve",
                              kind: "bill",
                              id: bill.id,
                            })
                          }
                          className="rounded-[6px] bg-[#1C1A17] px-2.5 py-1 text-xs font-medium text-[#FAF7F1] hover:bg-[#33302A] disabled:opacity-50"
                        >
                          Approve &amp; Pay
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runTelegramAction({
                              action: "resolve",
                              decision: "reject",
                              kind: "bill",
                              id: bill.id,
                            })
                          }
                          className="rounded-[6px] border border-[#DCD5C7] px-2.5 py-1 text-xs text-[#6B655A] hover:text-[#1C1A17]"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}

                {(state.followups ?? []).slice(0, 8).map((fup) => (
                  <div
                    key={fup.id}
                    className="space-y-2 rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] px-4 py-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-[#1C1A17]">
                          Follow-up to {fup.to}
                        </div>
                        <div className="mt-0.5 truncate text-xs text-[#6B655A]">
                          {fup.subject} · Status: {fup.status}
                          {fup.note ? ` (${fup.note})` : ""}
                        </div>
                      </div>
                      {fup.status === "pending_approval" && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runTelegramAction({
                                action: "resolve",
                                decision: "approve",
                                kind: "followup",
                                id: fup.id,
                              })
                            }
                            className="rounded-[6px] bg-[#1C1A17] px-2.5 py-1 text-xs font-medium text-[#FAF7F1] hover:bg-[#33302A] disabled:opacity-50"
                          >
                            Approve &amp; Send
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runTelegramAction({
                                action: "resolve",
                                decision: "reject",
                                kind: "followup",
                                id: fup.id,
                              })
                            }
                            className="rounded-[6px] border border-[#DCD5C7] px-2.5 py-1 text-xs text-[#6B655A] hover:text-[#1C1A17]"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                    <p className="whitespace-pre-wrap rounded-[6px] border border-[#DCD5C7] bg-[#F2EEE6] px-3 py-2 text-xs text-[#1C1A17]">
                      {fup.draftBody}
                    </p>
                  </div>
                ))}
              </div>
            )}
        </section>

        {/* Section 2: Incoming Webhook & Simulator */}
        <section className="border-b border-[#DCD5C7] py-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2
                style={SERIF_FONT}
                className="flex items-center gap-2 text-xl font-normal text-[#1C1A17]"
              >
                <Webhook className="h-4 w-4 text-[#6B655A]" />
                Webhook &amp; Trigger Test
              </h2>
              <p className="mt-1 text-sm text-[#6B655A]">
                Send events from WhatsApp (Mautrix), Telegram, Discord, or n8n
                to <code className="text-[#1C1A17]">POST /api/autopilot/webhook</code>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void runAction({ action: "regenerate-secret" })}
              className="inline-flex items-center gap-1.5 rounded-[7px] border border-[#DCD5C7] bg-[#FAF7F1] px-3 py-1.5 text-xs font-medium text-[#1C1A17] hover:bg-[#EBE5D9]/60"
            >
              <RefreshCw className="h-3 w-3" />
              New Secret
            </button>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3 rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] px-3.5 py-2.5 font-mono text-xs text-[#1C1A17]">
            <span className="truncate">{state.webhookSecret}</span>
            <button
              type="button"
              onClick={() => void handleCopyWebhook()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-[6px] border border-[#DCD5C7] bg-[#F2EEE6] px-2.5 py-1 font-sans text-[11px] font-medium text-[#1C1A17] hover:bg-[#EBE5D9]"
            >
              {copiedSecret ? (
                <>
                  <Check className="h-3 w-3" />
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

          <form
            onSubmit={handleSimulate}
            className="mt-5 space-y-3 rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] p-4"
          >
            <div className="text-xs font-medium text-[#1C1A17]">
              Test with a sample email or message
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={simFrom}
                onChange={(e) => setSimFrom(e.target.value)}
                placeholder="From"
                className={inputClass}
              />
              <input
                type="text"
                value={simSubject}
                onChange={(e) => setSimSubject(e.target.value)}
                placeholder="Subject"
                className={inputClass}
              />
            </div>
            <textarea
              rows={3}
              value={simBody}
              onChange={(e) => setSimBody(e.target.value)}
              className={inputClass}
              required
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-[7px] bg-[#1C1A17] px-4 py-2 text-xs font-medium text-[#FAF7F1] transition-colors hover:bg-[#33302A] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Run Sample Trigger
            </button>
          </form>
        </section>

        {/* Section 3: 24/7 Live Agent Activity */}
        <section className="border-b border-[#DCD5C7] py-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2
                style={SERIF_FONT}
                className="flex items-center gap-2 text-xl font-normal text-[#1C1A17]"
              >
                <Activity className="h-4 w-4 text-[#6B655A]" />
                24/7 Live Agent Activity
              </h2>
              <p className="mt-1 text-xs text-[#6B655A]">
                See what Synapse is actively running right now — and what it is
                skipping or waiting on.
              </p>
            </div>
            <span
              className={`rounded-[6px] border px-2.5 py-1 text-[11px] font-medium ${
                state.killSwitch
                  ? "border-[#C97B72] bg-[#FAF7F1] text-[#8A2E24]"
                  : state.isTicking
                  ? "border-[#1C1A17] bg-[#1C1A17] text-[#FAF7F1]"
                  : state.enabled
                  ? "border-[#DCD5C7] bg-[#FAF7F1] text-[#1C1A17]"
                  : "border-[#DCD5C7] bg-[#F2EEE6] text-[#6B655A]"
              }`}
            >
              {state.killSwitch
                ? "Halted (Kill Switch)"
                : state.isTicking
                ? "Running Check..."
                : state.enabled
                ? `24/7 Active · Every ${state.pollIntervalSec}s`
                : "24/7 Paused"}
            </span>
          </div>

          <div className="mt-4 space-y-2">
            {(state.activityFeed ?? []).length === 0 ? (
              <div className="rounded-[8px] border border-dashed border-[#DCD5C7] bg-[#FAF7F1]/60 p-5 text-center text-xs text-[#6B655A]">
                Click <strong>Run Check Now</strong> or enable{" "}
                <strong>Autopilot</strong> to see the 24/7 agent heartbeat log.
              </div>
            ) : (
              (state.activityFeed ?? []).slice(0, 12).map((act) => (
                <div
                  key={act.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] px-4 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-[5px] border px-1.5 py-0.5 font-mono text-[10px] uppercase ${
                          act.outcome === "done" || act.outcome === "doing"
                            ? "border-[#1C1A17] bg-[#1C1A17] text-[#FAF7F1]"
                            : act.outcome === "blocked"
                            ? "border-[#C97B72] bg-[#F5E6E4] text-[#8A2E24]"
                            : "border-[#DCD5C7] bg-[#F2EEE6] text-[#6B655A]"
                        }`}
                      >
                        {act.outcome}
                      </span>
                      <span className="font-medium text-[#1C1A17]">
                        {act.action}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[#6B655A]">{act.reason}</p>
                  </div>
                  <span className="shrink-0 text-[11px] text-[#6B655A]">
                    {new Date(act.timestamp).toLocaleTimeString()}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Section 4: Trigger Feed */}
        <section className="py-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2
                style={SERIF_FONT}
                className="flex items-center gap-2 text-xl font-normal text-[#1C1A17]"
              >
                <Activity className="h-4 w-4 text-[#6B655A]" />
                Recent Triggers
              </h2>
              {state.lastRunAt && (
                <p className="mt-1 text-xs text-[#6B655A]">
                  Last checked {new Date(state.lastRunAt).toLocaleTimeString()}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void runAction({ action: "clear-logs" })}
              className="btn-quiet text-xs"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear feed
            </button>
          </div>

          <div className="mt-5 space-y-3">
            {state.logs.length === 0 ? (
              <div className="rounded-[8px] border border-dashed border-[#DCD5C7] bg-[#FAF7F1]/60 p-7 text-center text-xs text-[#6B655A]">
                No triggers recorded yet. Turn Autopilot on, send a webhook, or
                run the sample trigger above.
              </div>
            ) : (
              state.logs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-[5px] border border-[#DCD5C7] bg-[#F2EEE6] px-2 py-0.5 font-mono text-[10px] uppercase text-[#6B655A]">
                        {log.triggerSource}
                      </span>
                      <span className="font-medium text-[#1C1A17]">
                        {log.eventTitle}
                      </span>
                      <span className="text-[#6B655A]">from {log.from}</span>
                    </div>
                    <span className="text-[11px] text-[#6B655A]">
                      {new Date(log.createdAt).toLocaleTimeString()}
                    </span>
                  </div>

                  <p className="mt-2 leading-relaxed text-[#6B655A]">
                    {log.summary}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {log.distilledRooms.map((r) => (
                      <span
                        key={r}
                        className="rounded-[5px] border border-[#DCD5C7] bg-[#F2EEE6] px-2 py-0.5 font-mono text-[10px] text-[#1C1A17]"
                      >
                        room:{r}
                      </span>
                    ))}
                    {log.calendarActions.map((ca, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1 rounded-[5px] border border-[#DCD5C7] bg-[#EBE5D9]/60 px-2 py-0.5 text-[10px] text-[#1C1A17]"
                      >
                        <Calendar className="h-3 w-3 text-[#6B655A]" />
                        {ca.summary} ({ca.status})
                      </span>
                    ))}
                    {log.mcpActions.map((mc, idx) => (
                      <span
                        key={idx}
                        className="rounded-[5px] border border-[#DCD5C7] bg-[#F2EEE6] px-2 py-0.5 font-mono text-[10px] text-[#1C1A17]"
                      >
                        {mc.serverName}::{mc.toolName}
                      </span>
                    ))}
                    {log.interActions.map((ia, idx) => (
                      <span
                        key={idx}
                        className="rounded-[5px] border border-[#DCD5C7] bg-[#F2EEE6] px-2 py-0.5 text-[10px] text-[#1C1A17]"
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

