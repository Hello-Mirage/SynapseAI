"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { InterPublicState, InterSkillName } from "@/types/synapse";

interface InterPanelProps {
  state: InterPublicState;
  onRefresh: () => Promise<void>;
  onAction: (payload: Record<string, unknown>) => Promise<void>;
}

function formatTime(iso?: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function InterPanel({ state, onRefresh, onAction }: InterPanelProps) {
  const [copied, setCopied] = useState(false);
  const [selectedSkill, setSelectedSkill] =
    useState<InterSkillName>("screenshot");
  const [argText, setArgText] = useState("");
  const [argExtra, setArgExtra] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      void onRefresh();
    }, 2500);
    return () => clearInterval(timer);
  }, [onRefresh]);

  const handleCopyCode = async () => {
    await navigator.clipboard.writeText(state.pairingCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const dispatchSkill = async (
    skill: InterSkillName,
    args: Record<string, unknown>
  ) => {
    setBusy(true);
    setError(null);
    try {
      await onAction({ action: "dispatch", skill, args });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to dispatch skill."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCustomDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    let args: Record<string, unknown> = {};
    if (selectedSkill === "open_url") args = { url: argText.trim() };
    else if (selectedSkill === "open_app") args = { target: argText.trim() };
    else if (selectedSkill === "clipboard_write") args = { text: argText };
    else if (selectedSkill === "run_shell") args = { command: argText.trim() };
    else if (selectedSkill === "keyboard_action") {
      args = argExtra
        ? { action: "press", key: argExtra.trim() }
        : { action: "type", text: argText };
    } else if (selectedSkill === "mouse_action") {
      const [x, y] = argText.split(",").map((n) => Number(n.trim()) || 0);
      args = { action: argExtra || "left_click", x, y };
    }

    await dispatchSkill(selectedSkill, args);
    setArgText("");
    setArgExtra("");
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-paper text-ink">
      <div className="mx-auto w-full max-w-3xl space-y-10 pb-12">
        <header className="flex flex-wrap items-baseline justify-between gap-4">
          <div className="max-w-xl">
            <h1 className="font-serif text-2xl text-ink">Voice</h1>
            <p className="mt-1.5 text-sm leading-relaxed text-quiet">
              Pair your computer, then speak. Synapse writes down what you say
              and can do things for you.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <a
              href="/api/inter/download"
              download="synapse-inter.exe"
              className="inline-flex items-center gap-1.5 rounded-[7px] border border-line bg-card px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-ink"
            >
              <Download className="h-3.5 w-3.5" />
              Download Synapse Inter
            </a>
            <div className="flex items-center gap-2 text-xs">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  state.connected ? "bg-ink" : "bg-quiet"
                }`}
              />
              <span className={state.connected ? "text-ink" : "text-quiet"}>
                {state.connected ? "Connected" : "Not connected"}
              </span>
            </div>
          </div>
        </header>

        {error && (
          <div className="rounded-[8px] border border-line bg-card px-4 py-3 text-xs text-ink">
            {error}
          </div>
        )}

        <section className="border-t border-line pt-8">
          <div className="flex items-center justify-between">
            <h2 className="font-sans text-xs uppercase tracking-wider text-quiet">
              01 Pair
            </h2>
            {state.connected && (
              <button
                type="button"
                onClick={() => void onAction({ action: "disconnect" })}
                className="btn-quiet text-xs"
              >
                Disconnect
              </button>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="font-mono text-2xl tracking-wider text-ink">
                {state.pairingCode}
              </div>
              <p className="mt-1 text-xs text-quiet">
                Enter this code in the Synapse app on your computer.
              </p>
            </div>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => void handleCopyCode()}
                className="btn-quiet text-xs"
              >
                {copied ? "Copied" : "Copy"}
              </button>
              <button
                type="button"
                onClick={() => void onAction({ action: "regenerate-code" })}
                className="btn-quiet text-xs"
              >
                New Code
              </button>
            </div>
          </div>

          {state.device ? (
            <div className="mt-5 space-y-2 border-t border-line pt-4 text-xs text-quiet">
              <div>
                Device:{" "}
                <span className="text-ink">
                  {state.device.deviceName} ({state.device.platform})
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {state.device.enabledSkills.map((sk) => (
                  <span
                    key={sk}
                    className="rounded-[6px] border border-line px-2 py-0.5 font-mono text-[11px] text-quiet"
                  >
                    {sk}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <ol className="mt-5 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-quiet">
              <li>
                Click <span className="text-ink">Download Synapse Inter</span>{" "}
                above and run{" "}
                <code className="font-mono text-ink">synapse-inter.exe</code>{" "}
                from anywhere (e.g. your Downloads folder).
              </li>
              <li>
                Keep the server URL as{" "}
                <code className="font-mono text-ink">
                  http://localhost:3000
                </code>{" "}
                and enter this pairing code.
              </li>
              <li>
                Click <span className="text-ink">Connect</span>. Skills stay
                locked until connected.
              </li>
            </ol>
          )}
        </section>

        <section className="border-t border-line pt-8">
          <h2 className="font-sans text-xs uppercase tracking-wider text-quiet">
            02 Try a skill
          </h2>
          <p className="mt-2 text-xs text-quiet">
            Send a command directly to your connected computer, or ask the Agent
            in plain words.
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!state.connected || busy}
              onClick={() => void dispatchSkill("screenshot", {})}
              className="rounded-[6px] border border-line bg-transparent px-3 py-1.5 text-xs text-ink transition-colors duration-150 hover:border-ink disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-line"
            >
              Screenshot
            </button>
            <button
              type="button"
              disabled={!state.connected || busy}
              onClick={() => void dispatchSkill("system_info", {})}
              className="rounded-[6px] border border-line bg-transparent px-3 py-1.5 text-xs text-ink transition-colors duration-150 hover:border-ink disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-line"
            >
              System Info
            </button>
            <button
              type="button"
              disabled={!state.connected || busy}
              onClick={() => void dispatchSkill("clipboard_read", {})}
              className="rounded-[6px] border border-line bg-transparent px-3 py-1.5 text-xs text-ink transition-colors duration-150 hover:border-ink disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-line"
            >
              Read Clipboard
            </button>
          </div>

          <form onSubmit={handleCustomDispatch} className="mt-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <select
                value={selectedSkill}
                onChange={(e) =>
                  setSelectedSkill(e.target.value as InterSkillName)
                }
                className="field text-xs"
              >
                <option value="open_url">Open URL</option>
                <option value="open_app">Open App</option>
                <option value="keyboard_action">Keyboard Type / Press</option>
                <option value="mouse_action">Mouse Move / Click</option>
                <option value="clipboard_write">Write Clipboard</option>
                <option value="run_shell">Run PowerShell Command</option>
              </select>
              <input
                type="text"
                value={argText}
                onChange={(e) => setArgText(e.target.value)}
                placeholder={
                  selectedSkill === "open_url"
                    ? "https://example.com"
                    : selectedSkill === "open_app"
                    ? "notepad or calc"
                    : selectedSkill === "mouse_action"
                    ? "x,y (e.g. 500,300)"
                    : selectedSkill === "run_shell"
                    ? "Get-Date"
                    : "Text or payload"
                }
                className="field text-xs"
              />
            </div>

            {(selectedSkill === "keyboard_action" ||
              selectedSkill === "mouse_action") && (
              <input
                type="text"
                value={argExtra}
                onChange={(e) => setArgExtra(e.target.value)}
                placeholder={
                  selectedSkill === "keyboard_action"
                    ? "Optional special key (enter, tab, escape)"
                    : "left_click | right_click | double_click | move"
                }
                className="field text-xs"
              />
            )}

            <button
              type="submit"
              disabled={!state.connected || busy}
              className="btn text-xs"
            >
              Execute on Connected PC
            </button>
          </form>
        </section>

        <section className="border-t border-line pt-8">
          <div className="flex items-center justify-between">
            <h2 className="font-sans text-xs uppercase tracking-wider text-quiet">
              03 Live words
            </h2>
            <button
              type="button"
              onClick={() => void onAction({ action: "clear-history" })}
              className="btn-quiet text-xs"
            >
              Clear Logs
            </button>
          </div>

          <div className="mt-4 space-y-4">
            {state.voiceSessions.length === 0 ? (
              <div className="rounded-[8px] border border-dashed border-line p-8 text-center text-xs text-quiet">
                Press your hotkey. Your words appear here as you speak.
              </div>
            ) : (
              state.voiceSessions.map((vs) => (
                <div
                  key={vs.id}
                  className="border-b border-line pb-4 text-xs last:border-b-0 last:pb-0"
                >
                  <div className="flex items-center justify-between text-quiet">
                    <span>
                      {formatTime(vs.startedAt) || vs.id} · {vs.chunks.length}{" "}
                      {vs.chunks.length === 1 ? "line" : "lines"}
                    </span>
                    <span
                      className={
                        vs.status === "listening" ? "text-ink" : "text-quiet"
                      }
                    >
                      {vs.status}
                    </span>
                  </div>
                  <div className="mt-2 space-y-1.5">
                    {vs.chunks.map((c) => (
                      <div
                        key={c.index}
                        className="flex items-baseline justify-between gap-4 text-sm text-ink"
                      >
                        <span>{c.transcript}</span>
                        <span className="shrink-0 text-[11px] text-quiet">
                          {formatTime(c.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                  {vs.agentReply && (
                    <div className="mt-3 border-l border-line pl-3 text-xs leading-relaxed text-ink">
                      <span className="text-quiet">Synapse: </span>
                      {vs.agentReply}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>

        <section className="border-t border-line pt-8">
          <h2 className="font-sans text-xs uppercase tracking-wider text-quiet">
            04 What happened
          </h2>
          <div className="mt-4 space-y-3">
            {state.commands.length === 0 ? (
              <div className="rounded-[8px] border border-dashed border-line p-8 text-center text-xs text-quiet">
                Nothing run yet.
              </div>
            ) : (
              state.commands.map((cmd) => (
                <div key={cmd.id} className="card p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-quiet">
                      <span className="font-mono text-ink">{cmd.skill}</span>
                      <span>·</span>
                      <span>by {cmd.requestedBy}</span>
                      {(cmd.completedAt || cmd.createdAt) && (
                        <>
                          <span>·</span>
                          <span>
                            {formatTime(cmd.completedAt ?? cmd.createdAt)}
                          </span>
                        </>
                      )}
                    </div>
                    <span
                      className={
                        cmd.status === "completed" ? "text-ink" : "text-quiet"
                      }
                    >
                      {cmd.status}
                    </span>
                  </div>

                  {Object.keys(cmd.args).length > 0 && (
                    <pre className="mt-2.5 overflow-x-auto border-t border-line pt-2.5 font-mono text-[11px] text-quiet">
                      {JSON.stringify(cmd.args)}
                    </pre>
                  )}

                  {cmd.output && (
                    <pre className="mt-2.5 max-h-48 overflow-auto whitespace-pre-wrap border-t border-line pt-2.5 font-mono text-[11px] text-ink">
                      {cmd.output}
                    </pre>
                  )}

                  {cmd.error && (
                    <div className="mt-2.5 border-t border-line pt-2.5 text-ink">
                      Error: {cmd.error}
                    </div>
                  )}

                  {cmd.screenshotBase64 && (
                    <div className="mt-3 overflow-hidden rounded-[6px] border border-line bg-paper p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`data:image/png;base64,${cmd.screenshotBase64}`}
                        alt="Captured PC screen"
                        className="max-h-80 w-full object-contain"
                      />
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
