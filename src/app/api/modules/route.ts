import { NextResponse } from "next/server";
import { getModulesDb, saveModulesDb } from "@/lib/store";

export async function GET() {
  const modules = await getModulesDb();
  return NextResponse.json({ modules });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action: "delete" | "clear";
      id?: string;
    };

    if (body.action === "clear") {
      await saveModulesDb([]);
      return NextResponse.json({ modules: [] });
    }

    if (body.action === "delete" && body.id) {
      const modules = await getModulesDb();
      const next = modules.filter((m) => m.id !== body.id);
      await saveModulesDb(next);
      return NextResponse.json({ modules: next });
    }

    return NextResponse.json({ error: "Invalid modules action." }, { status: 400 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Modules action failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
