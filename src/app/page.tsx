import { SynapseApp } from "@/components/SynapseApp";
import {
  getAgentThreads,
  getGmailTokens,
  getMemRoomsDb,
  getSynapseConfig,
  toPublicConfig,
} from "@/lib/store";
import { ActiveView, GmailStatus } from "@/types/synapse";

export const dynamic = "force-dynamic";

interface PageProps {
  searchParams: Promise<{
    view?: string;
    gmail?: string;
    gmail_error?: string;
  }>;
}

export default async function HomePage({ searchParams }: PageProps) {
  const [params, threads, db, config, tokens] = await Promise.all([
    searchParams,
    getAgentThreads(),
    getMemRoomsDb(),
    getSynapseConfig(),
    getGmailTokens(),
  ]);

  const rawView = params.view;
  const initialView: ActiveView =
    rawView === "agent" ||
    rawView === "memrooms" ||
    rawView === "connectors" ||
    rawView === "settings"
      ? rawView
      : "agent";

  const initialOauthNotice =
    params.gmail === "connected"
      ? {
          type: "success" as const,
          message:
            "Gmail account connected! You can now sync and distill emails into MemRooms.",
        }
      : params.gmail_error
      ? {
          type: "error" as const,
          message: params.gmail_error,
        }
      : null;

  const initialGmailStatus: GmailStatus = {
    oauthConfigured: Boolean(config.googleClientId && config.googleClientSecret),
    connected: Boolean(tokens?.accessToken),
    email: tokens?.email,
    lastSyncAt: tokens?.lastSyncAt,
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
      initialConfig={toPublicConfig(config)}
    />
  );
}
