import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";

const ARTIFACTS_ROOT = path.join(process.cwd(), ".synapse-data", "artifacts");

const ALLOWED_FILES: Record<string, { mime: string; disposition: string }> = {
  "notes.md": { mime: "text/markdown; charset=utf-8", disposition: "inline" },
  "briefing.pdf": { mime: "application/pdf", disposition: "inline" },
  "notebooklm-source.md": {
    mime: "text/markdown; charset=utf-8",
    disposition: "inline",
  },
  "explainer-video.html": {
    mime: "text/html; charset=utf-8",
    disposition: "inline",
  },
};

export async function GET(req: NextRequest) {
  const runId = req.nextUrl.searchParams.get("runId") ?? "";
  const file = req.nextUrl.searchParams.get("file") ?? "";

  if (!/^[a-zA-Z0-9_-]+$/.test(runId) || !(file in ALLOWED_FILES)) {
    return NextResponse.json({ error: "Invalid artifact path." }, { status: 400 });
  }

  const target = path.join(ARTIFACTS_ROOT, runId, file);
  try {
    const content = await readFile(target);
    const meta = ALLOWED_FILES[file];
    return new NextResponse(content, {
      status: 200,
      headers: {
        "Content-Type": meta.mime,
        "Content-Disposition": `${meta.disposition}; filename="${file}"`,
      },
    });
  } catch {
    return NextResponse.json({ error: "Artifact not found." }, { status: 404 });
  }
}
