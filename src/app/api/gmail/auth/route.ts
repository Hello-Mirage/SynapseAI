import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { buildGmailAuthUrl } from "@/lib/gmail";

export async function GET(req: NextRequest) {
  try {
    const state = crypto.randomBytes(16).toString("hex");
    const { url } = await buildGmailAuthUrl(state, req.nextUrl.origin);

    const response = NextResponse.redirect(url);
    response.cookies.set("synapse_gmail_state", state, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    });
    return response;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to initialize Gmail OAuth";
    const redirectUrl = new URL("/", req.nextUrl.origin);
    redirectUrl.searchParams.set("view", "connectors");
    redirectUrl.searchParams.set("gmail_error", message);
    return NextResponse.redirect(redirectUrl);
  }
}
