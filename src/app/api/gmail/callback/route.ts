import { NextRequest, NextResponse } from "next/server";
import { exchangeGmailCode } from "@/lib/gmail";

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const error = req.nextUrl.searchParams.get("error");
  const savedState = req.cookies.get("synapse_gmail_state")?.value;

  const redirectBase = new URL("/workspace", req.nextUrl.origin);
  redirectBase.searchParams.set("view", "connectors");

  if (error) {
    redirectBase.searchParams.set("gmail_error", error);
    return NextResponse.redirect(redirectBase);
  }

  if (!code || !state || !savedState || state !== savedState) {
    redirectBase.searchParams.set(
      "gmail_error",
      "Invalid OAuth state or missing authorization code."
    );
    return NextResponse.redirect(redirectBase);
  }

  try {
    await exchangeGmailCode(code, req.nextUrl.origin);
    redirectBase.searchParams.set("gmail", "connected");
    const response = NextResponse.redirect(redirectBase);
    response.cookies.delete("synapse_gmail_state");
    return response;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "OAuth callback exchange failed";
    redirectBase.searchParams.set("gmail_error", message);
    return NextResponse.redirect(redirectBase);
  }
}
