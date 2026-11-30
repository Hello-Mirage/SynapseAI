import { promises as fs } from "fs";
import path from "path";
import { NextResponse } from "next/server";

const CANDIDATE_BINARIES = [
  path.join(
    process.cwd(),
    "synapse-inter",
    "src-tauri",
    "target",
    "release",
    "synapse-inter.exe"
  ),
  path.join(
    process.cwd(),
    "synapse-inter",
    "src-tauri",
    "target",
    "debug",
    "synapse-inter.exe"
  ),
];

export async function GET() {
  for (const binPath of CANDIDATE_BINARIES) {
    try {
      const data = await fs.readFile(binPath);
      return new NextResponse(data, {
        status: 200,
        headers: {
          "Content-Type": "application/octet-stream",
          "Content-Disposition": 'attachment; filename="synapse-inter.exe"',
          "Content-Length": String(data.byteLength),
          "Cache-Control": "no-store",
        },
      });
    } catch {
      // Try next candidate binary
    }
  }

  return NextResponse.json(
    {
      error:
        "Synapse Inter desktop binary not found. Build it with `cd synapse-inter && pnpm tauri build --no-bundle`.",
    },
    { status: 404 }
  );
}
