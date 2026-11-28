import { NextResponse } from "next/server";
import { getGmailTokens, saveGmailTokens } from "@/lib/store";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      accessToken?: string;
      expiresIn?: number;
      scopes?: string[];
    };

    const accessToken = body.accessToken?.trim();
    if (!accessToken) {
      return NextResponse.json(
        { error: "Access token is required." },
        { status: 400 }
      );
    }

    const userinfoRes = await fetch(
      "https://www.googleapis.com/oauth2/v2/userinfo",
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (!userinfoRes.ok) {
      return NextResponse.json(
        { error: "Google token verification failed." },
        { status: 401 }
      );
    }

    const profile = (await userinfoRes.json()) as { email?: string };
    const existing = await getGmailTokens();

    let scopes = Array.isArray(body.scopes)
      ? body.scopes
      : existing?.scopes ?? [];

    try {
      const infoRes = await fetch(
        `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(
          accessToken
        )}`
      );
      if (infoRes.ok) {
        const info = (await infoRes.json()) as { scope?: string };
        if (info.scope) {
          scopes = info.scope.split(/\s+/).filter(Boolean);
        }
      }
    } catch {
      // Non-fatal fallback to provided scopes
    }

    await saveGmailTokens({
      accessToken,
      refreshToken: existing?.refreshToken,
      expiresAt: Date.now() + (body.expiresIn ?? 3500) * 1000,
      email: profile.email ?? existing?.email,
      scopes,
      lastSyncAt: existing?.lastSyncAt,
      calendarLastSyncAt: existing?.calendarLastSyncAt,
      calendarEvents: existing?.calendarEvents,
    });

    return NextResponse.json({ ok: true, email: profile.email, scopes });
  } catch {
    return NextResponse.json(
      { error: "Failed to store Google Sign-In session." },
      { status: 500 }
    );
  }
}
