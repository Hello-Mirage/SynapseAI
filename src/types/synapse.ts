export type ActiveView =
  | "agent"
  | "autopilot"
  | "modules"
  | "schedule"
  | "memrooms"
  | "inter"
  | "connectors"
  | "sandbox"
  | "settings";

export interface ModuleStep {
  label: string;
  detail: string;
  status: "done" | "skipped" | "blocked" | "pending";
}

export interface ModuleAsset {
  kind:
    | "memroom_shard"
    | "timetable_block"
    | "calendar_event"
    | "bill"
    | "followup"
    | "pc_skill"
    | "mcp_call"
    | "note"
    | "pdf"
    | "notebooklm"
    | "video"
    | "email_declutter"
    | "report";
  title: string;
  detail: string;
  url?: string;
}

export interface AutomationModule {
  id: string;
  title: string;
  triggerSource: "gmail" | "whatsapp" | "telegram" | "webhook" | "agent" | "voice" | "manual";
  status: "completed" | "awaiting_approval" | "blocked" | "partial";
  inputSummary: string;
  report: string;
  steps: ModuleStep[];
  assets: ModuleAsset[];
  createdAt: string;
  completedAt: string;
}

export type ScheduleBlockKind =
  | "class"
  | "study"
  | "exam"
  | "assignment"
  | "personal";

export interface ScheduleBlock {
  id: string;
  title: string;
  day: string;
  startTime: string;
  endTime: string;
  kind: ScheduleBlockKind;
  location?: string;
  notes?: string;
  completed?: boolean;
  autoAdjusted?: boolean;
  externalId?: string;
  updatedAt: string;
}

export interface ScheduleDatabase {
  blocks: ScheduleBlock[];
  lastAdjustedReason?: string;
  updatedAt: string;
}

export type InterSkillName =
  | "system_info"
  | "screenshot"
  | "open_url"
  | "open_app"
  | "mouse_action"
  | "keyboard_action"
  | "clipboard_read"
  | "clipboard_write"
  | "run_shell";

export interface InterDevice {
  deviceId: string;
  deviceName: string;
  platform: string;
  deviceToken: string;
  enabledSkills: InterSkillName[];
  pairedAt: string;
  lastHeartbeatAt: string;
}

export interface InterCommand {
  id: string;
  skill: InterSkillName;
  args: Record<string, unknown>;
  status: "queued" | "running" | "completed" | "failed" | "rejected";
  output?: string;
  screenshotBase64?: string;
  error?: string;
  requestedBy: "user" | "agent";
  createdAt: string;
  completedAt?: string;
}

export interface VoiceSessionChunk {
  index: number;
  transcript: string;
  durationMs: number;
  providerUsed: string;
  createdAt: string;
}

export interface VoiceSession {
  id: string;
  status: "listening" | "completed";
  chunks: VoiceSessionChunk[];
  fullTranscript: string;
  agentReply?: string;
  startedAt: string;
  completedAt?: string;
}

export interface InterDatabase {
  pairingCode: string;
  device: InterDevice | null;
  commands: InterCommand[];
  voiceSessions: VoiceSession[];
}

export interface InterPublicState {
  connected: boolean;
  pairingCode: string;
  device: Omit<InterDevice, "deviceToken"> | null;
  commands: InterCommand[];
  voiceSessions: VoiceSession[];
}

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
  channel:
    | "gmail"
    | "calendar"
    | "mcp"
    | "webhook"
    | "whatsapp"
    | "folder"
    | "agent"
    | "manual"
    | "sample";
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

export interface McpToolTrace {
  serverId: string;
  serverName: string;
  toolName: string;
  args: Record<string, unknown>;
  output: string;
  ok: boolean;
}

export interface CalendarActionTrace {
  action: "list" | "create" | "sync";
  summary: string;
  start?: string;
  status: string;
}

export interface MemRoomTrace {
  decomposedContexts: DecomposedContext[];
  searchableTokens: string[];
  matchedRooms: MatchedRoomInfo[];
  recalledShards: MemShard[];
  dispatchedCommands?: InterCommand[];
  mcpCalls?: McpToolTrace[];
  calendarActions?: CalendarActionTrace[];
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

export interface CalendarEventItem {
  id: string;
  summary: string;
  description?: string;
  start: string;
  end: string;
  location?: string;
  attendees: string[];
  htmlLink?: string;
}

export interface GmailTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  email?: string;
  scopes?: string[];
  lastSyncAt?: string;
  calendarLastSyncAt?: string;
  calendarEvents?: CalendarEventItem[];
}

