"use client";

import { useState } from "react";
import { Check, ChevronDown, ChevronRight, KeyRound, Save } from "lucide-react";
import { LLMProvider, PublicSynapseConfig } from "@/types/synapse";

interface SettingsPanelProps {
  config: PublicSynapseConfig;
  onSaveConfig: (payload: Record<string, unknown>) => Promise<void>;
}

const PROVIDERS: { id: LLMProvider; label: string; desc: string }[] = [
  {
    id: "auto",
    label: "Auto (Gemini → OpenAI → Ollama → Local)",
    desc: "Automatically uses the first configured AI provider and falls back gracefully.",
  },
  { id: "gemini", label: "Google Gemini", desc: "Uses Gemini API key" },
  { id: "openai", label: "OpenAI", desc: "Uses OpenAI API key" },
  {
    id: "ollama",
    label: "Ollama (Local LLM)",
    desc: "Runs fully offline against your local Ollama server",
  },
  {
    id: "local",
    label: "Built-in Local NLP Engine",
    desc: "Deterministic noun/entity extractor and multi-room router (no API needed)",
  },
];

export function SettingsPanel({ config, onSaveConfig }: SettingsPanelProps) {
  const [provider, setProvider] = useState<LLMProvider>(config.provider);
  const [geminiApiKey, setGeminiApiKey] = useState("");
  const [geminiModel, setGeminiModel] = useState(config.geminiModel);
  const [openaiApiKey, setOpenaiApiKey] = useState("");
  const [openaiModel, setOpenaiModel] = useState(config.openaiModel);
  const [ollamaBaseUrl, setOllamaBaseUrl] = useState(config.ollamaBaseUrl);
  const [ollamaModel, setOllamaModel] = useState(config.ollamaModel);
  const [googleClientId, setGoogleClientId] = useState("");
  const [googleClientSecret, setGoogleClientSecret] = useState("");
  const [googleRedirectUri, setGoogleRedirectUri] = useState(
    config.googleRedirectUri
  );
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [showGoogleSettings, setShowGoogleSettings] = useState(
    config.googleOauthConfigured
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedBanner(false);
    try {
      await onSaveConfig({
        provider,
        geminiApiKey,
        geminiModel,
        openaiApiKey,
        openaiModel,
        ollamaBaseUrl,
        ollamaModel,
        googleClientId,
        googleClientSecret,
        googleRedirectUri,
      });
      setGeminiApiKey("");
      setOpenaiApiKey("");
      setGoogleClientId("");
      setGoogleClientSecret("");
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto px-6 py-6">
      <form onSubmit={handleSave} className="mx-auto w-full max-w-3xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-white">
              Synapse Settings
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              Keys are stored locally on disk inside{" "}
              <code className="text-indigo-300">.synapse-data/config.json</code>{" "}
              (gitignored) or read from <code className="text-indigo-300">.env.local</code>.
            </p>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {savedBanner ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-300" />
                Saved
              </>
            ) : (
              <>
                <Save className="h-3.5 w-3.5" />
                {saving ? "Saving..." : "Save Settings"}
              </>
            )}
          </button>
        </div>

        <section className="space-y-4 rounded-2xl border border-white/10 bg-[#111117] p-5">
          <h2 className="text-sm font-semibold text-white">
            AI Provider for MemRooms Distiller & Agent
          </h2>

          <div className="space-y-2">
            {PROVIDERS.map((p) => (
              <label
                key={p.id}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${
                  provider === p.id
                    ? "border-indigo-500/50 bg-indigo-500/10"
                    : "border-white/10 bg-[#09090d] hover:border-white/20"
                }`}
              >
                <input
                  type="radio"
                  name="provider"
                  value={p.id}
                  checked={provider === p.id}
                  onChange={() => setProvider(p.id)}
                  className="mt-1 accent-indigo-500"
                />
                <div>
                  <div className="text-xs font-medium text-white">{p.label}</div>
                  <div className="text-[11px] text-zinc-400">{p.desc}</div>
                </div>
              </label>
            ))}
          </div>

          <div className="grid gap-4 pt-2 sm:grid-cols-2">
            <div className="space-y-2 rounded-xl border border-white/10 bg-[#09090d] p-3.5">
              <div className="flex items-center justify-between text-xs font-medium text-white">
                <span>Google Gemini</span>
                <span
                  className={`text-[10px] ${
                    config.geminiConfigured ? "text-emerald-400" : "text-zinc-500"
                  }`}
                >
                  {config.geminiConfigured ? "Key saved" : "Not set"}
                </span>
              </div>
              <input
                type="password"
                value={geminiApiKey}
                onChange={(e) => setGeminiApiKey(e.target.value)}
                placeholder={
                  config.geminiConfigured
                    ? "•••••••• (leave blank to keep)"
                    : "GEMINI_API_KEY"
                }
                className="w-full rounded-lg border border-white/10 bg-[#111117] px-3 py-1.5 text-xs text-white outline-none focus:border-indigo-500"
              />
              <input
                type="text"
                value={geminiModel}
                onChange={(e) => setGeminiModel(e.target.value)}
                placeholder="gemini-2.5-flash"
                className="w-full rounded-lg border border-white/10 bg-[#111117] px-3 py-1.5 font-mono text-[11px] text-zinc-300 outline-none focus:border-indigo-500"
              />
            </div>

            <div className="space-y-2 rounded-xl border border-white/10 bg-[#09090d] p-3.5">
              <div className="flex items-center justify-between text-xs font-medium text-white">
                <span>OpenAI</span>
                <span
                  className={`text-[10px] ${
                    config.openaiConfigured ? "text-emerald-400" : "text-zinc-500"
                  }`}
                >
                  {config.openaiConfigured ? "Key saved" : "Not set"}
                </span>
              </div>
              <input
                type="password"
                value={openaiApiKey}
                onChange={(e) => setOpenaiApiKey(e.target.value)}
                placeholder={
                  config.openaiConfigured
                    ? "•••••••• (leave blank to keep)"
                    : "OPENAI_API_KEY"
                }
                className="w-full rounded-lg border border-white/10 bg-[#111117] px-3 py-1.5 text-xs text-white outline-none focus:border-indigo-500"
              />
              <input
                type="text"
                value={openaiModel}
                onChange={(e) => setOpenaiModel(e.target.value)}
                placeholder="gpt-4o-mini"
                className="w-full rounded-lg border border-white/10 bg-[#111117] px-3 py-1.5 font-mono text-[11px] text-zinc-300 outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="grid gap-3 rounded-xl border border-white/10 bg-[#09090d] p-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] text-zinc-400">
                Ollama Base URL
              </label>
              <input
                type="text"
                value={ollamaBaseUrl}
                onChange={(e) => setOllamaBaseUrl(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#111117] px-3 py-1.5 font-mono text-[11px] text-zinc-200 outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-zinc-400">
                Ollama Model
              </label>
              <input
                type="text"
                value={ollamaModel}
                onChange={(e) => setOllamaModel(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#111117] px-3 py-1.5 font-mono text-[11px] text-zinc-200 outline-none focus:border-indigo-500"
              />
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-white/10 bg-[#111117] p-5">
          <button
            type="button"
            onClick={() => setShowGoogleSettings((prev) => !prev)}
            className="flex w-full items-center justify-between text-left"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <KeyRound className="h-4 w-4 text-indigo-400" />
              Optional: Google Sign-In Credentials (Gmail)
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`text-xs ${
                  config.googleOauthConfigured
                    ? "text-emerald-400"
                    : "text-zinc-500"
                }`}
              >
                {config.googleOauthConfigured
                  ? `Configured (${config.googleClientIdPreview})`
                  : "Optional"}
              </span>
              {showGoogleSettings ? (
                <ChevronDown className="h-4 w-4 text-zinc-400" />
              ) : (
                <ChevronRight className="h-4 w-4 text-zinc-400" />
              )}
            </div>
          </button>

          {showGoogleSettings && (
            <div className="mt-4 space-y-3 border-t border-white/10 pt-4">
              <p className="text-xs text-zinc-400">
                Only needed if you choose to connect Gmail. Create an OAuth 2.0
                Web Client in Google Cloud Console with the Gmail API enabled.
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  value={googleClientId}
                  onChange={(e) => setGoogleClientId(e.target.value)}
                  placeholder={
                    config.googleOauthConfigured
                      ? "Leave blank to keep existing Client ID"
                      : "Google Client ID"
                  }
                  className="rounded-lg border border-white/10 bg-[#09090d] px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
                />
                <input
                  type="password"
                  value={googleClientSecret}
                  onChange={(e) => setGoogleClientSecret(e.target.value)}
                  placeholder={
                    config.googleOauthConfigured
                      ? "Leave blank to keep existing Client Secret"
                      : "Google Client Secret (optional)"
                  }
                  className="rounded-lg border border-white/10 bg-[#09090d] px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">
                  Authorized Redirect URI
                </label>
                <input
                  type="text"
                  value={googleRedirectUri}
                  onChange={(e) => setGoogleRedirectUri(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#09090d] px-3 py-2 font-mono text-xs text-indigo-300 outline-none focus:border-indigo-500"
                />
              </div>
            </div>
          )}
        </section>
      </form>
    </div>
  );
}
