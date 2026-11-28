import { NextRequest, NextResponse } from "next/server";
import { completeMcpOAuth } from "@/lib/mcp";

export async function GET(req: NextRequest) {
  const serverId = req.nextUrl.searchParams.get("serverId");
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const error = req.nextUrl.searchParams.get("error");

  const redirectBase = new URL("/workspace", req.nextUrl.origin);
  redirectBase.searchParams.set("view", "connectors");

  if (error) {
    redirectBase.searchParams.set("mcp_error", error);
    return NextResponse.redirect(redirectBase);
  }

  if (!serverId || !code) {
    redirectBase.searchParams.set(
      "mcp_error",
      "Missing serverId or authorization code from MCP OAuth callback."
    );
    return NextResponse.redirect(redirectBase);
  }

  try {
    const server = await completeMcpOAuth(
      serverId,
      code,
      state,
      req.nextUrl.origin
    );
    redirectBase.searchParams.set("mcp", "connected");
    redirectBase.searchParams.set("mcp_name", server.name);
    return NextResponse.redirect(redirectBase);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "MCP OAuth completion failed.";
    redirectBase.searchParams.set("mcp_error", message);
    return NextResponse.redirect(redirectBase);
  }
}
