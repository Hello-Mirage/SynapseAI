import { NextRequest, NextResponse } from "next/server";
import { runBigStudioAutomation, StudioEmailInput } from "@/lib/studio";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      topic?: string;
      sourceLabel?: "sandbox" | "autopilot" | "manual" | "agent";
      emails?: StudioEmailInput[];
    };

    const mod = await runBigStudioAutomation({
      topic: body.topic,
      sourceLabel: body.sourceLabel ?? "manual",
      emails: body.emails,
    });

    return NextResponse.json({ module: mod });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Studio automation failed.",
      },
      { status: 500 }
    );
  }
}
