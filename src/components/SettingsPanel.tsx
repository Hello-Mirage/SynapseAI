"use client";

import { useState } from "react";
import { LLMProvider, PublicSynapseConfig } from "@/types/synapse";

interface SettingsPanelProps {
  config: PublicSynapseConfig;
  onSaveConfig: (payload: Record<string, unknown>) => Promise<void>;
}

const PROVIDERS: { id: LLMProvider; label: string; desc: string }[] = [
  {
    id: "auto",
    label: "Auto",
    desc: "Uses the first one that is ready. Gemini, then OpenAI, then Ollama, then the built-in one.",
  },
  { id: "gemini", label: "Google Gemini", desc: "Uses a Gemini key." },
  { id: "openai", label: "OpenAI", desc: "Uses an OpenAI key." },
  {
    id: "ollama",
    label: "Ollama",
    desc: "Runs on your own computer.",
  },
  {
    id: "local",
    label: "Built-in",
    desc: "No key needed. Works on this computer.",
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
    <div className="flex h-full flex-col overflow-y-auto px-8 py-10">
      <form onSubmit={handleSave} className="mx-auto w-full max-w-xl space-y-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-4xl text-ink">Settings</h1>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-quiet">
              Keys stay on this computer, in{" "}
              <code>.synapse-data/config.json</code> or <code>.env.local</code>.
            </p>
          </div>
          <button type="submit" disabled={saving} className="btn">
            {savedBanner ? "Saved" : saving ? "Saving" : "Save"}
          </button>
        </div>

        <section className="space-y-6">
          <h2 className="font-serif text-2xl text-ink">Who answers</h2>

          <div className="border-t border-line">
            {PROVIDERS.map((p, index) => (
              <label
                key={p.id}
                className="flex cursor-pointer items-start gap-4 border-b border-line py-4"
              >
                <input
                  type="radio"
                  name="provider"
                  value={p.id}
                  checked={provider === p.id}
                  onChange={() => setProvider(p.id)}
                  className="mt-1 accent-ink"
                />
                <div>
                  <div className="text-sm text-ink">
                    <span className="mr-3 text-quiet">0{index + 1}</span>
                    {p.label}
                  </div>
                  <div className="mt-1 text-sm text-quiet">{p.desc}</div>
                </div>
              </label>
            ))}
          </div>

          <div className="grid gap-8 pt-2 sm:grid-cols-2">
            <div className="space-y-3">
              <div className="flex items-baseline justify-between text-sm">
                <span className="text-ink">Google Gemini</span>
                <span className="text-quiet">
                  {config.geminiConfigured ? "Key saved" : "No key"}
                </span>
              </div>
              <input
                type="password"
                value={geminiApiKey}
                onChange={(e) => setGeminiApiKey(e.target.value)}
                placeholder={
                  config.geminiConfigured
                    ? "Leave blank to keep the saved key"
                    : "Gemini key"
                }
                className="field"
              />
              <input
                type="text"
                value={geminiModel}
                onChange={(e) => setGeminiModel(e.target.value)}
                placeholder="gemini-2.5-flash"
                className="field font-mono text-xs"
              />
            </div>

            <div className="space-y-3">
              <div className="flex items-baseline justify-between text-sm">
                <span className="text-ink">OpenAI</span>
                <span className="text-quiet">
                  {config.openaiConfigured ? "Key saved" : "No key"}
                </span>
              </div>
              <input
                type="password"
                value={openaiApiKey}
                onChange={(e) => setOpenaiApiKey(e.target.value)}
                placeholder={
                  config.openaiConfigured
                    ? "Leave blank to keep the saved key"
                    : "OpenAI key"
                }
                className="field"
              />
              <input
                type="text"
                value={openaiModel}
                onChange={(e) => setOpenaiModel(e.target.value)}
                placeholder="gpt-4o-mini"
                className="field font-mono text-xs"
              />
            </div>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm text-quiet">
                Ollama address
              </label>
              <input
                type="text"
                value={ollamaBaseUrl}
                onChange={(e) => setOllamaBaseUrl(e.target.value)}
                className="field font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm text-quiet">
                Ollama model
              </label>
              <input
                type="text"
                value={ollamaModel}
                onChange={(e) => setOllamaModel(e.target.value)}
                className="field font-mono text-xs"
              />
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="font-serif text-2xl text-ink">Gmail</h2>
            <span className="text-sm text-quiet">
              {config.googleOauthConfigured
                ? `Ready (${config.googleClientIdPreview})`
                : "Not set up"}
            </span>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-quiet">
            In Google Cloud, make a web client, turn on Gmail, and add the
            address below.
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={googleClientId}
              onChange={(e) => setGoogleClientId(e.target.value)}
              placeholder={
                config.googleOauthConfigured
                  ? "Leave blank to keep the client id"
                  : "Client id"
              }
              className="field"
            />
            <input
              type="password"
              value={googleClientSecret}
              onChange={(e) => setGoogleClientSecret(e.target.value)}
              placeholder={
                config.googleOauthConfigured
                  ? "Leave blank to keep the secret"
                  : "Client secret"
              }
              className="field"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm text-quiet">
              Redirect address
            </label>
            <input
              type="text"
              value={googleRedirectUri}
              onChange={(e) => setGoogleRedirectUri(e.target.value)}
              className="field font-mono text-xs"
            />
          </div>
        </section>
      </form>
    </div>
  );
}
