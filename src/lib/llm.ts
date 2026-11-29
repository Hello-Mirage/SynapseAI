import { getSynapseConfig } from "@/lib/store";
import { LLMProvider, SynapseConfig } from "@/types/synapse";

export interface LLMResult {
  text: string;
  providerUsed: string;
}

function parseJsonFromText<T>(raw: string): T | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function callGemini(
  systemPrompt: string,
  userPrompt: string,
  config: SynapseConfig,
  expectJson: boolean
): Promise<string | null> {
  if (!config.geminiApiKey) return null;
  const candidates = Array.from(
    new Set([config.geminiModel, "gemini-2.5-flash", "gemini-2.0-flash"].filter(Boolean))
  );

  for (const model of candidates) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.2,
          ...(expectJson ? { responseMimeType: "application/json" } : {}),
        },
      }),
      signal: AbortSignal.timeout(20000),
    });

    if (res.ok) {
      const data = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? null;
      if (text) return text;
    }

    if (res.status !== 404 && res.status !== 400) {
      return null;
    }
  }

  return null;
}

async function callOpenAI(
  systemPrompt: string,
  userPrompt: string,
  config: SynapseConfig,
  expectJson: boolean
): Promise<string | null> {
  if (!config.openaiApiKey) return null;

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.openaiApiKey}`,
    },
    body: JSON.stringify({
      model: config.openaiModel,
      temperature: 0.2,
      ...(expectJson ? { response_format: { type: "json_object" } } : {}),
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    }),
    signal: AbortSignal.timeout(20000),
  });

  if (!res.ok) return null;
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  return data.choices?.[0]?.message?.content?.trim() ?? null;
}

async function callOllama(
  systemPrompt: string,
  userPrompt: string,
  config: SynapseConfig,
  expectJson: boolean
): Promise<string | null> {
  if (!config.ollamaBaseUrl) return null;
  const url = `${config.ollamaBaseUrl.replace(/\/+$/, "")}/api/chat`;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.ollamaModel,
        stream: false,
        ...(expectJson ? { format: "json" } : {}),
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(config.provider === "ollama" ? 20000 : 3000),
    });

    if (!res.ok) return null;
    const data = (await res.json()) as { message?: { content?: string } };
    return data.message?.content?.trim() ?? null;
  } catch {
    return null;
  }
}

function getProviderOrder(selected: LLMProvider): Exclude<LLMProvider, "auto" | "local">[] {
  switch (selected) {
    case "local":
      return [];
    case "gemini":
      return ["gemini"];
    case "openai":
      return ["openai"];
    case "ollama":
      return ["ollama"];
    case "auto":
    default:
      return ["gemini", "openai", "ollama"];
  }
}

export async function callLLMText(
  systemPrompt: string,
  userPrompt: string
): Promise<LLMResult | null> {
  const config = await getSynapseConfig();
  const order = getProviderOrder(config.provider);

  for (const provider of order) {
    try {
      let text: string | null = null;
      if (provider === "gemini") {
        text = await callGemini(systemPrompt, userPrompt, config, false);
      } else if (provider === "openai") {
        text = await callOpenAI(systemPrompt, userPrompt, config, false);
      } else if (provider === "ollama") {
        text = await callOllama(systemPrompt, userPrompt, config, false);
      }
      if (text) {
        return { text, providerUsed: provider };
      }
    } catch {
      // Try next configured provider
    }
  }

  return null;
}

export async function callLLMJson<T>(
  systemPrompt: string,
  userPrompt: string
): Promise<{ data: T; providerUsed: string } | null> {
  const config = await getSynapseConfig();
  const order = getProviderOrder(config.provider);

  for (const provider of order) {
    try {
      let raw: string | null = null;
      if (provider === "gemini") {
        raw = await callGemini(systemPrompt, userPrompt, config, true);
      } else if (provider === "openai") {
        raw = await callOpenAI(systemPrompt, userPrompt, config, true);
      } else if (provider === "ollama") {
        raw = await callOllama(systemPrompt, userPrompt, config, true);
      }
      if (raw) {
        const parsed = parseJsonFromText<T>(raw);
        if (parsed !== null) {
          return { data: parsed, providerUsed: provider };
        }
      }
    } catch {
      // Try next configured provider
    }
  }

  return null;
}
