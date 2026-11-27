"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Menu } from "lucide-react";
import {
  ActiveView,
  AgentThread,
  GmailStatus,
  MemRoom,
  MemRoomsDatabase,
  MemShard,
  PublicSynapseConfig,
} from "@/types/synapse";
import { AgentWorkspace } from "./AgentWorkspace";
import { ConnectorsPanel } from "./ConnectorsPanel";
import { MemRoomsExplorer } from "./MemRoomsExplorer";
import { SettingsPanel } from "./SettingsPanel";
import { Sidebar } from "./Sidebar";

interface SynapseAppProps {
  initialView?: ActiveView;
  initialOauthNotice?: { type: "success" | "error"; message: string } | null;
  initialThreads: AgentThread[];
  initialDb: MemRoomsDatabase;
  initialGmailStatus: GmailStatus;
  initialConfig: PublicSynapseConfig;
}

export function SynapseApp({
  initialView = "agent",
  initialOauthNotice = null,
  initialThreads,
  initialDb,
  initialGmailStatus,
  initialConfig,
}: SynapseAppProps) {
  const [activeView, setActiveView] = useState<ActiveView>(initialView);
  const [threads, setThreads] = useState<AgentThread[]>(initialThreads);
  const [activeThreadId, setActiveThreadId] = useState<string>(
    initialThreads[0]?.id ?? ""
  );
  const [db, setDb] = useState<MemRoomsDatabase>(initialDb);
  const [gmailStatus, setGmailStatus] =
    useState<GmailStatus | null>(initialGmailStatus);
  const [config, setConfig] = useState<PublicSynapseConfig | null>(initialConfig);
  const [oauthNotice, setOauthNotice] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(initialOauthNotice);

  const [isSending, setIsSending] = useState(false);
  const [isMutatingMemRooms, setIsMutatingMemRooms] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const refreshAll = useCallback(async () => {
    const [agentRes, memRes, gmailRes, settingsRes] = await Promise.all([
      fetch("/api/agent"),
      fetch("/api/memrooms"),
      fetch("/api/gmail/status"),
      fetch("/api/settings"),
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
    if (settingsRes.ok) {
      setConfig((await settingsRes.json()) as PublicSynapseConfig);
    }
  }, []);

  useEffect(() => {
    if (window.location.search) {
      window.history.replaceState({}, "", "/");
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
      createdShards: MemShard[];
      touchedRooms: MemRoom[];
    };
    if (!res.ok) {
      throw new Error(data.error ?? "Gmail sync failed.");
    }
    await refreshAll();
    return data;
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
      const gmailRes = await fetch("/api/gmail/status");
      if (gmailRes.ok) {
        setGmailStatus((await gmailRes.json()) as GmailStatus);
      }
    }
  };

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#09090b] text-zinc-100">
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
        gmailStatus={gmailStatus}
        config={config}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      <main className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/5"
          >
            <Menu className="h-4 w-4" />
            Menu
          </button>
          <span className="text-xs font-semibold text-white">Synapse</span>
        </div>

        <div className="min-h-0 flex-1">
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

          {activeView === "memrooms" && (
            <MemRoomsExplorer
              db={db}
              onIngestEmail={handleIngestEmail}
              onDeleteShard={handleDeleteShard}
              onResetDb={handleResetDb}
              isMutating={isMutatingMemRooms}
            />
          )}

          {activeView === "connectors" && (
            <ConnectorsPanel
              gmailStatus={gmailStatus}
              oauthNotice={oauthNotice}
              onSyncGmail={handleSyncGmail}
              onDisconnectGmail={handleDisconnectGmail}
              onOpenSettings={() => setActiveView("settings")}
            />
          )}

          {activeView === "settings" && config && (
            <SettingsPanel config={config} onSaveConfig={handleSaveConfig} />
          )}
        </div>
      </main>
    </div>
  );
}
