"use client";

import { useEffect, useState } from "react";
import {
  Camera,
  Check,
  Clipboard,
  Copy,
  Globe,
  Keyboard,
  Laptop,
  Mic,
  MousePointer,
  PowerOff,
  RefreshCw,
  Terminal,
  Trash2,
} from "lucide-react";
import { InterPublicState, InterSkillName } from "@/types/synapse";

interface InterPanelProps {
  state: InterPublicState;
  onRefresh: () => Promise<void>;
  onAction: (payload: Record<string, unknown>) => Promise<void>;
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
    <div className="flex h-full flex-col overflow-y-auto px-6 py-6">
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-white">
              Synapse Inter (PC Client & Computer Use)
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              Pair your local Tauri Rust client (<code className="text-indigo-300">synapse-inter</code>)
              to authorize desktop Computer Use skills and stream voice chunks
              from your global hotkey listener.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${
                state.connected
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-white/10 bg-white/5 text-zinc-400"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  state.connected ? "bg-emerald-400 animate-pulse" : "bg-zinc-500"
                }`}
              />
              {state.connected
                ? `Connected · ${state.device?.deviceName}`
                : "Disconnected"}
            </span>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        <section className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-indigo-500/30 bg-[#111118] p-5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <Laptop className="h-4 w-4 text-indigo-400" />
                Desktop Pairing & Connection Guard
              </h2>
              {state.connected && (
                <button
                  type="button"
                  onClick={() => void onAction({ action: "disconnect" })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1 text-xs text-zinc-300 hover:bg-white/5 hover:text-rose-300"
                >
                  <PowerOff className="h-3.5 w-3.5" />
                  Disconnect
                </button>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#09090d] p-3.5">
              <div>
                <div className="text-[11px] text-zinc-500">Pairing Code</div>
                <div className="mt-0.5 font-mono text-lg font-bold tracking-wider text-indigo-300">
                  {state.pairingCode}
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyCode()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/5"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void onAction({ action: "regenerate-code" })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-white/5"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  New Code
                </button>
              </div>
            </div>

            {state.device ? (
              <div className="mt-3 space-y-2 text-xs text-zinc-400">
                <div>
                  Device:{" "}
                  <span className="text-zinc-200">
                    {state.device.deviceName} ({state.device.platform})
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {state.device.enabledSkills.map((sk) => (
                    <span
                      key={sk}
                      className="rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] text-indigo-300"
                    >
                      {sk}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <p className="mt-3 text-xs leading-relaxed text-zinc-400">
                Launch <code className="text-indigo-300">synapse-inter</code> on
                your PC, enter your Synapse URL and this pairing code, and click{" "}
                <strong>Connect</strong>. Skills remain locked until connected.
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#111117] p-5">
            <h2 className="text-sm font-semibold text-white">
              Dispatch Computer Use Skill
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              Send a skill directly to your connected PC (or ask the Synapse
              Agent in natural language).
            </p>

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!state.connected || busy}
                onClick={() => void dispatchSkill("screenshot", {})}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs text-white hover:bg-indigo-600 disabled:opacity-40"
              >
                <Camera className="h-3.5 w-3.5" />
                Screenshot
              </button>
              <button
                type="button"
                disabled={!state.connected || busy}
                onClick={() => void dispatchSkill("system_info", {})}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs text-white hover:bg-indigo-600 disabled:opacity-40"
              >
                <Laptop className="h-3.5 w-3.5" />
                System Info
              </button>
              <button
                type="button"
                disabled={!state.connected || busy}
                onClick={() => void dispatchSkill("clipboard_read", {})}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs text-white hover:bg-indigo-600 disabled:opacity-40"
              >
                <Clipboard className="h-3.5 w-3.5" />
                Read Clipboard
              </button>
            </div>

            <form onSubmit={handleCustomDispatch} className="mt-4 space-y-2.5">
              <div className="grid gap-2 sm:grid-cols-2">
                <select
                  value={selectedSkill}
                  onChange={(e) =>
                    setSelectedSkill(e.target.value as InterSkillName)
                  }
                  className="rounded-lg border border-white/10 bg-[#09090d] px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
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
                  className="rounded-lg border border-white/10 bg-[#09090d] px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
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
                  className="w-full rounded-lg border border-white/10 bg-[#09090d] px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
                />
              )}

              <button
                type="submit"
                disabled={!state.connected || busy}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-40"
              >
                {selectedSkill === "open_url" ? (
                  <Globe className="h-3.5 w-3.5" />
                ) : selectedSkill === "keyboard_action" ? (
                  <Keyboard className="h-3.5 w-3.5" />
                ) : selectedSkill === "mouse_action" ? (
                  <MousePointer className="h-3.5 w-3.5" />
                ) : (
                  <Terminal className="h-3.5 w-3.5" />
                )}
                Execute on Connected PC
              </button>
            </form>
          </div>
        </section>

        <section className="rounded-2xl border border-white/10 bg-[#111117] p-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Mic className="h-4 w-4 text-violet-400" />
              Live Voice Hotkey Sessions (Silence-Chunked Stream)
            </h2>
            <button
              type="button"
              onClick={() => void onAction({ action: "clear-history" })}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-zinc-400 hover:bg-white/5 hover:text-rose-300"
            >
              <Trash2 className="h-3 w-3" />
              Clear Logs
            </button>
          </div>

          <div className="mt-4 space-y-3">
            {state.voiceSessions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-zinc-500">
                Press your hotkey in Synapse Inter to start listening. Silence
                chunks stream here step-by-step until you press Enter.
              </div>
            ) : (
              state.voiceSessions.map((vs) => (
                <div
                  key={vs.id}
                  className="rounded-xl border border-white/10 bg-[#09090d] p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] text-violet-300">
                      {vs.id} · {vs.chunks.length} chunk(s)
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] ${
                        vs.status === "listening"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-white/10 text-zinc-400"
                      }`}
                    >
                      {vs.status}
                    </span>
                  </div>
                  <div className="mt-2 space-y-1">
                    {vs.chunks.map((c) => (
                      <div key={c.index} className="text-zinc-300">
                        <span className="font-mono text-[10px] text-zinc-500">
                          [chunk {c.index} · {c.providerUsed}]
                        </span>{" "}
                        {c.transcript}
                      </div>
                    ))}
                  </div>
                  {vs.agentReply && (
                    <div className="mt-2 border-t border-white/10 pt-2 text-emerald-300">
                      <strong>Synapse Reply:</strong> {vs.agentReply}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-white/10 bg-[#111117] p-5">
          <h2 className="text-sm font-semibold text-white">
            Skill Execution Feed
          </h2>
          <div className="mt-3 space-y-3">
            {state.commands.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-zinc-500">
                No Computer Use skills dispatched yet.
              </div>
            ) : (
              state.commands.map((cmd) => (
                <div
                  key={cmd.id}
                  className="rounded-xl border border-white/10 bg-[#09090d] p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-indigo-500/20 px-2 py-0.5 font-mono text-[11px] text-indigo-300">
                        {cmd.skill}
                      </span>
                      <span className="text-[11px] text-zinc-500">
                        by {cmd.requestedBy}
                      </span>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        cmd.status === "completed"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : cmd.status === "failed" || cmd.status === "rejected"
                          ? "bg-rose-500/20 text-rose-300"
                          : "bg-amber-500/20 text-amber-300"
                      }`}
                    >
                      {cmd.status}
                    </span>
                  </div>

                  {Object.keys(cmd.args).length > 0 && (
                    <pre className="mt-2 overflow-x-auto rounded bg-white/[0.03] p-2 font-mono text-[11px] text-zinc-400">
                      {JSON.stringify(cmd.args)}
                    </pre>
                  )}

                  {cmd.output && (
                    <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-white/[0.03] p-2 font-mono text-[11px] text-zinc-200">
                      {cmd.output}
                    </pre>
                  )}

                  {cmd.error && (
                    <div className="mt-2 text-rose-300">{cmd.error}</div>
                  )}

                  {cmd.screenshotBase64 && (
                    <div className="mt-3 overflow-hidden rounded-lg border border-white/10">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`data:image/png;base64,${cmd.screenshotBase64}`}
                        alt="Captured PC screen"
                        className="max-h-80 w-full object-contain bg-black"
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
