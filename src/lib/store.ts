import { promises as fs } from "fs";
import crypto from "crypto";
import path from "path";
import {
  AgentThread,
  AutopilotDatabase,
  GmailTokens,
  InterDatabase,
  McpDatabase,
  McpPublicServer,
  McpServerConfig,
  MemRoomsDatabase,
  PublicSynapseConfig,
  SynapseConfig,
} from "@/types/synapse";

const DATA_DIR = path.join(process.cwd(), ".synapse-data");
const MEMROOMS_FILE = path.join(DATA_DIR, "memrooms.json");
const CONFIG_FILE = path.join(DATA_DIR, "config.json");
const GMAIL_TOKENS_FILE = path.join(DATA_DIR, "gmail-tokens.json");
const THREADS_FILE = path.join(DATA_DIR, "threads.json");
const INTER_FILE = path.join(DATA_DIR, "inter.json");
const MCP_FILE = path.join(DATA_DIR, "mcp.json");
const AUTOPILOT_FILE = path.join(DATA_DIR, "autopilot.json");

async function ensureDataDir(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

async function readJsonFile<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function writeJsonFile<T>(filePath: string, data: T): Promise<void> {
  await ensureDataDir();
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), "utf8");
}

function createInitialMemRooms(): MemRoomsDatabase {
  const now = new Date().toISOString();
  return {
    rooms: [
      {
        id: "finance",
        name: "Finance",
        description: "Invoices, budgets, renewals, and vendor payments",
        keywords: [
          "invoice",
          "stripe",
          "acme",
          "payment",
          "budget",
          "q4",
          "december",
          "4821",
        ],
        shardIds: ["shard-sample-1"],
        linkedRoomIds: ["people-sarah"],
        updatedAt: now,
      },
      {
        id: "people-sarah",
        name: "Sarah Chen",
        description: "Conversations and action items involving Sarah Chen",
        keywords: [
          "sarah",
          "chen",
          "finance",
          "invoice",
          "budget",
          "q4",
          "approval",
        ],
        shardIds: ["shard-sample-1"],
        linkedRoomIds: ["finance"],
        updatedAt: now,
      },
      {
        id: "travel",
        name: "Travel",
        description: "Flights, hotels, itineraries, and trip logistics",
        keywords: [
          "flight",
          "berlin",
          "lufthansa",
          "hotel",
          "december",
          "conference",
          "itinerary",
        ],
        shardIds: ["shard-sample-2"],
        linkedRoomIds: [],
        updatedAt: now,
      },
    ],
    shards: [
      {
        id: "shard-sample-1",
        roomIds: ["finance", "people-sarah"],
        subjects: ["Sarah Chen", "Acme Corp", "Stripe"],
        objects: ["Invoice #4821", "Q4 Cloud Budget"],
        nouns: ["invoice", "payment", "budget", "approval", "deadline"],
        timeAnchor: "2026-12-01",
        tie: "Sarah Chen approved Stripe Invoice #4821 for Q4 Cloud Budget due Dec 1",
        fact: "Sarah Chen confirmed Q4 Cloud Budget approval and flagged Stripe Invoice #4821 ($2,400) due by December 1, 2026.",
        source: {
          channel: "sample",
          from: "sarah.chen@acmecorp.example",
          subject: "Re: Q4 Cloud Budget & Invoice #4821",
          receivedAt: now,
        },
        createdAt: now,
      },
      {
        id: "shard-sample-2",
        roomIds: ["travel"],
        subjects: ["Lufthansa", "Berlin Tech Summit"],
        objects: ["Flight LH403", "Hotel Mitte"],
        nouns: ["flight", "hotel", "boarding", "berlin", "conference"],
        timeAnchor: "2026-12-10",
        tie: "Lufthansa Flight LH403 departs Dec 10 for Berlin Tech Summit with stay at Hotel Mitte",
        fact: "Outbound flight LH403 to Berlin departs December 10 at 08:40; 3-night reservation confirmed at Hotel Mitte.",
        source: {
          channel: "sample",
          from: "bookings@lufthansa.example",
          subject: "Booking Confirmation: Berlin Dec 10",
          receivedAt: now,
        },
        createdAt: now,
      },
    ],
    ingestedIds: [],
  };
}

