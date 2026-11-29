import crypto from "crypto";
import {
  OAuthClientProvider,
  OAuthDiscoveryState,
  UnauthorizedError,
} from "@modelcontextprotocol/sdk/client/auth.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import {
  getDefaultEnvironment,
  StdioClientTransport,
} from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type {
  OAuthClientInformationMixed,
  OAuthClientMetadata,
  OAuthTokens,
} from "@modelcontextprotocol/sdk/shared/auth.js";
import { distillEmailToMemRooms } from "@/lib/memrooms";
import { getMcpDb, saveMcpDb } from "@/lib/store";
import { McpServerConfig, McpToolInfo, McpTransportType } from "@/types/synapse";

export interface McpPreset {
  id: string;
  name: string;
  category:
    | "Notes & Docs"
    | "Tasks & Projects"
    | "Messaging"
    | "Data & Files"
    | "Dev & Browser"
    | "Design & Billing";
  description: string;
  transport: McpTransportType;
  supportsOAuth?: boolean;
  command?: string;
  args?: string[];
  envTemplate?: Record<string, string>;
  url?: string;
  headersTemplate?: Record<string, string>;
  hint: string;
}

export const MCP_PRESETS: McpPreset[] = [
  // Notes & Docs
  {
    id: "notion-remote",
    name: "Notion (OAuth Remote)",
    category: "Notes & Docs",
    description: "Read pages, search workspaces, query Notion databases, and draft specs.",
    transport: "http",
    supportsOAuth: true,
    url: "https://mcp.notion.com/mcp",
    hint: "Uses Notion's official OAuth 2.1 MCP server — click Connect & Sign In.",
  },
  {
    id: "notion-token",
    name: "Notion (API Token)",
    category: "Notes & Docs",
    description: "Connect Notion locally using an Internal Integration Token.",
    transport: "stdio",
    command: "npx",
    args: ["-y", "@notionhq/notion-mcp-server"],
    envTemplate: {
      OPENAPI_MCP_HEADERS:
        '{"Authorization":"Bearer ntn_YOUR_TOKEN","Notion-Version":"2022-06-28"}',
    },
    hint: "Paste your Notion Internal Integration token inside OPENAPI_MCP_HEADERS.",
  },
  {
    id: "obsidian",
    name: "Obsidian Vault",
    category: "Notes & Docs",
    description: "Search Markdown vaults, read daily notes, and update Obsidian pages.",
    transport: "stdio",
    command: "uvx",
    args: ["mcp-obsidian"],
    envTemplate: {
      OBSIDIAN_API_KEY: "",
      OBSIDIAN_HOST: "127.0.0.1",
      OBSIDIAN_PORT: "27124",
    },
    hint: "Requires Obsidian Local REST API plugin + uvx installed.",
  },
  {
    id: "atlassian",
    name: "Jira & Confluence (Atlassian)",
    category: "Notes & Docs",
    description: "Search Confluence pages, manage Jira issues, and inspect PRs.",
    transport: "http",
    supportsOAuth: true,
    url: "https://mcp.atlassian.com/v2/mcp",
    hint: "Uses Atlassian Rovo official OAuth 2.1 MCP server.",
  },
  {
    id: "gdrive",
    name: "Google Drive",
    category: "Notes & Docs",
    description: "Search, list, and read documents from Google Drive.",
    transport: "http",
    supportsOAuth: true,
    url: "https://drivemcp.googleapis.com/mcp/v1",
    headersTemplate: { Authorization: "Bearer " },
    hint: "Connect via Google Drive MCP endpoint.",
  },
  {
    id: "notebooklm-mcp",
    name: "Google NotebookLM (MCP)",
    category: "Notes & Docs",
    description: "Send distilled notes, study guides, and PDFs into NotebookLM notebooks.",
    transport: "stdio",
    command: "uvx",
    args: ["notebooklm-mcp"],
    hint: "Requires uvx + notebooklm-mcp installed; Studio also exports NotebookLM source packs automatically.",
  },

  // Tasks & Projects
  {
    id: "todoist-remote",
    name: "Todoist (OAuth Remote)",
    category: "Tasks & Projects",
    description: "Read, create, complete, and reschedule Todoist tasks.",
    transport: "http",
    supportsOAuth: true,
    url: "https://ai.todoist.net/mcp",
    hint: "Uses Todoist's official hosted MCP server.",
  },
  {
    id: "todoist-stdio",
    name: "Todoist (API Token)",
    category: "Tasks & Projects",
    description: "Run Todoist MCP locally with your Todoist API token.",
    transport: "stdio",
    command: "npx",
    args: ["-y", "@doist/todoist-mcp"],
    envTemplate: { TODOIST_API_KEY: "" },
    hint: "Paste your Todoist API token from Settings → Integrations.",
  },
  {
    id: "asana",
    name: "Asana",
    category: "Tasks & Projects",
    description: "Manage Asana tasks, projects, portfolios, and status updates.",
    transport: "http",
    supportsOAuth: true,
    url: "https://mcp.asana.com/v2/mcp",
    hint: "Uses Asana's official OAuth 2.1 MCP endpoint.",
  },
  {
    id: "linear",
    name: "Linear",
    category: "Tasks & Projects",
    description: "Create issues, query roadmaps, and track team cycles in Linear.",
    transport: "http",
    supportsOAuth: true,
    url: "https://mcp.linear.app/mcp",
    headersTemplate: { Authorization: "Bearer " },
    hint: "Leave Authorization empty for OAuth, or paste a Linear API token.",
  },

  // Messaging
  {
    id: "gmail-mcp",
    name: "Gmail (MCP)",
    category: "Messaging",
    description: "Search, read, draft, and manage Gmail threads directly as MCP tools.",
    transport: "stdio",
    command: "npx",
    args: ["-y", "@gongrzhe/server-gmail-autoauth-mcp"],
    hint: "Runs local Gmail MCP; or use the built-in Sign in with Google button at the top of Connectors.",
  },
  {
    id: "discord",
    name: "Discord",
    category: "Messaging",
    description: "Read/send Discord messages, threads, and forum channels.",
    transport: "stdio",
    command: "npx",
    args: ["-y", "@iqai/mcp-discord"],
    envTemplate: { DISCORD_TOKEN: "" },
    hint: "Requires a Discord Bot Token from Discord Developer Portal.",
  },
  {
    id: "slack",
    name: "Slack (Official Remote)",
    category: "Messaging",
    description: "Search Slack channels, read threads, post replies, and read canvases.",
    transport: "http",
    supportsOAuth: true,
    url: "https://mcp.slack.com/mcp",
    headersTemplate: { Authorization: "Bearer " },
    hint: "Uses Slack's official remote MCP endpoint.",
  },

  // Data & Files
  {
    id: "airtable",
    name: "Airtable",
    category: "Data & Files",
    description: "Query Airtable bases, filter records, and inspect table schemas.",
    transport: "http",
    supportsOAuth: true,
    url: "https://mcp.airtable.com/mcp",
    hint: "Uses Airtable's official OAuth 2.1 MCP server.",
  },
  {
    id: "supabase",
    name: "Supabase",
    category: "Data & Files",
    description: "Inspect Postgres tables, run queries, and manage Supabase projects.",
    transport: "http",
    supportsOAuth: true,
    url: "https://mcp.supabase.com/mcp",
    hint: "Uses Supabase's official hosted MCP server.",
  },
  {
    id: "postgres",
    name: "PostgreSQL / SQL (DBHub)",
    category: "Data & Files",
    description: "Query PostgreSQL, MySQL, or SQLite databases safely via DBHub.",
    transport: "stdio",
    command: "npx",
    args: ["-y", "@bytebase/dbhub"],
    envTemplate: { DSN: "postgres://user:pass@localhost:5432/mydb" },
    hint: "Set DSN to your database connection string.",
  },
  {
    id: "filesystem",
    name: "Local Filesystem",
    category: "Data & Files",
    description: "Read, search, and list files inside allowed local directories.",
    transport: "stdio",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-filesystem", "D:\\SynapseAI"],
    hint: "Works out of the box with no API keys required.",
  },

  // Dev & Browser
  {
    id: "github-stdio",
    name: "GitHub (PAT)",
    category: "Dev & Browser",
    description: "Search repos, issues, pull requests, and commit history.",
    transport: "stdio",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-github"],
    envTemplate: { GITHUB_PERSONAL_ACCESS_TOKEN: "" },
    hint: "Provide a GitHub Personal Access Token.",
  },
  {
    id: "github-remote",
    name: "GitHub (Remote MCP)",
    category: "Dev & Browser",
    description: "Connect to GitHub's official hosted remote MCP endpoint.",
    transport: "http",
    url: "https://api.githubcopilot.com/mcp/",
    headersTemplate: { Authorization: "Bearer " },
    hint: "Paste your GitHub PAT after Bearer.",
  },
  {
    id: "playwright",
    name: "Playwright Browser",
    category: "Dev & Browser",
    description: "Navigate web pages, fill forms, and inspect live DOM snapshots.",
    transport: "stdio",
    command: "npx",
    args: ["-y", "@playwright/mcp@latest"],
    hint: "Works locally with no API keys required.",
  },
  {
    id: "brave-search",
    name: "Brave Web Search",
    category: "Dev & Browser",
    description: "Run live web and local news searches via Brave Search API.",
    transport: "stdio",
    command: "npx",
    args: ["-y", "@brave/brave-search-mcp-server"],
    envTemplate: { BRAVE_API_KEY: "" },
    hint: "Requires a Brave Search API key.",
  },
  {
    id: "sentry",
    name: "Sentry Error Tracking",
    category: "Dev & Browser",
    description: "Query Sentry issues, stack traces, and release regressions.",
    transport: "stdio",
    command: "npx",
    args: ["-y", "@sentry/mcp-server@latest"],
    envTemplate: { SENTRY_AUTH_TOKEN: "" },
    hint: "Provide a Sentry Auth Token.",
  },

  // Design & Billing
  {
    id: "figma",
    name: "Figma",
    category: "Design & Billing",
    description: "Inspect Figma frames, variables, and design system tokens.",
    transport: "http",
    supportsOAuth: true,
    url: "https://mcp.figma.com/mcp",
    hint: "Uses Figma's official OAuth 2.1 MCP server.",
  },
  {
    id: "stripe",
    name: "Stripe",
    category: "Design & Billing",
    description: "Look up Stripe customers, invoices, and subscription status.",
    transport: "http",
    supportsOAuth: true,
    url: "https://mcp.stripe.com",
    headersTemplate: { Authorization: "Bearer " },
    hint: "Use OAuth 2.1 sign-in or paste a Stripe restricted key after Bearer.",
  },
];

