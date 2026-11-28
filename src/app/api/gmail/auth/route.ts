import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { buildGmailAuthUrl, GoogleScopeMode } from "@/lib/gmail";

export async function GET(req: NextRequest) {
  const format = req.nextUrl.searchParams.get("format");
  const rawScope = req.nextUrl.searchParams.get("scope");
  const mode: GoogleScopeMode =
    rawScope === "gmail" || rawScope === "calendar" ? rawScope : "all";

  try {
    const state = crypto.randomBytes(16).toString("hex");
    const { url } = await buildGmailAuthUrl(state, req.nextUrl.origin, mode);

    const response =
      format === "json"
        ? NextResponse.json({ url })
        : NextResponse.redirect(url);

    response.cookies.set("synapse_gmail_state", state, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    });
    return response;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to initialize Google OAuth";
    if (format === "json") {
      return NextResponse.json({ error: message }, { status: 400 });
    }
    const redirectUrl = new URL("/workspace", req.nextUrl.origin);
    redirectUrl.searchParams.set("view", "connectors");
    redirectUrl.searchParams.set("gmail_error", message);
    return NextResponse.redirect(redirectUrl);
  }
}
