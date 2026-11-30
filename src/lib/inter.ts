import { getInterDb, getSynapseConfig, saveInterDb } from "@/lib/store";
import {
  InterCommand,
  InterDatabase,
  InterPublicState,
  InterSkillName,
} from "@/types/synapse";

export const ALL_INTER_SKILLS: {
  id: InterSkillName;
  label: string;
  description: string;
}[] = [
  {
    id: "system_info",
    label: "System Info",
    description: "Inspect OS, CPU count, memory, and workspace status",
  },
  {
    id: "screenshot",
    label: "Screen Capture",
    description: "Capture the primary desktop display as PNG",
  },
  {
    id: "open_url",
    label: "Open URL",
    description: "Open an http/https link in the PC browser",
  },
  {
    id: "open_app",
    label: "Launch App / File",
    description: "Launch an installed desktop app by name or path",
  },
  {
    id: "mouse_action",
    label: "Mouse Control",
    description: "Move cursor and perform left/right clicks",
  },
  {
    id: "keyboard_action",
    label: "Keyboard Control",
    description: "Type text or trigger key combinations",
  },
  {
    id: "clipboard_read",
    label: "Read Clipboard",
    description: "Read current text from the PC clipboard",
  },
  {
    id: "clipboard_write",
    label: "Write Clipboard",
    description: "Copy text onto the PC clipboard",
  },
  {
    id: "run_shell",
    label: "Run Shell Command",
    description: "Execute a PowerShell command on the connected PC",
  },
];

const HEARTBEAT_TTL_MS = 25_000;

export function isInterDeviceConnected(db: InterDatabase): boolean {
  if (!db.device?.deviceToken || !db.device.lastHeartbeatAt) return false;
  const age = Date.now() - Date.parse(db.device.lastHeartbeatAt);
  return !Number.isNaN(age) && age <= HEARTBEAT_TTL_MS;
}

export function toPublicInterState(db: InterDatabase): InterPublicState {
  const connected = isInterDeviceConnected(db);
  const safeDevice = db.device
    ? {
        deviceId: db.device.deviceId,
        deviceName: db.device.deviceName,
        platform: db.device.platform,
        enabledSkills: db.device.enabledSkills,
        pairedAt: db.device.pairedAt,
        lastHeartbeatAt: db.device.lastHeartbeatAt,
      }
    : null;

  return {
    connected,
    pairingCode: db.pairingCode,
    device: safeDevice,
    commands: db.commands.slice(0, 30),
    voiceSessions: db.voiceSessions.slice(0, 15),
  };
}