function createMcpAuthProvider(
  serverId: string,
  origin: string
): OAuthClientProvider {
  const redirectUri = `${origin.replace(
    /\/+$/,
    ""
  )}/api/mcp/callback?serverId=${encodeURIComponent(serverId)}`;

  const updateOAuth = async (
    updater: (current: NonNullable<McpServerConfig["oauth"]>) => NonNullable<McpServerConfig["oauth"]>
  ) => {
    const db = await getMcpDb();
    const target = db.servers.find((s) => s.id === serverId);
    if (!target) return;
    target.oauth = updater(target.oauth ?? {});
    await saveMcpDb(db);
  };

  const readOAuth = async () => {
    const db = await getMcpDb();
    return db.servers.find((s) => s.id === serverId)?.oauth ?? {};
  };

  return {
    get redirectUrl() {
      return redirectUri;
    },
    get clientMetadata(): OAuthClientMetadata {
      return {
        redirect_uris: [redirectUri],
        client_name: "Synapse MCP Host",
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      };
    },
    async state() {
      const existing = await readOAuth();
      if (existing.state) return existing.state;
      const generated = crypto.randomBytes(16).toString("hex");
      await updateOAuth((cur) => ({ ...cur, state: generated }));
      return generated;
    },
    async clientInformation() {
      const oauth = await readOAuth();
      return oauth.clientInformation as OAuthClientInformationMixed | undefined;
    },
    async saveClientInformation(info) {
      await updateOAuth((cur) => ({
        ...cur,
        clientInformation: info as unknown as Record<string, unknown>,
      }));
    },
    async tokens() {
      const oauth = await readOAuth();
      return oauth.tokens as OAuthTokens | undefined;
    },
    async saveTokens(tokens) {
      await updateOAuth((cur) => ({
        ...cur,
        tokens: tokens as unknown as Record<string, unknown>,
        pendingAuthUrl: undefined,
      }));
    },
    async redirectToAuthorization(authorizationUrl) {
      await updateOAuth((cur) => ({
        ...cur,
        pendingAuthUrl: authorizationUrl.toString(),
      }));
    },
    async saveCodeVerifier(codeVerifier) {
      await updateOAuth((cur) => ({ ...cur, codeVerifier }));
    },
    async codeVerifier() {
      const oauth = await readOAuth();
      if (!oauth.codeVerifier) {
        throw new Error("Missing PKCE code verifier for MCP OAuth session.");
      }
      return oauth.codeVerifier;
    },
    async discoveryState() {
      const oauth = await readOAuth();
      return oauth.discoveryState as OAuthDiscoveryState | undefined;
    },
    async saveDiscoveryState(state) {
      await updateOAuth((cur) => ({
        ...cur,
        discoveryState: state as unknown as Record<string, unknown>,
      }));
    },
    async invalidateCredentials(scope) {
      await updateOAuth((cur) => {
        if (scope === "all") return {};
        const next = { ...cur };
        if (scope === "client") delete next.clientInformation;
        if (scope === "tokens") delete next.tokens;
        if (scope === "verifier") delete next.codeVerifier;
        if (scope === "discovery") delete next.discoveryState;
        return next;
      });
    },
  };
}