export async function getMemRoomsDb(): Promise<MemRoomsDatabase> {
  const existing = await readJsonFile<MemRoomsDatabase>(MEMROOMS_FILE);
  if (existing && Array.isArray(existing.rooms) && Array.isArray(existing.shards)) {
    return existing;
  }
  const initial = createInitialMemRooms();
  await writeJsonFile(MEMROOMS_FILE, initial);
  return initial;
}

export async function saveMemRoomsDb(db: MemRoomsDatabase): Promise<void> {
  await writeJsonFile(MEMROOMS_FILE, db);
}

export async function resetMemRoomsDb(seedSamples: boolean): Promise<MemRoomsDatabase> {
  const next: MemRoomsDatabase = seedSamples
    ? createInitialMemRooms()
    : { rooms: [], shards: [], ingestedIds: [] };
  await saveMemRoomsDb(next);
  return next;
}

export async function getSynapseConfig(): Promise<SynapseConfig> {
  const saved = (await readJsonFile<Partial<SynapseConfig>>(CONFIG_FILE)) ?? {};
  return {
    provider: saved.provider ?? "auto",
    geminiApiKey: saved.geminiApiKey || process.env.GEMINI_API_KEY || "",
    geminiModel: saved.geminiModel || process.env.GEMINI_MODEL || "gemini-2.5-flash",
    openaiApiKey: saved.openaiApiKey || process.env.OPENAI_API_KEY || "",
    openaiModel: saved.openaiModel || process.env.OPENAI_MODEL || "gpt-4o-mini",
    ollamaBaseUrl:
      saved.ollamaBaseUrl || process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434",
    ollamaModel: saved.ollamaModel || process.env.OLLAMA_MODEL || "llama3.2",
    googleClientId: saved.googleClientId || process.env.GOOGLE_CLIENT_ID || "",
    googleClientSecret:
      saved.googleClientSecret || process.env.GOOGLE_CLIENT_SECRET || "",
    googleRedirectUri:
      saved.googleRedirectUri ||
      process.env.GOOGLE_REDIRECT_URI ||
      "http://localhost:3000/api/gmail/callback",
  };
}

export async function saveSynapseConfig(
  patch: Partial<SynapseConfig>
): Promise<SynapseConfig> {
  const current = (await readJsonFile<Partial<SynapseConfig>>(CONFIG_FILE)) ?? {};
  const merged: Partial<SynapseConfig> = {
    ...current,
    ...patch,
  };
  await writeJsonFile(CONFIG_FILE, merged);
  return getSynapseConfig();
}

export function toPublicConfig(config: SynapseConfig): PublicSynapseConfig {
  const cid = config.googleClientId ?? "";
  return {
    provider: config.provider,
    geminiConfigured: Boolean(config.geminiApiKey),
    geminiModel: config.geminiModel,
    openaiConfigured: Boolean(config.openaiApiKey),
    openaiModel: config.openaiModel,
    ollamaBaseUrl: config.ollamaBaseUrl,
    ollamaModel: config.ollamaModel,
    googleOauthConfigured: Boolean(
      config.googleClientId && config.googleClientSecret
    ),
    googleClientIdPreview:
      cid.length > 12 ? `${cid.slice(0, 8)}...${cid.slice(-6)}` : cid || undefined,
    googleRedirectUri: config.googleRedirectUri,
  };
}

export async function getGmailTokens(): Promise<GmailTokens | null> {
  return readJsonFile<GmailTokens>(GMAIL_TOKENS_FILE);
}

export async function saveGmailTokens(tokens: GmailTokens): Promise<void> {
  await writeJsonFile(GMAIL_TOKENS_FILE, tokens);
}

export async function clearGmailTokens(): Promise<void> {
  try {
    await fs.unlink(GMAIL_TOKENS_FILE);
  } catch {
    // Already removed
  }
}

export async function getAgentThreads(): Promise<AgentThread[]> {
  const threads = await readJsonFile<AgentThread[]>(THREADS_FILE);
  if (threads && Array.isArray(threads) && threads.length > 0) {
    return threads;
  }
  const initial: AgentThread[] = [
    {
      id: "thread-welcome",
      title: "Synapse Agent Workspace",
      updatedAt: new Date().toISOString(),
      messages: [],
    },
  ];
  await writeJsonFile(THREADS_FILE, initial);
  return initial;
}

