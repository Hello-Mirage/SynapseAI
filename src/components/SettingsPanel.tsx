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
    label: "Auto (recommended)",
    desc: "Picks the first ready helper automatically and steps down smoothly if one is missing.",
  },
  {
    id: "gemini",
    label: "Google Gemini",
    desc: "Uses your Gemini pass for fast, smart answers.",
  },
  {
    id: "openai",
    label: "OpenAI",
    desc: "Uses your OpenAI pass for ChatGPT-style answers.",
  },
  {
    id: "ollama",
    label: "Offline Computer Helper",
    desc: "Runs privately on your own computer with no internet needed.",
  },
  {
    id: "local",
    label: "Built-in Local Helper",
    desc: "Simple built-in matcher that works right away with no setup.",
  },
];

const SERIF_FONT = {
  fontFamily: '"Fraunces", "Instrument Serif", Georgia, serif',
};

const BODY_FONT = {
  fontFamily: '"Inter", ui-sans-serif, system-ui, -apple-system, sans-serif',
};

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

  const inputClass =
    "w-full rounded-[6px] border border-[#DCD5C7] bg-[#FAF7F1] px-3 py-2 text-xs text-[#1C1A17] placeholder-[#6B655A]/70 outline-none transition-colors focus:border-[#1C1A17]";

  return (
    <div
      style={BODY_FONT}
      className="flex h-full flex-col overflow-y-auto bg-[#F2EEE6] px-6 py-10 text-[#1C1A17] sm:px-10 sm:py-12"
    >
      <form onSubmit={handleSave} className="mx-auto w-full max-w-2xl">
        {/* Page Header */}
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DCD5C7] pb-8">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#6B655A]">
              Settings
            </p>
            <h1
              style={SERIF_FONT}
              className="mt-1.5 text-3xl font-normal tracking-tight text-[#1C1A17]"
            >
              Make Synapse work your way.
            </h1>
            <p className="mt-2 text-sm text-[#6B655A]">
              Everything stays saved safely on your own computer.
            </p>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-[7px] bg-[#1C1A17] px-4 py-2 text-xs font-medium text-[#FAF7F1] transition-colors hover:bg-[#33302A] disabled:opacity-50"
          >
            {savedBanner ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Saved
              </>
            ) : (
              <>
                <Save className="h-3.5 w-3.5" />
                {saving ? "Saving..." : "Save Settings"}
              </>
            )}
          </button>
        </header>

        {/* Section 1: Helper Mode */}
        <section className="border-b border-[#DCD5C7] py-8">
          <h2
            style={SERIF_FONT}
            className="text-xl font-normal text-[#1C1A17]"
          >
            Helper Mode
          </h2>
          <p className="mt-1 text-sm text-[#6B655A]">
            Pick which brain powers Synapse, or leave it on Auto to choose for
            you.
          </p>

          <div className="mt-5 divide-y divide-[#DCD5C7] overflow-hidden rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1]">
            {PROVIDERS.map((p) => {
              const selected = provider === p.id;
              return (
                <label
                  key={p.id}
                  className={`flex cursor-pointer items-start gap-3.5 px-4 py-3.5 transition-colors ${
                    selected ? "bg-[#EBE5D9]/60" : "hover:bg-[#F2EEE6]/60"
                  }`}
                >
                  <input
                    type="radio"
                    name="provider"
                    value={p.id}
                    checked={selected}
                    onChange={() => setProvider(p.id)}
                    className="mt-0.5 h-3.5 w-3.5 accent-[#1C1A17]"
                  />
                  <div>
                    <div className="text-xs font-medium text-[#1C1A17]">
                      {p.label}
                    </div>
                    <div className="mt-0.5 text-xs text-[#6B655A]">
                      {p.desc}
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        </section>

        {/* Section 2: Cloud Passes (Google Gemini & OpenAI) */}
        <section className="border-b border-[#DCD5C7] py-8">
          <h2
            style={SERIF_FONT}
            className="text-xl font-normal text-[#1C1A17]"
          >
            Cloud Helpers
          </h2>
          <p className="mt-1 text-sm text-[#6B655A]">
            Add your Gemini or OpenAI pass if you want a cloud brain to power
            answers.
          </p>

          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <div className="space-y-3 rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#1C1A17]">
                  Google Gemini
                </span>
                <span className="rounded-[6px] border border-[#DCD5C7] bg-[#F2EEE6] px-2 py-0.5 text-[10px] font-medium text-[#6B655A]">
                  {config.geminiConfigured ? "Pass saved" : "Not set"}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[#6B655A]">
                Add your Gemini pass and choice of speed if you want Google to
                power answers.
              </p>
              <div className="space-y-2 pt-1">
                <label className="block text-[11px] text-[#6B655A]">
                  Secret pass
                </label>
                <input
                  type="password"
                  value={geminiApiKey}
                  onChange={(e) => setGeminiApiKey(e.target.value)}
                  placeholder={
                    config.geminiConfigured
                      ? "•••••••••••• (saved — leave blank to keep)"
                      : "••••••••••••"
                  }
                  className={inputClass}
                />
              </div>
              <div className="space-y-2">
                <label className="block text-[11px] text-[#6B655A]">
                  Helper version
                </label>
                <input
                  type="text"
                  value={geminiModel}
                  onChange={(e) => setGeminiModel(e.target.value)}
                  placeholder="gemini-2.5-flash"
                  className={inputClass}
                />
              </div>
            </div>

            <div className="space-y-3 rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#1C1A17]">
                  OpenAI
                </span>
                <span className="rounded-[6px] border border-[#DCD5C7] bg-[#F2EEE6] px-2 py-0.5 text-[10px] font-medium text-[#6B655A]">
                  {config.openaiConfigured ? "Pass saved" : "Not set"}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[#6B655A]">
                Add your OpenAI pass if you prefer answers from OpenAI.
              </p>
              <div className="space-y-2 pt-1">
                <label className="block text-[11px] text-[#6B655A]">
                  Secret pass
                </label>
                <input
                  type="password"
                  value={openaiApiKey}
                  onChange={(e) => setOpenaiApiKey(e.target.value)}
                  placeholder={
                    config.openaiConfigured
                      ? "•••••••••••• (saved — leave blank to keep)"
                      : "••••••••••••"
                  }
                  className={inputClass}
                />
              </div>
              <div className="space-y-2">
                <label className="block text-[11px] text-[#6B655A]">
                  Helper version
                </label>
                <input
                  type="text"
                  value={openaiModel}
                  onChange={(e) => setOpenaiModel(e.target.value)}
                  placeholder="gpt-4o-mini"
                  className={inputClass}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Offline Computer Helper */}
        <section className="border-b border-[#DCD5C7] py-8">
          <h2
            style={SERIF_FONT}
            className="text-xl font-normal text-[#1C1A17]"
          >
            Offline Computer Helper
          </h2>
          <p className="mt-1 text-sm text-[#6B655A]">
            Connect a private helper running directly on your own computer.
          </p>

          <div className="mt-5 grid gap-4 rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] p-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="block text-[11px] text-[#6B655A]">
                Local address
              </label>
              <input
                type="text"
                value={ollamaBaseUrl}
                onChange={(e) => setOllamaBaseUrl(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-[11px] text-[#6B655A]">
                Helper name
              </label>
              <input
                type="text"
                value={ollamaModel}
                onChange={(e) => setOllamaModel(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
        </section>

        {/* Section 4: Google Sign-In for Gmail */}
        <section className="py-8">
          <button
            type="button"
            onClick={() => setShowGoogleSettings((prev) => !prev)}
            className="flex w-full items-start justify-between gap-4 text-left"
          >
            <div>
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#6B655A]" />
                <h2
                  style={SERIF_FONT}
                  className="text-xl font-normal text-[#1C1A17]"
                >
                  Google Sign-In for Gmail
                </h2>
              </div>
              <p className="mt-1 text-sm text-[#6B655A]">
                Optional details needed only if you want to link your Gmail
                inbox.
              </p>
            </div>

            <div className="mt-1 flex shrink-0 items-center gap-2">
              <span className="rounded-[6px] border border-[#DCD5C7] bg-[#FAF7F1] px-2.5 py-0.5 text-[11px] text-[#6B655A]">
                {config.googleOauthConfigured
                  ? `Connected (${config.googleClientIdPreview})`
                  : "Optional"}
              </span>
              {showGoogleSettings ? (
                <ChevronDown className="h-4 w-4 text-[#6B655A]" />
              ) : (
                <ChevronRight className="h-4 w-4 text-[#6B655A]" />
              )}
            </div>
          </button>

          {showGoogleSettings && (
            <div className="mt-5 space-y-4 rounded-[8px] border border-[#DCD5C7] bg-[#FAF7F1] p-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-[11px] text-[#6B655A]">
                    Google app ID
                  </label>
                  <input
                    type="text"
                    value={googleClientId}
                    onChange={(e) => setGoogleClientId(e.target.value)}
                    placeholder={
                      config.googleOauthConfigured
                        ? "Leave blank to keep current ID"
                        : "Enter Google app ID"
                    }
                    className={inputClass}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[11px] text-[#6B655A]">
                    Google secret pass (optional)
                  </label>
                  <input
                    type="password"
                    value={googleClientSecret}
                    onChange={(e) => setGoogleClientSecret(e.target.value)}
                    placeholder={
                      config.googleOauthConfigured
                        ? "•••••••••••• (leave blank to keep)"
                        : "••••••••••••"
                    }
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] text-[#6B655A]">
                  Return web address
                </label>
                <input
                  type="text"
                  value={googleRedirectUri}
                  onChange={(e) => setGoogleRedirectUri(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
          )}
        </section>

        {/* Bottom Save Row */}
        <footer className="flex items-center justify-between border-t border-[#DCD5C7] pt-6">
          <span className="text-xs text-[#6B655A]">
            Changes apply immediately after saving.
          </span>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-[7px] bg-[#1C1A17] px-4 py-2 text-xs font-medium text-[#FAF7F1] transition-colors hover:bg-[#33302A] disabled:opacity-50"
          >
            {savedBanner ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Saved
              </>
            ) : (
              <>
                <Save className="h-3.5 w-3.5" />
                {saving ? "Saving..." : "Save Settings"}
              </>
            )}
          </button>
        </footer>
      </form>
    </div>
  );
}
