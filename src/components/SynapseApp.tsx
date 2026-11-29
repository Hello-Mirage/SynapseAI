"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Menu } from "lucide-react";
import type { McpPreset } from "@/lib/mcp";
import {
  ActiveView,
  AgentThread,
  AutopilotPublicState,
  CalendarStatus,
  GmailStatus,
  InterPublicState,
  McpPublicServer,
  MemRoom,
  MemRoomsDatabase,
  MemShard,
  PublicSynapseConfig,
} from "@/types/synapse";
import { AgentWorkspace } from "./AgentWorkspace";
import { AutopilotPanel } from "./AutopilotPanel";
import { ConnectorsPanel } from "./ConnectorsPanel";
import { InterPanel } from "./InterPanel";
import { MemRoomsExplorer } from "./MemRoomsExplorer";
import { ModulesPanel } from "./ModulesPanel";
import { SandboxArena } from "./SandboxArena";
import { SchedulePanel } from "./SchedulePanel";
import { SettingsPanel } from "./SettingsPanel";
import { Sidebar } from "./Sidebar";

interface SynapseAppProps {
  initialView?: ActiveView;
  initialOauthNotice?: { type: "success" | "error"; message: string } | null;
  initialThreads: AgentThread[];
  initialDb: MemRoomsDatabase;
  initialGmailStatus: GmailStatus;
  initialCalendarStatus: CalendarStatus;
  initialMcpServers: McpPublicServer[];
  initialMcpPresets: McpPreset[];
  initialConfig: PublicSynapseConfig;
  initialInterState: InterPublicState;
  initialAutopilotState: AutopilotPublicState;
}

