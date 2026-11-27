export type ActiveView = "agent" | "memrooms" | "connectors" | "settings";

export type LLMProvider = "auto" | "gemini" | "openai" | "ollama" | "local";

export interface SynapseConfig {
  provider: LLMProvider;
  geminiApiKey?: string;
  geminiModel: string;
  openaiApiKey?: string;
  openaiModel: string;
  ollamaBaseUrl: string;
  ollamaModel: string;
  googleClientId?: string;
  googleClientSecret?: string;
  googleRedirectUri: string;
}

export interface PublicSynapseConfig {
  provider: LLMProvider;
  geminiConfigured: boolean;
  geminiModel: string;
  openaiConfigured: boolean;
  openaiModel: string;
  ollamaBaseUrl: string;
  ollamaModel: string;
  googleOauthConfigured: boolean;
  googleClientIdPreview?: string;
  googleRedirectUri: string;
}

export interface ShardSource {
  channel: "gmail" | "manual" | "sample";
  externalId?: string;
  from?: string;
  subject?: string;
  receivedAt: string;
}

export interface MemShard {
  id: string;
  roomIds: string[];
  subjects: string[];
  objects: string[];
  nouns: string[];
  timeAnchor: string;
  tie: string;
  fact: string;
  source: ShardSource;
  createdAt: string;
}

export interface MemRoom {
  id: string;
  name: string;
  description: string;
  keywords: string[];
  shardIds: string[];
  linkedRoomIds: string[];
  updatedAt: string;
}

export interface MemRoomsDatabase {
  rooms: MemRoom[];
  shards: MemShard[];
  ingestedIds: string[];
}

export interface DecomposedContext {
  label: string;
  subjects: string[];
  objects: string[];
  nouns: string[];
  timeHints: string[];
  roomHints: string[];
}

export interface MatchedRoomInfo {
  id: string;
  name: string;
  score: number;
  matchedTokens: string[];
}

export interface MemRoomTrace {
  decomposedContexts: DecomposedContext[];
  searchableTokens: string[];
  matchedRooms: MatchedRoomInfo[];
  recalledShards: MemShard[];
  providerUsed: string;
}

export interface AgentMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  trace?: MemRoomTrace;
}

export interface AgentThread {
  id: string;
  title: string;
  updatedAt: string;
  messages: AgentMessage[];
}

export interface GmailTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  email?: string;
  lastSyncAt?: string;
}

export interface GmailStatus {
  oauthConfigured: boolean;
  connected: boolean;
  email?: string;
  lastSyncAt?: string;
  ingestedCount: number;
  redirectUri: string;
}
