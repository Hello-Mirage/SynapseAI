import { NextRequest, NextResponse } from "next/server";
import {
  discoverMcpTools,
  executeMcpTool,
  MCP_PRESETS,
} from "@/lib/mcp";
import { getMcpDb, saveMcpDb, toPublicMcpServer } from "@/lib/store";
import { McpServerConfig, McpTransportType } from "@/types/synapse";

export async function GET() {
  const db = await getMcpDb();
  return NextResponse.json({
    servers: db.servers.map(toPublicMcpServer),
    presets: MCP_PRESETS,
  });
}

export async function POST(req: NextRequest) {
  try {
    const origin = req.nextUrl.origin;
    const body = (await req.json()) as {
      action?: "add" | "toggle" | "discover" | "call" | "delete";
      serverId?: string;
      name?: string;
      category?: string;
      description?: string;
      transport?: McpTransportType;
      command?: string;
      args?: string[];
      env?: Record<string, string>;
      url?: string;
      headers?: Record<string, string>;
      toolName?: string;
      toolArgs?: Record<string, unknown>;
      ingestToMemRooms?: boolean;
      autoDiscover?: boolean;
    };

    const db = await getMcpDb();

    if (body.action === "add") {
      if (!body.name?.trim()) {
        return NextResponse.json(
          { error: "Server name is required." },
          { status: 400 }
        );
      }

      const transport: McpTransportType = body.transport ?? "stdio";
      const server: McpServerConfig = {
        id: `mcp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: body.name.trim(),
        category: body.category?.trim() || "Custom MCP",
        description: body.description?.trim(),
        transport,
        enabled: true,
        command: transport === "stdio" ? body.command?.trim() : undefined,
        args: transport === "stdio" ? body.args ?? [] : undefined,
        env: transport === "stdio" ? body.env ?? {} : undefined,
        url: transport !== "stdio" ? body.url?.trim() : undefined,
        headers: transport !== "stdio" ? body.headers ?? {} : undefined,
        tools: [],
        createdAt: new Date().toISOString(),
      };

      db.servers.unshift(server);
      await saveMcpDb(db);

      let discoverError: string | undefined;
      let requiresAuth = false;
      let authUrl: string | undefined;

      if (body.autoDiscover !== false) {
        try {
          const res = await discoverMcpTools(server.id, origin);
          requiresAuth = Boolean(res.requiresAuth);
          authUrl = res.authUrl;
        } catch (err) {
          discoverError =
            err instanceof Error
              ? err.message
              : "Could not connect to MCP server yet.";
        }
      }

      const freshDb = await getMcpDb();
      return NextResponse.json({
        servers: freshDb.servers.map(toPublicMcpServer),
        discoverError,
        requiresAuth,
        authUrl,
      });
    }

    if (body.action === "toggle" && body.serverId) {
      db.servers = db.servers.map((s) =>
        s.id === body.serverId ? { ...s, enabled: !s.enabled } : s
      );
      await saveMcpDb(db);
      return NextResponse.json({
        servers: db.servers.map(toPublicMcpServer),
      });
    }

    if (body.action === "delete" && body.serverId) {
      db.servers = db.servers.filter((s) => s.id !== body.serverId);
      await saveMcpDb(db);
      return NextResponse.json({
        servers: db.servers.map(toPublicMcpServer),
      });
    }

    if (body.action === "discover" && body.serverId) {
      const res = await discoverMcpTools(body.serverId, origin);
      const freshDb = await getMcpDb();
      return NextResponse.json({
        servers: freshDb.servers.map(toPublicMcpServer),
        requiresAuth: Boolean(res.requiresAuth),
        authUrl: res.authUrl,
      });
    }

    if (body.action === "call" && body.serverId && body.toolName) {
      const result = await executeMcpTool({
        serverId: body.serverId,
        toolName: body.toolName,
        args: body.toolArgs ?? {},
        ingestToMemRooms: Boolean(body.ingestToMemRooms),
        origin,
      });
      const freshDb = await getMcpDb();
      return NextResponse.json({
        result,
        servers: freshDb.servers.map(toPublicMcpServer),
      });
    }

    return NextResponse.json({ error: "Invalid MCP action." }, { status: 400 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "MCP operation failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