export async function enqueueInterCommand(
  skill: InterSkillName,
  args: Record<string, unknown>,
  requestedBy: "user" | "agent"
): Promise<InterCommand> {
  const db = await getInterDb();
  if (!isInterDeviceConnected(db) || !db.device) {
    throw new Error(
      "Synapse Inter is not connected. Skills can only run while the PC app is connected."
    );
  }

  if (!db.device.enabledSkills.includes(skill)) {
    throw new Error(
      `Skill "${skill}" is disabled in Synapse Inter permissions on your PC.`
    );
  }

  const command: InterCommand = {
    id: `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    skill,
    args,
    status: "queued",
    requestedBy,
    createdAt: new Date().toISOString(),
  };

  db.commands = [command, ...db.commands].slice(0, 50);
  await saveInterDb(db);
  return command;
}

export function matchFallbackSkillIntent(
  prompt: string,
  enabledSkills: InterSkillName[]
): { skill: InterSkillName; args: Record<string, unknown> } | null {
  const lower = prompt.toLowerCase();

  if (
    enabledSkills.includes("screenshot") &&
    /\b(screenshot|screen\s*shot|capture screen|what'?s on my screen)\b/.test(lower)
  ) {
    return { skill: "screenshot", args: {} };
  }

  if (
    enabledSkills.includes("system_info") &&
    /\b(system info|cpu|ram|memory usage|pc specs|machine info)\b/.test(lower)
  ) {
    return { skill: "system_info", args: {} };
  }

  const urlMatch = prompt.match(/https?:\/\/[^\s]+/i);
  if (
    enabledSkills.includes("open_url") &&
    urlMatch &&
    /\b(open|launch|visit|go to|browse)\b/.test(lower)
  ) {
    return { skill: "open_url", args: { url: urlMatch[0] } };
  }

  const openAppMatch = prompt.match(
    /\b(?:open|launch|start)\s+(notepad|calculator|calc|explorer|paint|cmd|powershell|code|vscode|chrome|edge)\b/i
  );
  if (enabledSkills.includes("open_app") && openAppMatch?.[1]) {
    const map: Record<string, string> = {
      calculator: "calc",
      vscode: "code",
    };
    const raw = openAppMatch[1].toLowerCase();
    return { skill: "open_app", args: { target: map[raw] ?? raw } };
  }

  if (
    enabledSkills.includes("clipboard_read") &&
    /\b(read|check|what'?s in|show)\b.*\bclipboard\b/.test(lower)
  ) {
    return { skill: "clipboard_read", args: {} };
  }

  const shellMatch = prompt.match(/\brun\s+(?:shell|command)\s*[:`]?\s*`?([^`\n]+)`?/i);
  if (enabledSkills.includes("run_shell") && shellMatch?.[1]) {
    return { skill: "run_shell", args: { command: shellMatch[1].trim() } };
  }

  return null;
}

export async function transcribeAudioChunk(params: {
  audioBase64: string;
  mimeType: string;
  clientTranscript?: string;
}): Promise<{ transcript: string; providerUsed: string }> {
  const config = await getSynapseConfig();
  const mimeType = params.mimeType || "audio/wav";

  const tryGemini = async () => {
    if (!config.geminiApiKey || !params.audioBase64) return null;
    const models = Array.from(
      new Set([config.geminiModel, "gemini-2.5-flash", "gemini-2.0-flash"].filter(Boolean))
    );

    for (const model of models) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;

      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text: "Transcribe the spoken speech in this audio chunk verbatim. If there is only background noise or silence, return an empty string.",
                  },
                  {
                    inlineData: {
                      mimeType,
                      data: params.audioBase64,
                    },
                  },
                ],
              },
            ],
            generationConfig: { temperature: 0 },
          }),
          signal: AbortSignal.timeout(8_000),
        });

        if (res.ok) {
          const data = (await res.json()) as {
            candidates?: { content?: { parts?: { text?: string }[] } }[];
          };
          const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? "";
          if (text) {
            return { transcript: text, providerUsed: "gemini-audio" };
          }
        }
        if (res.status !== 404 && res.status !== 400) {
          return null;
        }
      } catch {
        return null;
      }
    }
    return null;
  };

  const tryOpenAI = async () => {
    if (!config.openaiApiKey) return null;
    const bytes = Buffer.from(params.audioBase64, "base64");
    const ext = mimeType.includes("webm") ? "webm" : "wav";
    const form = new FormData();
    form.append("model", "whisper-1");
    form.append("file", new Blob([bytes], { type: mimeType }), `chunk.${ext}`);

    const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.openaiApiKey}` },
      body: form,
      signal: AbortSignal.timeout(20_000),
    });

    if (!res.ok) return null;
    const data = (await res.json()) as { text?: string };
    const text = data.text?.trim() ?? "";
    if (!text) return null;
    return {
      transcript: text,
      providerUsed: "openai-whisper",
    };
  };

  if (config.provider === "gemini" || config.provider === "auto") {
    const gem = await tryGemini().catch(() => null);
    if (gem) return gem;
  }

  if (config.provider === "openai" || config.provider === "auto") {
    const oai = await tryOpenAI().catch(() => null);
    if (oai) return oai;
  }

  if (params.clientTranscript?.trim()) {
    return {
      transcript: params.clientTranscript.trim(),
      providerUsed: "client-speech",
    };
  }

  return {
    transcript: "",
    providerUsed: "no-audio-provider",
  };
}