function buildRemoteTransport(server: McpServerConfig, origin: string) {
  if (!server.url?.trim()) {
    throw new Error("Remote MCP server requires a URL.");
  }

  const cleanedHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(server.headers ?? {})) {
    const val = v.trim();
    if (!val || /^Bearer$/i.test(val)) continue;
    cleanedHeaders[k] = val;
  }

  const hasExplicitAuth = Object.keys(cleanedHeaders).some(
    (k) => k.toLowerCase() === "authorization"
  );
  const authProvider = hasExplicitAuth
    ? undefined
    : createMcpAuthProvider(server.id, origin);

  const opts = {
    authProvider,
    requestInit:
      Object.keys(cleanedHeaders).length > 0
        ? { headers: cleanedHeaders }
        : undefined,
  };

  if (server.transport === "sse") {
    return new SSEClientTransport(new URL(server.url.trim()), opts);
  }
  return new StreamableHTTPClientTransport(new URL(server.url.trim()), opts);
}

async function withMcpClient<T>(
  server: McpServerConfig,
  origin: string,
  run: (client: Client) => Promise<T>
): Promise<T> {
  const client = new Client(
    { name: "synapse-mcp-host", version: "1.0.0" },
    { capabilities: {} }
  );

  let stderrLog = "";
  let transport:
    | StdioClientTransport
    | StreamableHTTPClientTransport
    | SSEClientTransport;

  if (server.transport === "stdio") {
    if (!server.command?.trim()) {
      throw new Error("stdio MCP server requires a command.");
    }
    const rawCmd = server.command.trim();
    const rawArgs = server.args ?? [];
    const needsCmdShim =
      process.platform === "win32" &&
      (/^(npx|npm|pnpm|yarn|uvx)(\.cmd)?$/i.test(rawCmd) ||
        /\.(cmd|bat)$/i.test(rawCmd));

    const stdioTransport = new StdioClientTransport({
      command: needsCmdShim ? "cmd.exe" : rawCmd,
      args: needsCmdShim ? ["/c", rawCmd, ...rawArgs] : rawArgs,
      env: {
        ...getDefaultEnvironment(),
        ...(server.env ?? {}),
      },
      stderr: "pipe",
    });

    stdioTransport.stderr?.on("data", (chunk: Buffer) => {
      if (stderrLog.length < 1500) {
        stderrLog += chunk.toString("utf8");
      }
    });

    transport = stdioTransport;
  } else {
    transport = buildRemoteTransport(server, origin);
  }

  try {
    await Promise.race([
      client.connect(transport),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("MCP connection timed out (15s)")), 15000)
      ),
    ]);
    return await run(client);
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      throw err;
    }
    const baseMsg = err instanceof Error ? err.message : String(err);
    const trimmedErr = stderrLog.trim();
    throw new Error(trimmedErr ? `${baseMsg} (${trimmedErr})` : baseMsg);
  } finally {
    await client.close().catch(() => {});
  }
}

