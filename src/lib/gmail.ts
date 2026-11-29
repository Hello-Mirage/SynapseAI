import {
  getGmailTokens,
  getSynapseConfig,
  saveGmailTokens,
} from "@/lib/store";
import { sanitizeUntrustedContent } from "@/lib/security";
import { GmailTokens } from "@/types/synapse";

export interface FetchedEmail {
  id: string;
  from: string;
  replyTo?: string;
  subject: string;
  receivedAt: string;
  body: string;
}

interface GmailPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailPart[];
}

interface GmailMessagePayload {
  id: string;
  internalDate?: string;
  snippet?: string;
  payload?: GmailPart & {
    headers?: { name?: string; value?: string }[];
  };
}

function decodeGmailBase64Url(data: string): string {
  const normalized = data.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf8");
}

function extractBodyFromPart(part?: GmailPart): { plain: string; html: string } {
  if (!part) return { plain: "", html: "" };
  let plain = "";
  let html = "";
  if (part.mimeType === "text/plain" && part.body?.data) {
    plain += decodeGmailBase64Url(part.body.data) + "\n";
  } else if (part.mimeType === "text/html" && part.body?.data) {
    html += decodeGmailBase64Url(part.body.data) + "\n";
  }
  if (Array.isArray(part.parts)) {
    for (const child of part.parts) {
      const res = extractBodyFromPart(child);
      if (res.plain) plain += res.plain;
      if (res.html) html += res.html;
    }
  }
  return { plain, html };
}

export type GoogleScopeMode = "gmail" | "calendar" | "all";

export const GOOGLE_CALENDAR_SCOPES = [
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/calendar.events",
];

export const GOOGLE_GMAIL_SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.send",
];

export async function buildGmailAuthUrl(
  state: string,
  origin?: string,
  mode: GoogleScopeMode = "all"
): Promise<{ url: string; redirectUri: string }> {
  const config = await getSynapseConfig();
  if (!config.googleClientId || !config.googleClientSecret) {
    throw new Error(
      "Google OAuth Client ID and Client Secret are not configured."
    );
  }

  const redirectUri =
    config.googleRedirectUri ||
    (origin ? `${origin}/api/gmail/callback` : "http://localhost:3000/api/gmail/callback");

  const scopes = [
    "https://www.googleapis.com/auth/userinfo.email",
    ...(mode === "gmail" || mode === "all" ? GOOGLE_GMAIL_SCOPES : []),
    ...(mode === "calendar" || mode === "all" ? GOOGLE_CALENDAR_SCOPES : []),
  ];

  const params = new URLSearchParams({
    client_id: config.googleClientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: scopes.join(" "),
    include_granted_scopes: "true",
    access_type: "offline",
    prompt: "consent",
    state,
  });

  return {
    url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    redirectUri,
  };
}

export async function exchangeGmailCode(
  code: string,
  origin?: string
): Promise<GmailTokens> {
  const config = await getSynapseConfig();
  if (!config.googleClientId || !config.googleClientSecret) {
    throw new Error("Missing Google OAuth client credentials.");
  }

  const redirectUri =
    config.googleRedirectUri ||
    (origin ? `${origin}/api/gmail/callback` : "http://localhost:3000/api/gmail/callback");

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: config.googleClientId,
      client_secret: config.googleClientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    throw new Error(`Google token exchange failed: ${errText}`);
  }

  const tokenData = (await tokenRes.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };

  let email: string | undefined;
  try {
    const profileRes = await fetch(
      "https://www.googleapis.com/oauth2/v2/userinfo",
      {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      }
    );
    if (profileRes.ok) {
      const profile = (await profileRes.json()) as { email?: string };
      email = profile.email;
    }
  } catch {
    // Non-fatal if userinfo fails
  }

  const existing = await getGmailTokens();
  const parsedScopes = tokenData.scope
    ? tokenData.scope.split(/\s+/).filter(Boolean)
    : existing?.scopes ?? [...GOOGLE_GMAIL_SCOPES, ...GOOGLE_CALENDAR_SCOPES];

  const tokens: GmailTokens = {
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token ?? existing?.refreshToken,
    expiresAt: Date.now() + (tokenData.expires_in ?? 3600) * 1000,
    email: email ?? existing?.email,
    scopes: parsedScopes,
    lastSyncAt: existing?.lastSyncAt,
    calendarLastSyncAt: existing?.calendarLastSyncAt,
    calendarEvents: existing?.calendarEvents,
  };

  await saveGmailTokens(tokens);
  return tokens;
}

export async function getValidGoogleAccessToken(): Promise<GmailTokens> {
  const tokens = await getGmailTokens();
  if (!tokens) {
    throw new Error("Google account is not connected. Sign in with Google first.");
  }

  if (Date.now() < tokens.expiresAt - 60_000) {
    return tokens;
  }

  if (!tokens.refreshToken) {
    throw new Error("Gmail token expired and no refresh token is available. Reconnect Gmail.");
  }

  const config = await getSynapseConfig();
  if (!config.googleClientId || !config.googleClientSecret) {
    throw new Error("Missing Google OAuth credentials to refresh token.");
  }

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.googleClientId,
      client_secret: config.googleClientSecret,
      refresh_token: tokens.refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) {
    throw new Error("Failed to refresh Gmail access token. Please reconnect Gmail.");
  }

  const refreshed = (await res.json()) as {
    access_token: string;
    expires_in?: number;
  };

  const updated: GmailTokens = {
    ...tokens,
    accessToken: refreshed.access_token,
    expiresAt: Date.now() + (refreshed.expires_in ?? 3600) * 1000,
  };
  await saveGmailTokens(updated);
  return updated;
}

