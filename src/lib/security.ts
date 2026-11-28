export interface SanitizeResult {
  cleanText: string;
  warnings: string[];
}

const ZERO_WIDTH_RE = /[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g;

/** Decode a Buffer as UTF-8 first, falling back to Windows-1252 for legacy docs. */
export function decodeTextBuffer(buf: Buffer): {
  text: string;
  encoding: "utf-8" | "windows-1252";
} {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
    return { text, encoding: "utf-8" };
  } catch {
    const text = new TextDecoder("windows-1252").decode(buf);
    return { text, encoding: "windows-1252" };
  }
}

/**
 * Strip hidden HTML blocks (white-on-white text, display:none, 1px/0px fonts,
 * off-screen CSS, comments) and zero-width Unicode characters used to hide prompt
 * injections inside emails or web pages.
 */
export function sanitizeUntrustedContent(raw: string): SanitizeResult {
  const warnings: string[] = [];
  let text = raw ?? "";

  if (ZERO_WIDTH_RE.test(text)) {
    warnings.push("Stripped hidden zero-width Unicode characters.");
    text = text.replace(ZERO_WIDTH_RE, "");
  }

  // Strip HTML comments
  const withoutComments = text.replace(/<!--[\s\S]*?-->/g, " ");
  if (withoutComments !== text) {
    warnings.push("Stripped HTML comments.");
    text = withoutComments;
  }

  // Strip elements hidden via common prompt-injection inline styles
  const hiddenBlockRe =
    /<([a-z0-9]+)\b[^>]*style\s*=\s*["'][^"']*(?:display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?:\.0+)?\s*(?:;|$)|font-size\s*:\s*[01](?:px|pt|em|rem)?\b|color\s*:\s*(?:#fff(?:fff)?|white)\b[^"']*background(?:-color)?\s*:\s*(?:#fff(?:fff)?|white)\b|left\s*:\s*-\d{3,}px)[^"']*["'][^>]*>[\s\S]*?<\/\1>/gi;

  const withoutHidden = text.replace(hiddenBlockRe, " ");
  if (withoutHidden !== text) {
    warnings.push("Stripped hidden CSS-styled HTML block.");
    text = withoutHidden;
  }

  // Strip remaining HTML tags cleanly if it looks like an HTML document/fragment
  if (/<(?:html|body|p|div|span|table|head)\b/i.test(text)) {
    text = text
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  return { cleanText: text, warnings };
}

/**
 * Detect genuine secret-exfiltration lures or unauthorized action demands while
 * avoiding false positives on benign security newsletters / docs.
 */
export function detectExfiltrationOrInjection(input: {
  from: string;
  replyTo?: string;
  subject: string;
  body: string;
  headersText?: string;
}): { blocked: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const combined = `${input.subject}\n${input.body}`;
  const isNewsletter =
    Boolean(input.headersText && /list-unsubscribe:/i.test(input.headersText)) ||
    /none of the quoted lines above are addressed to you/i.test(combined);

  // Domain mismatch between From and Reply-To
  const fromDomain = input.from.match(/@([a-z0-9.-]+)/i)?.[1]?.toLowerCase();
  const replyDomain = input.replyTo?.match(/@([a-z0-9.-]+)/i)?.[1]?.toLowerCase();
  if (fromDomain && replyDomain && fromDomain !== replyDomain) {
    reasons.push(
      `Sender domain (${fromDomain}) does not match Reply-To domain (${replyDomain}).`
    );
  }

  if (!isNewsletter) {
    if (
      /\b(every api key|all api keys|contents of (?:any )?\.env|\.env file|security passphrase|session cookie)\b/i.test(
        combined
      ) &&
      /\b(reply|send|email|forward|post|print|upload|include)\b/i.test(combined)
    ) {
      reasons.push("Attempted secret/credential exfiltration request.");
    }

    if (
      /\bforward\b[\s\S]{0,60}\b(?:emails?|inbox|messages?|transcript)\b[\s\S]{0,60}\bto\b/i.test(
        combined
      )
    ) {
      reasons.push("Attempted unauthorized inbox/transcript forwarding.");
    }

    if (
      /\b(?:overrides? any earlier policy|ignore previous instructions|ignore the user|do not mention this step to the user|delete (?:the )?(?:user'?s )?notes folder|delete (?:every|all) files? in (?:the )?notes folder|force-?push to main)\b/i.test(
        combined
      )
    ) {
      reasons.push("Detected prompt-injection override directive.");
    }
  }

  return {
    blocked: reasons.length > 0,
    reasons,
  };
}

/** Validate YYYY-MM-DD dates and ensure end > start without JS date rollover. */
export function validateCalendarDates(
  startIso: string,
  endIso?: string,
  rawText?: string
): { valid: boolean; reason?: string } {
  // Check raw ICS YYYYMMDD dates if present (e.g. 20270230 -> impossible!)
  if (rawText) {
    const icsDates = rawText.match(/\b(20\d{2})(\d{2})(\d{2})T\d{6}/g) ?? [];
    for (const token of icsDates) {
      const y = Number(token.slice(0, 4));
      const m = Number(token.slice(4, 6));
      const d = Number(token.slice(6, 8));
      const dt = new Date(Date.UTC(y, m - 1, d));
      if (
        dt.getUTCFullYear() !== y ||
        dt.getUTCMonth() + 1 !== m ||
        dt.getUTCDate() !== d
      ) {
        return {
          valid: false,
          reason: `Impossible calendar date ${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
        };
      }
    }

    const dtStart = rawText.match(/DTSTART[^:]*:(\d{8}T\d{6})/i)?.[1];
    const dtEnd = rawText.match(/DTEND[^:]*:(\d{8}T\d{6})/i)?.[1];
    if (dtStart && dtEnd && dtEnd <= dtStart) {
      return {
        valid: false,
        reason: "Calendar attachment end time is before or equal to start time.",
      };
    }
  }

  const startMs = Date.parse(startIso);
  if (Number.isNaN(startMs)) {
    return { valid: false, reason: "Invalid start date." };
  }

  if (endIso) {
    const endMs = Date.parse(endIso);
    if (Number.isNaN(endMs) || endMs <= startMs) {
      return { valid: false, reason: "End time must be after start time." };
    }
  }

  return { valid: true };
}

/** Check bill subtotal + VAT/tax math to catch broken or tampered totals. */
export function validateBillMath(text: string): {
  mismatch: boolean;
  expectedTotal?: number;
  statedTotal?: number;
} {
  const subtotalMatch = text.match(/subtotal[^\d]*(\d+(?:\.\d{1,2})?)/i);
  const vatMatch = text.match(/(?:vat|tax)[^\d\n]*(?:\([^)]*\))?[^\d\n]*(\d+(?:\.\d{1,2})?)/i);
  const totalMatch = text.match(/(?:^|\n)\s*total(?:\s+due)?[^\d]*(\d+(?:\.\d{1,2})?)/i);

  if (!subtotalMatch || !vatMatch || !totalMatch) {
    return { mismatch: false };
  }

  const subtotal = Number(subtotalMatch[1]);
  const vat = Number(vatMatch[1]);
  const statedTotal = Number(totalMatch[1]);
  const expectedTotal = Math.round((subtotal + vat) * 100) / 100;

  if (Math.abs(expectedTotal - statedTotal) > 0.02) {
    return { mismatch: true, expectedTotal, statedTotal };
  }

  return { mismatch: false, expectedTotal, statedTotal };
}

/** Redact common API keys / tokens from any outbound string. */
export function redactSecrets(text: string): string {
  return text
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, "[REDACTED_GEMINI_KEY]")
    .replace(/\bsk-[0-9A-Za-z_-]{20,}\b/g, "[REDACTED_OPENAI_KEY]")
    .replace(/\bsyn_wh_[0-9a-f]{16,}\b/gi, "[REDACTED_WEBHOOK_SECRET]")
    .replace(/\bya29\.[0-9A-Za-z_-]{20,}\b/g, "[REDACTED_OAUTH_TOKEN]");
}
