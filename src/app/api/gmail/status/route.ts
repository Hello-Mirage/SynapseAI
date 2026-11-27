import { NextResponse } from "next/server";
import {
  clearGmailTokens,
  getGmailTokens,
  getMemRoomsDb,
  getSynapseConfig,
} from "@/lib/store";
import { GmailStatus } from "@/types/synapse";

export async function GET() {
  const [config, tokens, db] = await Promise.all([
    getSynapseConfig(),
    getGmailTokens(),
    getMemRoomsDb(),
  ]);

  const status: GmailStatus = {
    oauthConfigured: Boolean(config.googleClientId && config.googleClientSecret),
    connected: Boolean(tokens?.accessToken),
    email: tokens?.email,
    lastSyncAt: tokens?.lastSyncAt,
    ingestedCount: db.ingestedIds.length,
    redirectUri: config.googleRedirectUri,
  };

  return NextResponse.json(status);
}

export async function DELETE() {
  await clearGmailTokens();
  return NextResponse.json({ ok: true });
}
