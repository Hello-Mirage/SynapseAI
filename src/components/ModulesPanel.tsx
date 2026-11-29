"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Download, Layers, ShieldAlert, Trash2 } from "lucide-react";
import { AutomationModule } from "@/types/synapse";

const SERIF_FONT = {
  fontFamily: '"Fraunces", "Instrument Serif", Georgia, serif',
};

const BODY_FONT = {
  fontFamily: '"Inter", ui-sans-serif, system-ui, -apple-system, sans-serif',
};

export function ModulesPanel() {
  const [modules, setModules] = useState<AutomationModule[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const sync = async () => {
      try {
        const res = await fetch("/api/modules");
        if (res.ok && active) {
          const data = (await res.json()) as { modules?: AutomationModule[] };
          setModules(data.modules ?? []);
        }
      } catch {
        // Non-fatal
      }
    };
    const initial = setTimeout(() => void sync(), 0);
    const timer = setInterval(() => void sync(), 4500);
    return () => {
      active = false;
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, []);

  const selected =
    modules.find((m) => m.id === selectedId) ?? modules[0] ?? null;

  const handleAction = async (payload: Record<string, unknown>) => {
    setBusy(true);
    try {
      const res = await fetch("/api/modules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = (await res.json()) as { modules?: AutomationModule[] };
        setModules(data.modules ?? []);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleExportReport = (mod: AutomationModule) => {
    const md = [
      `# ${mod.title}`,
      `- Trigger: ${mod.triggerSource}`,
      `- Status: ${mod.status}`,
      `- Completed: ${mod.completedAt}`,
      "",
      `## Input`,
      mod.inputSummary,
      "",
      `## Steps`,
      ...mod.steps.map((s) => `- [${s.status}] **${s.label}**: ${s.detail}`),
      "",
      `## Saved Assets (${mod.assets.length})`,
      ...mod.assets.map((a) => `- **${a.title}** (${a.kind}): ${a.detail}`),
      "",
      `## Final Report`,
      mod.report,
    ].join("\n");

    const blob = new Blob([md], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${mod.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      style={BODY_FONT}
      className="flex h-full flex-col overflow-y-auto bg-[#F2EEE6] px-6 py-10 text-[#1C1A17] sm:px-10 sm:py-12"
    >
      <div className="mx-auto w-full max-w-3xl">
        <header className="border-b border-[#DCD5C7] pb-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#6B655A]">
                Modules · Start-to-Finish Automations
              </p>
              <h1
                style={SERIF_FONT}
                className="mt-1.5 text-3xl font-normal tracking-tight text-[#1C1A17]"
              >
                Every automation, saved with all its assets.
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#6B655A]">
                Each module captures one complete start-to-finish run — its
                steps, MemRooms notes, timetable updates, approvals, and final
                report.
              </p>
            </div>
            {modules.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleAction({ action: "clear" })}
                className="rounded-[7px] border border-[#DCD5C7] bg-[#FAF7F1] px-3 py-1.5 text-xs text-[#6B655A] hover:border-[#1C1A17] hover:text-[#1C1A17] disabled:opacity-50"
              >
                Clear All
              </button>
            )}
          </div>
        </header>

        {modules.length === 0 ? (
          <div className="mt-8 rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] px-6 py-10 text-center text-sm text-[#6B655A]">
            No modules recorded yet. Send a message on Telegram (e.g.
            &ldquo;hey my class test is coming soon&rdquo;), run a Sandbox
            scenario, or trigger Autopilot — each full automation is saved here
            automatically.
          </div>
        ) : (
          <div className="grid gap-6 py-8 md:grid-cols-[260px_1fr]">
            {/* Module List */}
            <div className="space-y-2">
              <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#6B655A]">
                Saved Modules ({modules.length})
              </div>
              {modules.map((mod) => {
                const active = selected?.id === mod.id;
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => setSelectedId(mod.id)}
                    className={`w-full rounded-[8px] border px-3.5 py-3 text-left transition-colors ${
                      active
                        ? "border-[#1C1A17] bg-[#FAF7F1]"
                        : "border-[#DCD5C7] bg-[#FAF7F1]/70 hover:border-[#6B655A]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] uppercase tracking-[0.12em] text-[#6B655A]">
                      <span>{mod.triggerSource}</span>
                      <span>{mod.assets.length} assets</span>
                    </div>
                    <div className="mt-1 line-clamp-2 text-xs font-medium text-[#1C1A17]">
                      {mod.title}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Module Detail */}
            {selected && (
              <div className="space-y-5 rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] p-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#DCD5C7] pb-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-[#6B655A]">
                      {selected.status === "blocked" ? (
                        <ShieldAlert className="h-3.5 w-3.5 text-[#9f2d20]" />
                      ) : selected.status === "awaiting_approval" ? (
                        <Clock className="h-3.5 w-3.5 text-[#1C1A17]" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#1C1A17]" />
                      )}
                      <span className="uppercase tracking-[0.12em]">
                        {selected.triggerSource} · {selected.status}
                      </span>
                    </div>
                    <h2
                      style={SERIF_FONT}
                      className="mt-1 text-xl font-normal text-[#1C1A17]"
                    >
                      {selected.title}
                    </h2>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleExportReport(selected)}
                      className="inline-flex items-center gap-1.5 rounded-[7px] border border-[#DCD5C7] bg-[#F2EEE6] px-2.5 py-1.5 text-xs font-medium text-[#1C1A17] hover:border-[#1C1A17]"
                    >
                      <Download className="h-3 w-3" />
                      Export .md
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void handleAction({ action: "delete", id: selected.id })
                      }
                      aria-label="Delete module"
                      className="rounded-[7px] border border-[#DCD5C7] p-1.5 text-[#6B655A] hover:text-[#1C1A17]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Steps Timeline */}
                <div>
                  <div className="mb-2 text-[11px] font-medium uppercase tracking-[0.14em] text-[#6B655A]">
                    Execution Steps
                  </div>
                  <div className="space-y-1.5">
                    {selected.steps.map((s, idx) => (
                      <div
                        key={idx}
                        className="flex items-start justify-between gap-3 rounded-[6px] border border-[#DCD5C7] bg-[#F2EEE6] px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-medium text-[#1C1A17]">
                            {s.label}
                          </span>
                          <span className="ml-2 text-[#6B655A]">{s.detail}</span>
                        </div>
                        <span className="shrink-0 text-[10px] uppercase tracking-[0.1em] text-[#6B655A]">
                          {s.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Saved Assets */}
                <div>
                  <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-[#6B655A]">
                    <Layers className="h-3.5 w-3.5" />
                    Saved Assets &amp; Artifacts ({selected.assets.length})
                  </div>
                  <div className="space-y-1.5">
                    {selected.assets.map((a, idx) => (
                      <div
                        key={idx}
                        className="flex flex-wrap items-start justify-between gap-3 rounded-[6px] border border-[#DCD5C7] bg-[#F2EEE6] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-[#1C1A17]">
                            {a.title}{" "}
                            <span className="font-normal text-[#6B655A]">
                              ({a.kind})
                            </span>
                          </div>
                          <div className="mt-0.5 text-[#6B655A]">{a.detail}</div>
                        </div>
                        {a.url && (
                          <div className="flex shrink-0 items-center gap-1.5">
                            <a
                              href={a.url}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded-[6px] border border-[#1C1A17] bg-[#1C1A17] px-2.5 py-1 text-[11px] font-medium text-[#FAF7F1] hover:bg-[#33302A]"
                            >
                              {a.kind === "video"
                                ? "Play Video"
                                : a.kind === "pdf"
                                ? "Open PDF"
                                : "Open File"}
                            </a>
                            {a.kind === "notebooklm" && (
                              <a
                                href="https://notebooklm.google.com/"
                                target="_blank"
                                rel="noreferrer"
                                className="rounded-[6px] border border-[#DCD5C7] bg-[#FAF7F1] px-2.5 py-1 text-[11px] font-medium text-[#1C1A17] hover:border-[#1C1A17]"
                              >
                                NotebookLM ↗
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Final Report */}
                <div>
                  <div className="mb-2 text-[11px] font-medium uppercase tracking-[0.14em] text-[#6B655A]">
                    Final Report
                  </div>
                  <pre className="whitespace-pre-wrap rounded-[6px] border border-[#DCD5C7] bg-[#F2EEE6] p-3.5 font-sans text-xs leading-relaxed text-[#1C1A17]">
                    {selected.report}
                  </pre>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