export async function discoverMcpTools(
  serverId: string,
  origin = "http://localhost:3000"
): Promise<{
  server: McpServerConfig;
  requiresAuth?: boolean;
  authUrl?: string;
}> {
  const db = await getMcpDb();
  const server = db.servers.find((s) => s.id === serverId);
  if (!server) {
    throw new Error("MCP server not found.");
  }

  try {
    const tools = await withMcpClient(server, origin, async (client) => {
      const res = await client.listTools();
      return (res.tools ?? []).map(
        (t): McpToolInfo => ({
          name: t.name,
          description: t.description,
          inputSchema: t.inputSchema as Record<string, unknown> | undefined,
        })
      );
    });

    const freshDb = await getMcpDb();
    const target = freshDb.servers.find((s) => s.id === serverId)!;
    target.tools = tools;
    target.lastConnectedAt = new Date().toISOString();
    target.lastError = undefined;
    await saveMcpDb(freshDb);
    return { server: target };
  } catch (err) {
    const freshDb = await getMcpDb();
    const target = freshDb.servers.find((s) => s.id === serverId)!;
    if (err instanceof UnauthorizedError && target.oauth?.pendingAuthUrl) {
      target.lastError = "Authorization required — complete OAuth sign-in.";
      await saveMcpDb(freshDb);
      return {
        server: target,
        requiresAuth: true,
        authUrl: target.oauth.pendingAuthUrl,
      };
    }

    target.lastError =
      err instanceof Error ? err.message : "Failed to connect to MCP server.";
    await saveMcpDb(freshDb);
    throw err;
  }
}