export function SynapseApp({
  initialView = "agent",
  initialOauthNotice = null,
  initialThreads,
  initialDb,
  initialGmailStatus,
  initialCalendarStatus,
  initialMcpServers,
  initialMcpPresets,
  initialConfig,
  initialInterState,
  initialAutopilotState,
}: SynapseAppProps) {
  const [activeView, setActiveView] = useState<ActiveView>(initialView);
  const [threads, setThreads] = useState<AgentThread[]>(initialThreads);
  const [activeThreadId, setActiveThreadId] = useState<string>(
    initialThreads[0]?.id ?? ""
  );
  const [db, setDb] = useState<MemRoomsDatabase>(initialDb);
  const [gmailStatus, setGmailStatus] =
    useState<GmailStatus | null>(initialGmailStatus);
  const [calendarStatus, setCalendarStatus] =
    useState<CalendarStatus | null>(initialCalendarStatus);
  const [mcpServers, setMcpServers] =
    useState<McpPublicServer[]>(initialMcpServers);
  const [config, setConfig] = useState<PublicSynapseConfig | null>(initialConfig);
  const [interState, setInterState] =
    useState<InterPublicState>(initialInterState);
  const [autopilotState, setAutopilotState] =
    useState<AutopilotPublicState>(initialAutopilotState);
  const [oauthNotice, setOauthNotice] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(initialOauthNotice);

  const [isSending, setIsSending] = useState(false);
  const [isMutatingMemRooms, setIsMutatingMemRooms] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const refreshInter = useCallback(async () => {
    const res = await fetch("/api/inter/status");
    if (res.ok) {
      setInterState((await res.json()) as InterPublicState);
    }
  }, []);

  const refreshAutopilot = useCallback(async () => {
    const res = await fetch("/api/autopilot");
    if (res.ok) {
      setAutopilotState((await res.json()) as AutopilotPublicState);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    const [
      agentRes,
      memRes,
      gmailRes,
      calRes,
      mcpRes,
      settingsRes,
      interRes,
      autoRes,
    ] = await Promise.all([
      fetch("/api/agent"),
      fetch("/api/memrooms"),
      fetch("/api/gmail/status"),
      fetch("/api/calendar"),
      fetch("/api/mcp"),
      fetch("/api/settings"),
      fetch("/api/inter/status"),
      fetch("/api/autopilot"),
    ]);

    if (agentRes.ok) {
      const data = (await agentRes.json()) as { threads: AgentThread[] };
      setThreads(data.threads);
      setActiveThreadId((prev) => prev || data.threads[0]?.id || "");
    }
    if (memRes.ok) {
      setDb((await memRes.json()) as MemRoomsDatabase);
    }
    if (gmailRes.ok) {
      setGmailStatus((await gmailRes.json()) as GmailStatus);
    }
    if (calRes.ok) {
      setCalendarStatus((await calRes.json()) as CalendarStatus);
    }
    if (mcpRes.ok) {
      const data = (await mcpRes.json()) as { servers: McpPublicServer[] };
      setMcpServers(data.servers);
    }
    if (settingsRes.ok) {
      setConfig((await settingsRes.json()) as PublicSynapseConfig);
    }
    if (interRes.ok) {
      setInterState((await interRes.json()) as InterPublicState);
    }
    if (autoRes.ok) {
      setAutopilotState((await autoRes.json()) as AutopilotPublicState);
    }
  }, []);

  useEffect(() => {
    if (!interState.connected) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch("/api/agent");
        if (!res.ok) return;
        const data = (await res.json()) as { threads: AgentThread[] };
        setThreads((prev) => {
          const newest = data.threads[0];
          if (
            newest &&
            newest.id.startsWith("thread-voice-") &&
            !prev.some((t) => t.id === newest.id)
          ) {
            setActiveThreadId(newest.id);
          }
          return data.threads;
        });
      } catch {
        // Non-fatal
      }
    }, 3500);
    return () => clearInterval(timer);
  }, [interState.connected]);

  useEffect(() => {
    if (window.location.search) {
      window.history.replaceState({}, "", "/workspace");
    }
  }, []);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) ?? threads[0],
    [threads, activeThreadId]
  );

  const handleNewThread = async () => {
    const res = await fetch("/api/agent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create-thread" }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        thread: AgentThread;
        threads: AgentThread[];
      };
      setThreads(data.threads);
      setActiveThreadId(data.thread.id);
      setActiveView("agent");
    }
  };

  const handleDeleteThread = async (threadId: string) => {
    const res = await fetch(
      `/api/agent?threadId=${encodeURIComponent(threadId)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      const data = (await res.json()) as { threads: AgentThread[] };
      setThreads(data.threads);
      if (activeThreadId === threadId) {
        setActiveThreadId(data.threads[0]?.id ?? "");
      }
    }
  };

  const handleSendMessage = async (message: string) => {
    setIsSending(true);
    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          threadId: activeThread?.id,
          message,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          thread: AgentThread;
          threads: AgentThread[];
        };
        setThreads(data.threads);
        setActiveThreadId(data.thread.id);
        await refreshAll();
      }
    } finally {
      setIsSending(false);
    }
  };

  const handleIngestEmail = async (payload: {
    from: string;
    subject: string;
    body: string;
  }) => {
    setIsMutatingMemRooms(true);
    try {
      const res = await fetch("/api/memrooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ingest", ...payload }),
      });
      if (res.ok) {
        const data = (await res.json()) as { db: MemRoomsDatabase };
        setDb(data.db);
      }
    } finally {
      setIsMutatingMemRooms(false);
    }
  };

  const handleDeleteShard = async (shardId: string) => {
    setIsMutatingMemRooms(true);
    try {
      const res = await fetch("/api/memrooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete-shard", shardId }),
      });
      if (res.ok) {
        setDb((await res.json()) as MemRoomsDatabase);
      }
    } finally {
      setIsMutatingMemRooms(false);
    }
  };

  const handleResetDb = async (seedSamples: boolean) => {
    setIsMutatingMemRooms(true);
    try {
      const res = await fetch("/api/memrooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset", seedSamples }),
      });
      if (res.ok) {
        setDb((await res.json()) as MemRoomsDatabase);
      }
    } finally {
      setIsMutatingMemRooms(false);
    }
  };

  const handleSyncGmail = async (options: {
    maxResults: number;
    query: string;
    allowMore?: boolean;
    pageToken?: string;
  }) => {
    const res = await fetch("/api/gmail/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(options),
    });
    const data = (await res.json()) as {
      error?: string;
      fetched: number;
      ingested: number;
      skipped: number;
      nextPageToken?: string;
      createdShards: MemShard[];
      touchedRooms: MemRoom[];
    };
    if (!res.ok) {
      throw new Error(data.error ?? "Gmail sync failed.");
    }
    await refreshAll();
    return data;
  };

  const handleSyncCalendar = async (daysAhead: number) => {
    const res = await fetch("/api/calendar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "sync", daysAhead }),
    });
    const data = (await res.json()) as {
      error?: string;
      fetched: number;
      ingested: number;
      skipped: number;
      status?: CalendarStatus;
    };
    if (!res.ok) {
      throw new Error(data.error ?? "Calendar sync failed.");
    }
    await refreshAll();
    return data;
  };

  const handleCreateCalendarEvent = async (payload: {
    summary: string;
    startIso: string;
    endIso?: string;
    location?: string;
  }) => {
    const res = await fetch("/api/calendar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create", ...payload }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      throw new Error(data.error ?? "Failed to create event.");
    }
    await refreshAll();
  };

  const handleDisconnectGmail = async () => {
    await fetch("/api/gmail/status", { method: "DELETE" });
    setOauthNotice(null);
    await refreshAll();
  };

  const handleSaveConfig = async (payload: Record<string, unknown>) => {
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      setConfig((await res.json()) as PublicSynapseConfig);
      await refreshAll();
      const gmailRes = await fetch("/api/gmail/status");
      if (gmailRes.ok) {
        return (await gmailRes.json()) as GmailStatus;
      }
    }
    return null;
  };

  const handleInterAction = async (payload: Record<string, unknown>) => {
    const res = await fetch("/api/inter/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as InterPublicState & {
      state?: InterPublicState;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error ?? "Inter action failed.");
    }
    setInterState(data.state ?? data);
  };

  const handleMcpAction = async (payload: Record<string, unknown>) => {
    const res = await fetch("/api/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      error?: string;
      servers?: McpPublicServer[];
      discoverError?: string;
      requiresAuth?: boolean;
      authUrl?: string;
      result?: { serverName: string; toolName: string; output: string; ok: boolean };
    };
    if (!res.ok) {
      throw new Error(data.error ?? "MCP request failed.");
    }
    if (data.servers) {
      setMcpServers(data.servers);
    }
    return data;
  };

  const handleAutopilotAction = async (payload: Record<string, unknown>) => {
    const res = await fetch("/api/autopilot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as AutopilotPublicState & {
      state?: AutopilotPublicState;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error ?? "Autopilot request failed.");
    }
    setAutopilotState(data.state ?? data);
    await refreshAll();
  };

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-paper text-ink">
      <Sidebar
        activeView={activeView}
        onSelectView={setActiveView}
        threads={threads}
        activeThreadId={activeThread?.id ?? ""}
        onSelectThread={setActiveThreadId}
        onNewThread={() => void handleNewThread()}
        onDeleteThread={(id) => void handleDeleteThread(id)}
        roomCount={db.rooms.length}
        shardCount={db.shards.length}
        mcpCount={mcpServers.filter((s) => s.enabled).length}
        autopilotEnabled={autopilotState.enabled}
        killSwitchActive={autopilotState.killSwitch}
        onToggleKillSwitch={() =>
          void handleAutopilotAction({
            action: autopilotState.killSwitch
              ? "resume-from-killswitch"
              : "kill-switch",
          })
        }
        interConnected={interState.connected}
        gmailStatus={gmailStatus}
        config={config}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      <main className="flex min-w-0 flex-1 flex-col bg-paper">
        <div className="flex items-center justify-between border-b border-line bg-paper px-5 py-3 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            className="btn-quiet text-xs"
          >
            <Menu className="h-4 w-4" />
            Menu
          </button>
          <span className="wordmark text-xs">Synapse</span>
        </div>

        <div className="min-h-0 flex-1 px-6 py-6 sm:px-10 sm:py-8 lg:px-12 lg:py-10">
          {activeView === "agent" && activeThread && (
            <AgentWorkspace
              thread={activeThread}
              roomCount={db.rooms.length}
              shardCount={db.shards.length}
              onSendMessage={handleSendMessage}
              isSending={isSending}
              onOpenMemRooms={() => setActiveView("memrooms")}
            />
          )}

          {activeView === "autopilot" && (
            <AutopilotPanel
              state={autopilotState}
              onRefresh={refreshAutopilot}
              onAction={handleAutopilotAction}
            />
          )}

          {activeView === "modules" && <ModulesPanel />}

          {activeView === "schedule" && <SchedulePanel />}

          {activeView === "memrooms" && (
            <MemRoomsExplorer
              db={db}
              onIngestEmail={handleIngestEmail}
              onDeleteShard={handleDeleteShard}
              onResetDb={handleResetDb}
              isMutating={isMutatingMemRooms}
            />
          )}

          {activeView === "inter" && (
            <InterPanel
              state={interState}
              onRefresh={refreshInter}
              onAction={handleInterAction}
            />
          )}

          {activeView === "connectors" && (
            <ConnectorsPanel
              gmailStatus={gmailStatus}
              calendarStatus={calendarStatus}
              mcpServers={mcpServers}
              mcpPresets={initialMcpPresets}
              oauthNotice={oauthNotice}
              onSyncGmail={handleSyncGmail}
              onSyncCalendar={handleSyncCalendar}
              onCreateCalendarEvent={handleCreateCalendarEvent}
              onDisconnectGmail={handleDisconnectGmail}
              onSaveGoogleClient={handleSaveConfig}
              onRefreshStatus={refreshAll}
              onMcpAction={handleMcpAction}
            />
          )}

          {activeView === "sandbox" && (
            <SandboxArena
              autopilotState={autopilotState}
              roomCount={db.rooms.length}
              shardCount={db.shards.length}
              onRefreshAll={refreshAll}
            />
          )}

          {activeView === "settings" && config && (
            <SettingsPanel
              config={config}
              onSaveConfig={async (payload) => {
                await handleSaveConfig(payload);
              }}
            />
          )}
        </div>
      </main>
    </div>
  );
}
