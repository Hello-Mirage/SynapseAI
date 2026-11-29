"use client";

import Link from "next/link";
import { RotateCcw, ShieldAlert, X } from "lucide-react";
import { SynapseLogo } from "@/components/SynapseLogo";
import {
  ActiveView,
  AgentThread,
  GmailStatus,
  PublicSynapseConfig,
} from "@/types/synapse";

interface SidebarProps {
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  threads: AgentThread[];
  activeThreadId: string;
  onSelectThread: (id: string) => void;
  onNewThread: () => void;
  onDeleteThread: (id: string) => void;
  roomCount: number;
  shardCount: number;
  mcpCount: number;
  autopilotEnabled: boolean;
  killSwitchActive?: boolean;
  onToggleKillSwitch?: () => void;
  interConnected: boolean;
  gmailStatus: GmailStatus | null;
  config: PublicSynapseConfig | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeView,
  onSelectView,
  threads,
  activeThreadId,
  onSelectThread,
  onNewThread,
  onDeleteThread,
  roomCount,
  shardCount,
  mcpCount,
  autopilotEnabled,
  killSwitchActive = false,
  onToggleKillSwitch,
  interConnected,
  gmailStatus,
  config,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navItems: {
    id: ActiveView;
    label: string;
    badge?: string;
  }[] = [
    { id: "agent", label: "Agent" },
    {
      id: "autopilot",
      label: "Autopilot",
      badge: autopilotEnabled ? "ON" : undefined,
    },
    { id: "modules", label: "Modules" },
    { id: "schedule", label: "Schedule" },
    {
      id: "memrooms",
      label: "Memory",
      badge: `${roomCount} rooms · ${shardCount} shards`,
    },
    {
      id: "inter",
      label: "Voice",
      badge: interConnected ? "Live" : undefined,
    },
    {
      id: "connectors",
      label: "Connectors",
      badge:
        mcpCount > 0
          ? `${mcpCount} MCP`
          : gmailStatus?.connected
            ? "Google on"
            : undefined,
    },
    { id: "sandbox", label: "Sandbox", badge: "Arena" },
    { id: "settings", label: "Settings" },
  ];

  const content = (
    <aside className="flex h-full w-72 flex-col border-r border-line bg-paper text-ink">
      <div className="flex items-start justify-between border-b border-line px-6 py-6">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-2 hover:opacity-75"
          >
            <SynapseLogo className="h-6 w-6 shrink-0" />
            <span className="wordmark text-sm">Synapse</span>
          </Link>
          <div className="mt-1.5 text-xs text-quiet">Just ask.</div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="btn-quiet p-1 lg:hidden"
          aria-label="Close sidebar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="space-y-1.5 px-6 pt-5" aria-label="Primary navigation">
        {navItems.map((item) => {
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectView(item.id);
                onCloseMobile();
              }}
              className={`flex w-full items-center justify-between py-2 text-sm transition-colors duration-150 ${
                active ? "font-medium text-ink" : "text-quiet hover:text-ink"
              }`}
            >
              <span
                className={
                  active ? "underline decoration-ink underline-offset-4" : ""
                }
              >
                {item.label}
              </span>
              {item.badge && (
                <span className="text-xs font-normal text-quiet">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="mt-6 flex-1 overflow-y-auto px-6">
        <div className="mb-4">
          <button
            type="button"
            onClick={() => {
              onNewThread();
              onCloseMobile();
            }}
            className="btn-quiet"
          >
            New conversation
          </button>
        </div>

        <div className="mb-2.5 text-xs text-quiet">Conversations</div>
        <div className="space-y-2">
          {threads.map((thread) => {
            const isSelected =
              activeView === "agent" && thread.id === activeThreadId;
            return (
              <div
                key={thread.id}
                className={`group flex items-center justify-between border-l py-1 pl-3 text-sm transition-colors duration-150 ${
                  isSelected
                    ? "border-ink font-medium text-ink"
                    : "border-transparent text-quiet hover:text-ink"
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectThread(thread.id);
                    onSelectView("agent");
                    onCloseMobile();
                  }}
                  className="flex-1 truncate text-left"
                >
                  {thread.title}
                </button>
                {threads.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteThread(thread.id)}
                    className="ml-2 text-xs text-quiet opacity-0 transition-opacity duration-150 hover:text-ink hover:underline hover:underline-offset-3 group-hover:opacity-100"
                    aria-label={`Delete ${thread.title}`}
                  >
                    Delete
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="border-t border-line px-6 py-4 text-xs">
        {onToggleKillSwitch && (
          <button
            type="button"
            onClick={onToggleKillSwitch}
            className={`mb-3 flex w-full items-center justify-center gap-2 rounded-[7px] border px-3 py-2 text-xs font-medium transition-colors ${
              killSwitchActive
                ? "border-[#8A2E24] bg-[#8A2E24] text-[#FAF7F1] hover:bg-[#70241C]"
                : "border-[#C97B72] bg-[#FAF7F1] text-[#8A2E24] hover:bg-[#F5E6E4]"
            }`}
          >
            {killSwitchActive ? (
              <>
                <RotateCcw className="h-3.5 w-3.5" />
                Kill Switch Active · Resume
              </>
            ) : (
              <>
                <ShieldAlert className="h-3.5 w-3.5" />
                Emergency Kill Switch
              </>
            )}
          </button>
        )}

        <div className="divide-y divide-line">
          <div className="flex items-center justify-between py-2">
            <span className="text-quiet">AI Mode</span>
            <span className="text-ink">{config?.provider ?? "auto"}</span>
          </div>
          <div className="flex items-center justify-between py-2">
            <span className="text-quiet">Gmail</span>
            <span className={gmailStatus?.connected ? "text-ink" : "text-quiet"}>
              {gmailStatus?.connected ? "Connected" : "Optional"}
            </span>
          </div>
          <div className="flex items-center justify-between py-2">
            <span className="text-quiet">Calendar</span>
            <span
              className={
                gmailStatus?.calendarConnected ? "text-ink" : "text-quiet"
              }
            >
              {gmailStatus?.calendarConnected ? "Connected" : "Optional"}
            </span>
          </div>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden h-full lg:block">{content}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-ink/20 transition-opacity duration-200"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
