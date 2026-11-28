import { SynapseApp } from "@/components/SynapseApp";
import { getAutopilotPublicState } from "@/lib/autopilot";
import { getCalendarStatus } from "@/lib/calendar";
import { toPublicInterState } from "@/lib/inter";
import { MCP_PRESETS } from "@/lib/mcp";
import {
  getAgentThreads,
  getGmailTokens,
  getInterDb,
  getMcpDb,
  getMemRoomsDb,
  getSynapseConfig,
  toPublicConfig,
  toPublicMcpServer,
} from "@/lib/store";
import { ActiveView, GmailStatus } from "@/types/synapse";

export const dynamic = "force-dynamic";

interface PageProps {
  searchParams: Promise<{
    view?: string;
    gmail?: string;
    gmail_error?: string;
    mcp?: string;
    mcp_name?: string;
    mcp_error?: string;
  }>;
}

export default async function WorkspacePage({ searchParams }: PageProps) {
  const [
    params,
    threads,
    db,
    config,
    tokens,
    interDb,
    calStatus,
    mcpDb,
    autopilotState,
  ] = await Promise.all([
    searchParams,
    getAgentThreads(),
    getMemRoomsDb(),
    getSynapseConfig(),
    getGmailTokens(),
    getInterDb(),
    getCalendarStatus(),
    getMcpDb(),
    getAutopilotPublicState(),
  ]);

  const rawView = params.view;
  const initialView: ActiveView =
    rawView === "agent" ||
    rawView === "autopilot" ||
    rawView === "memrooms" ||
    rawView === "inter" ||
    rawView === "connectors" ||
    rawView === "settings"
      ? rawView
      : "agent";

  const initialOauthNotice =
    params.gmail === "connected"
      ? {
          type: "success" as const,
          message:
            "Google account connected! You can now sync Gmail and Google Calendar into MemRooms.",
        }
      : params.gmail_error
      ? {
          type: "error" as const,
          message: params.gmail_error,
        }
      : params.mcp === "connected"
      ? {
          type: "success" as const,
          message: `${params.mcp_name || "MCP server"} authorized via OAuth and tools discovered!`,
        }
      : params.mcp_error
      ? {
          type: "error" as const,
          message: params.mcp_error,
        }
      : null;

  const calendarConnected = Boolean(
    tokens?.accessToken &&
      tokens.scopes?.some((s) => s.toLowerCase().includes("calendar"))
  );

  const initialGmailStatus: GmailStatus = {
    oauthConfigured: Boolean(config.googleClientId && config.googleClientSecret),
    googleClientId: config.googleClientId || undefined,
    connected: Boolean(tokens?.accessToken),
    calendarConnected,
    email: tokens?.email,
    lastSyncAt: tokens?.lastSyncAt,
    calendarLastSyncAt: tokens?.calendarLastSyncAt,
    ingestedCount: db.ingestedIds.length,
    redirectUri: config.googleRedirectUri,
  };

  return (
    <SynapseApp
      initialView={initialView}
      initialOauthNotice={initialOauthNotice}
      initialThreads={threads}
      initialDb={db}
      initialGmailStatus={initialGmailStatus}
      initialCalendarStatus={calStatus}
      initialMcpServers={mcpDb.servers.map(toPublicMcpServer)}
      initialMcpPresets={MCP_PRESETS}
      initialConfig={toPublicConfig(config)}
      initialInterState={toPublicInterState(interDb)}
      initialAutopilotState={autopilotState}
    />
  );
}
