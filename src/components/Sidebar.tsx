"use client";

import {
  Boxes,
  Calendar,
  Cpu,
  Laptop,
  MailCheck,
  MessageSquare,
  Plug,
  Plus,
  Settings,
  Trash2,
  X,
  Zap,
} from "lucide-react";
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
  interConnected,
  gmailStatus,
  config,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navItems: {
    id: ActiveView;
    label: string;
    icon: typeof MessageSquare;
    badge?: string;
  }[] = [
    { id: "agent", label: "Synapse Agent", icon: MessageSquare },
    {
      id: "autopilot",
      label: "Autopilot",
      icon: Zap,
      badge: autopilotEnabled ? "ON" : undefined,
    },
    {
      id: "memrooms",
      label: "MemRooms",
      icon: Boxes,
      badge: `${roomCount}r · ${shardCount}s`,
    },
    {
      id: "inter",
      label: "Synapse Inter",
      icon: Laptop,
      badge: interConnected ? "PC Live" : undefined,
    },
    {
      id: "connectors",
      label: "Connectors",
      icon: Plug,
      badge: mcpCount > 0 ? `${mcpCount} MCP` : gmailStatus?.connected ? "Google On" : undefined,
    },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  const content = (
    <aside className="flex h-full w-72 flex-col border-r border-white/10 bg-[#0d0d12]">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-500 shadow-lg shadow-indigo-500/25">
            <Cpu className="h-4 w-4 text-white" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight text-white">
              Synapse
            </div>
            <div className="text-[11px] text-zinc-400">
              Automation & MemRooms
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-md p-1 text-zinc-400 hover:bg-white/10 hover:text-white lg:hidden"
          aria-label="Close sidebar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-3">
        <button
          type="button"
          onClick={() => {
            onNewThread();
            onCloseMobile();
          }}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-indigo-500"
        >
          <Plus className="h-4 w-4" />
          New Agent Thread
        </button>
      </div>

      <nav className="space-y-1 px-3" aria-label="Primary navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectView(item.id);
                onCloseMobile();
              }}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm transition ${
                active
                  ? "bg-white/10 font-medium text-white"
                  : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 text-indigo-400" />
                {item.label}
              </span>
              {item.badge && (
                <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 text-[10px] font-medium text-indigo-300">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="mt-5 flex-1 overflow-y-auto px-3">
        <div className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
          Agent Threads
        </div>
        <div className="space-y-1">
          {threads.map((thread) => {
            const isSelected =
              activeView === "agent" && thread.id === activeThreadId;
            return (
              <div
                key={thread.id}
                className={`group flex items-center justify-between rounded-lg px-2.5 py-2 text-sm transition ${
                  isSelected
                    ? "bg-indigo-500/15 text-white ring-1 ring-indigo-500/30"
                    : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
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
                    className="ml-2 rounded p-1 text-zinc-500 opacity-0 transition hover:bg-white/10 hover:text-rose-400 group-hover:opacity-100"
                    aria-label={`Delete ${thread.title}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="space-y-2 border-t border-white/10 p-3 text-xs">
        <div className="flex items-center justify-between rounded-lg bg-[#13131b] px-3 py-2">
          <span className="text-zinc-400">AI Mode</span>
          <span className="font-mono text-[11px] text-indigo-300">
            {config?.provider ?? "auto"}
          </span>
        </div>
        <div className="flex items-center justify-between rounded-lg bg-[#13131b] px-3 py-2">
          <span className="flex items-center gap-1.5 text-zinc-400">
            <MailCheck className="h-3.5 w-3.5 text-emerald-400" />
            Gmail
          </span>
          <span
            className={`text-[11px] font-medium ${
              gmailStatus?.connected ? "text-emerald-400" : "text-zinc-500"
            }`}
          >
            {gmailStatus?.connected ? "Connected" : "Optional"}
          </span>
        </div>
        <div className="flex items-center justify-between rounded-lg bg-[#13131b] px-3 py-2">
          <span className="flex items-center gap-1.5 text-zinc-400">
            <Calendar className="h-3.5 w-3.5 text-sky-400" />
            Calendar
          </span>
          <span
            className={`text-[11px] font-medium ${
              gmailStatus?.calendarConnected
                ? "text-emerald-400"
                : "text-zinc-500"
            }`}
          >
            {gmailStatus?.calendarConnected ? "Connected" : "Optional"}
          </span>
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
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