export interface GmailFetchPageResult {
  emails: FetchedEmail[];
  nextPageToken?: string;
}

export async function fetchGmailMessagesPage(options?: {
  maxResults?: number;
  query?: string;
  allowMore?: boolean;
  pageToken?: string;
  fullBody?: boolean;
}): Promise<GmailFetchPageResult> {
  const tokens = await getValidGoogleAccessToken();
  const cap = options?.allowMore ? 200 : 50;
  const maxResults = Math.min(Math.max(options?.maxResults ?? 50, 1), cap);
  const readFull = Boolean(options?.fullBody);

  const listParams = new URLSearchParams({
    maxResults: String(maxResults),
  });
  if (options?.query?.trim()) {
    listParams.set("q", options.query.trim());
  }
  if (options?.pageToken?.trim()) {
    listParams.set("pageToken", options.pageToken.trim());
  }

  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${listParams.toString()}`,
    {
      headers: { Authorization: `Bearer ${tokens.accessToken}` },
    }
  );

  if (!listRes.ok) {
    const errText = await listRes.text();
    throw new Error(`Gmail list messages failed: ${errText}`);
  }

  const listData = (await listRes.json()) as {
    messages?: { id: string }[];
    nextPageToken?: string;
  };

  // Bulk inbox defaults to metadata-only titles; new-email Autopilot passes fullBody=true
  const ids = (listData.messages ?? []).slice(0, cap).map((m) => m.id);
  const emails: FetchedEmail[] = [];

  for (let i = 0; i < ids.length; i += 10) {
    const batch = ids.slice(i, i + 10);
    const results = await Promise.all(
      batch.map(async (id): Promise<FetchedEmail | null> => {
        const formatQuery = readFull
          ? "format=full"
          : "format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date";
        const msgRes = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
            id
          )}?${formatQuery}`,
          {
            headers: { Authorization: `Bearer ${tokens.accessToken}` },
          }
        );
        if (!msgRes.ok) return null;

        const msg = (await msgRes.json()) as GmailMessagePayload;
        const headers = msg.payload?.headers ?? [];
        const getHeader = (name: string) =>
          headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value ??
          "";

        const from = getHeader("From") || "Unknown Sender";
        const replyTo = getHeader("Reply-To") || undefined;
        const subject = getHeader("Subject") || "(No Subject)";
        const rawDate = getHeader("Date");
        const receivedAt = rawDate
          ? new Date(rawDate).toISOString()
          : msg.internalDate
          ? new Date(Number(msg.internalDate)).toISOString()
          : new Date().toISOString();

        let bodyText = subject;
        if (readFull) {
          const extracted = extractBodyFromPart(msg.payload);
          const raw =
            extracted.plain.trim() ||
            extracted.html.trim() ||
            msg.snippet ||
            subject;
          bodyText = sanitizeUntrustedContent(raw).cleanText || subject;
        }

        return {
          id: msg.id,
          from,
          replyTo,
          subject,
          receivedAt: Number.isNaN(Date.parse(receivedAt))
            ? new Date().toISOString()
            : receivedAt,
          body: bodyText,
        };
      })
    );

    for (const item of results) {
      if (item) emails.push(item);
    }
  }

  await saveGmailTokens({
    ...tokens,
    lastSyncAt: new Date().toISOString(),
  });

  return {
    emails,
    nextPageToken: listData.nextPageToken,
  };
}

export async function fetchRecentGmailMessages(options?: {
  maxResults?: number;
  query?: string;
  allowMore?: boolean;
  fullBody?: boolean;
}): Promise<FetchedEmail[]> {
  const page = await fetchGmailMessagesPage(options);
  return page.emails;
}

function encodeBase64Url(input: string): string {
  return Buffer.from(input, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export async function sendGmailReply(input: {
  to: string;
  subject: string;
  body: string;
}): Promise<{ id: string }> {
  const tokens = await getValidGoogleAccessToken();
  const hasSendScope =
    !tokens.scopes ||
    tokens.scopes.length === 0 ||
    tokens.scopes.some((s) => s.toLowerCase().includes("gmail.send"));

  if (!hasSendScope) {
    throw new Error(
      "Gmail send permission not granted. Reconnect Google to grant gmail.send."
    );
  }

  const rawLines = [
    `To: ${input.to}`,
    `Subject: ${input.subject}`,
    "Content-Type: text/plain; charset=utf-8",
    "",
    input.body,
  ];
  const raw = encodeBase64Url(rawLines.join("\r\n"));

  const res = await fetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokens.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gmail send failed: ${errText}`);
  }

  return (await res.json()) as { id: string };
}