export async function completeMcpOAuth(
  serverId: string,
  code: string,
  stateParam: string | null,
  origin: string
): Promise<McpServerConfig> {
  const db = await getMcpDb();
  const server = db.servers.find((s) => s.id === serverId);
  if (!server) {
    throw new Error("MCP server not found.");
  }

  if (server.oauth?.state && stateParam && server.oauth.state !== stateParam) {
    throw new Error("Invalid OAuth state parameter.");
  }

  const transport = buildRemoteTransport(server, origin);
  await transport.finishAuth(code);
  await transport.close().catch(() => {});

  const postDb = await getMcpDb();
  const updatedServer = postDb.servers.find((s) => s.id === serverId);
  if (updatedServer?.oauth) {
    delete updatedServer.oauth.pendingAuthUrl;
    delete updatedServer.oauth.state;
    await saveMcpDb(postDb);
  }

  const discovered = await discoverMcpTools(serverId, origin);
  return discovered.server;
}

export async function executeMcpTool(params: {
  serverId: string;
  toolName: string;
  args: Record<string, unknown>;
  ingestToMemRooms?: boolean;
  origin?: string;
}): Promise<{
  serverName: string;
  toolName: string;
  output: string;
  ok: boolean;
}> {
  const db = await getMcpDb();
  const server = db.servers.find((s) => s.id === params.serverId);
  if (!server) {
    throw new Error("MCP server not found.");
  }
  if (!server.enabled) {
    throw new Error(`MCP server "${server.name}" is disabled.`);
  }

  const rawResult = await withMcpClient(
    server,
    params.origin ?? "http://localhost:3000",
    async (client) => {
      return client.callTool({
        name: params.toolName,
        arguments: params.args,
      });
    }
  );

  const contentBlocks = Array.isArray(rawResult.content)
    ? (rawResult.content as { type?: string; text?: string }[])
    : [];

  const textOutput = contentBlocks
    .map((block) =>
      block.type === "text" && typeof block.text === "string"
        ? block.text
        : JSON.stringify(block)
    )
    .join("\n")
    .trim();

  const output = textOutput || JSON.stringify(rawResult, null, 2);
  const ok = !rawResult.isError;

  const freshDb = await getMcpDb();
  const target = freshDb.servers.find((s) => s.id === params.serverId);
  if (target) {
    target.lastConnectedAt = new Date().toISOString();
    target.lastError = ok ? undefined : output;
    await saveMcpDb(freshDb);
  }

  if (ok && params.ingestToMemRooms && output) {
    await distillEmailToMemRooms({
      channel: "mcp",
      from: `${server.name} (${params.toolName})`,
      subject: `MCP ${server.name}: ${params.toolName}`,
      body: output,
      receivedAt: new Date().toISOString(),
    });
  }

  return {
    serverName: server.name,
    toolName: params.toolName,
    output,
    ok,
  };
}