export interface GmailStatus {
  oauthConfigured: boolean;
  googleClientId?: string;
  connected: boolean;
  calendarConnected: boolean;
  email?: string;
  lastSyncAt?: string;
  calendarLastSyncAt?: string;
  ingestedCount: number;
  redirectUri: string;
}

export interface CalendarStatus {
  oauthConfigured: boolean;
  googleClientId?: string;
  connected: boolean;
  calendarConnected: boolean;
  email?: string;
  lastSyncAt?: string;
  upcomingEvents: CalendarEventItem[];
}

export type McpTransportType = "stdio" | "http" | "sse";

export interface McpToolInfo {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface McpOAuthState {
  clientInformation?: Record<string, unknown>;
  tokens?: Record<string, unknown>;
  codeVerifier?: string;
  state?: string;
  discoveryState?: Record<string, unknown>;
  pendingAuthUrl?: string;
}

export interface McpServerConfig {
  id: string;
  name: string;
  category: string;
  description?: string;
  transport: McpTransportType;
  enabled: boolean;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
  oauth?: McpOAuthState;
  tools: McpToolInfo[];
  lastConnectedAt?: string;
  lastError?: string;
  createdAt: string;
}

export interface McpPublicServer {
  id: string;
  name: string;
  category: string;
  description?: string;
  transport: McpTransportType;
  enabled: boolean;
  command?: string;
  args?: string[];
  envKeys: string[];
  url?: string;
  headerKeys: string[];
  oauthConnected: boolean;
  pendingAuthUrl?: string;
  tools: McpToolInfo[];
  lastConnectedAt?: string;
  lastError?: string;
  createdAt: string;
}

export interface McpDatabase {
  servers: McpServerConfig[];
}

export interface AutopilotRules {
  autoDistillToMemRooms: boolean;
  autoScheduleCalendar: boolean;
  autoRunMcpTasks: boolean;
  autoNotifyInterPc: boolean;
  autoHandleBills: boolean;
  autoDraftFollowups: boolean;
}

export interface BillRecord {
  id: string;
  vendor: string;
  invoiceNumber?: string;
  amount?: string;
  currency?: string;
  dueDate?: string;
  subject: string;
  from: string;
  paymentUrl?: string;
  status: "pending_approval" | "paid" | "rejected";
  telegramMessageId?: number;
  externalId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FollowupDraft {
  id: string;
  to: string;
  subject: string;
  originalSubject: string;
  draftBody: string;
  status: "pending_approval" | "sent" | "approved" | "rejected";
  telegramMessageId?: number;
  externalId?: string;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TelegramBotConfig {
  botToken: string;
  chatId: string;
  lastUpdateId?: number;
  botUsername?: string;
}

export interface TelegramPublicState {
  configured: boolean;
  chatId: string;
  botUsername?: string;
}

export interface AutopilotRunLog {
  id: string;
  triggerSource: "gmail" | "webhook" | "calendar" | "manual";
  eventTitle: string;
  from: string;
  distilledRooms: string[];
  distilledShardsCount: number;
  calendarActions: CalendarActionTrace[];
  mcpActions: McpToolTrace[];
  interActions: string[];
  summary: string;
  status: "completed" | "partial" | "skipped";
  createdAt: string;
}

export interface AutopilotActivityEntry {
  id: string;
  timestamp: string;
  action: string;
  outcome: "doing" | "done" | "skipped" | "blocked" | "waiting";
  reason: string;
}

export interface AutopilotDatabase {
  enabled: boolean;
  killSwitch?: boolean;
  killSwitchAt?: string;
  pollIntervalSec: number;
  gmailQuery: string;
  webhookSecret: string;
  rules: AutopilotRules;
  lastRunAt?: string;
  lastError?: string;
  logs: AutopilotRunLog[];
  activityFeed?: AutopilotActivityEntry[];
}

export interface AutopilotPublicState {
  enabled: boolean;
  killSwitch: boolean;
  killSwitchAt?: string;
  pollIntervalSec: number;
  gmailQuery: string;
  webhookSecret: string;
  rules: AutopilotRules;
  lastRunAt?: string;
  lastError?: string;
  isTicking: boolean;
  logs: AutopilotRunLog[];
  activityFeed: AutopilotActivityEntry[];
  telegram: TelegramPublicState;
  bills: BillRecord[];
  followups: FollowupDraft[];
}
