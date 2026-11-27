import { NextResponse } from "next/server";
import {
  getSynapseConfig,
  saveSynapseConfig,
  toPublicConfig,
} from "@/lib/store";
import { LLMProvider, SynapseConfig } from "@/types/synapse";

export async function GET() {
  const config = await getSynapseConfig();
  return NextResponse.json(toPublicConfig(config));
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Partial<SynapseConfig> & {
      clearGeminiKey?: boolean;
      clearOpenaiKey?: boolean;
      clearGoogleOauth?: boolean;
    };

    const patch: Partial<SynapseConfig> = {};

    if (body.provider) {
      const allowed: LLMProvider[] = [
        "auto",
        "gemini",
        "openai",
        "ollama",
        "local",
      ];
      if (allowed.includes(body.provider)) {
        patch.provider = body.provider;
      }
    }

    if (body.clearGeminiKey) patch.geminiApiKey = "";
    else if (body.geminiApiKey?.trim()) patch.geminiApiKey = body.geminiApiKey.trim();

    if (body.geminiModel?.trim()) patch.geminiModel = body.geminiModel.trim();

    if (body.clearOpenaiKey) patch.openaiApiKey = "";
    else if (body.openaiApiKey?.trim()) patch.openaiApiKey = body.openaiApiKey.trim();

    if (body.openaiModel?.trim()) patch.openaiModel = body.openaiModel.trim();

    if (body.ollamaBaseUrl?.trim()) {
      patch.ollamaBaseUrl = body.ollamaBaseUrl.trim();
    }
    if (body.ollamaModel?.trim()) patch.ollamaModel = body.ollamaModel.trim();

    if (body.clearGoogleOauth) {
      patch.googleClientId = "";
      patch.googleClientSecret = "";
    } else {
      if (body.googleClientId?.trim()) {
        patch.googleClientId = body.googleClientId.trim();
      }
      if (body.googleClientSecret?.trim()) {
        patch.googleClientSecret = body.googleClientSecret.trim();
      }
    }

    if (body.googleRedirectUri?.trim()) {
      patch.googleRedirectUri = body.googleRedirectUri.trim();
    }

    const updated = await saveSynapseConfig(patch);
    return NextResponse.json(toPublicConfig(updated));
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save settings.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