export async function saveAgentThreads(threads: AgentThread[]): Promise<void> {
  await writeJsonFile(THREADS_FILE, threads);
}

export function generatePairingCode(): string {
  return `SYN-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}

export async function getInterDb(): Promise<InterDatabase> {
  const existing = await readJsonFile<InterDatabase>(INTER_FILE);
  if (existing && typeof existing.pairingCode === "string") {
    return {
      pairingCode: existing.pairingCode,
      device: existing.device ?? null,
      commands: Array.isArray(existing.commands) ? existing.commands : [],
      voiceSessions: Array.isArray(existing.voiceSessions)
        ? existing.voiceSessions
        : [],
    };
  }
  const initial: InterDatabase = {
    pairingCode: generatePairingCode(),
    device: null,
    commands: [],
    voiceSessions: [],
  };
  await writeJsonFile(INTER_FILE, initial);
  return initial;
}

export async function saveInterDb(db: InterDatabase): Promise<void> {
  await writeJsonFile(INTER_FILE, db);
}

export async function getMcpDb(): Promise<McpDatabase> {
  const existing = await readJsonFile<McpDatabase>(MCP_FILE);
  if (existing && Array.isArray(existing.servers)) {
    return existing;
  }
  const initial: McpDatabase = { servers: [] };
  await writeJsonFile(MCP_FILE, initial);
  return initial;
}

export async function saveMcpDb(db: McpDatabase): Promise<void> {
  await writeJsonFile(MCP_FILE, db);
}

export function toPublicMcpServer(server: McpServerConfig): McpPublicServer {
  return {
    id: server.id,
    name: server.name,
    category: server.category,
    description: server.description,
    transport: server.transport,
    enabled: server.enabled,
    command: server.command,
    args: server.args,
    envKeys: Object.keys(server.env ?? {}),
    url: server.url,
    headerKeys: Object.keys(server.headers ?? {}),
    oauthConnected: Boolean(server.oauth?.tokens),
    pendingAuthUrl: server.oauth?.pendingAuthUrl,
    tools: server.tools,
    lastConnectedAt: server.lastConnectedAt,
    lastError: server.lastError,
    createdAt: server.createdAt,
  };
}

export function generateWebhookSecret(): string {
  return `syn_wh_${crypto.randomBytes(12).toString("hex")}`;
}

export async function getAutopilotDb(): Promise<AutopilotDatabase> {
  const existing = await readJsonFile<AutopilotDatabase>(AUTOPILOT_FILE);
  if (existing && typeof existing.enabled === "boolean") {
    return {
      enabled: existing.enabled,
      pollIntervalSec: existing.pollIntervalSec || 60,
      gmailQuery: existing.gmailQuery || "newer_than:3d",
      webhookSecret: existing.webhookSecret || generateWebhookSecret(),
      rules: {
        autoDistillToMemRooms: existing.rules?.autoDistillToMemRooms ?? true,
        autoScheduleCalendar: existing.rules?.autoScheduleCalendar ?? true,
        autoRunMcpTasks: existing.rules?.autoRunMcpTasks ?? false,
        autoNotifyInterPc: existing.rules?.autoNotifyInterPc ?? false,
      },
      lastRunAt: existing.lastRunAt,
      lastError: existing.lastError,
      logs: Array.isArray(existing.logs) ? existing.logs : [],
    };
  }
  const initial: AutopilotDatabase = {
    enabled: false,
    pollIntervalSec: 60,
    gmailQuery: "newer_than:3d",
    webhookSecret: generateWebhookSecret(),
    rules: {
      autoDistillToMemRooms: true,
      autoScheduleCalendar: true,
      autoRunMcpTasks: false,
      autoNotifyInterPc: false,
    },
    logs: [],
  };
  await writeJsonFile(AUTOPILOT_FILE, initial);
  return initial;
}

export async function saveAutopilotDb(db: AutopilotDatabase): Promise<void> {
  await writeJsonFile(AUTOPILOT_FILE, db);
}
