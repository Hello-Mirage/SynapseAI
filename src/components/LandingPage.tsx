"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { SynapseLogo } from "@/components/SynapseLogo";

const SOURCES = [
  { label: "Gmail & Mail", y: 42 },
  { label: "Google Calendar", y: 96 },
  { label: "Discord & Slack", y: 150 },
  { label: "Notion & MCP", y: 204 },
  { label: "Voice Hotkey", y: 258 },
];

const OUTPUTS = [
  { label: "MemRooms", sub: "Nouns, ties & dates", y: 74 },
  { label: "Autopilot", sub: "Calendar & MCP actions", y: 150 },
  { label: "Synapse Inter", sub: "PC skills & voice", y: 226 },
];

const FLOW_STAGES = [
  {
    step: "01",
    eyebrow: "Trigger",
    title: "Something arrives — mail, webhook, or your voice.",
    description:
      "Autopilot watches connected Gmail and Calendar, accepts webhooks from WhatsApp (Mautrix), Telegram, or Discord, and listens whenever you press Ctrl+Shift+Space on your PC.",
    chips: ["Gmail Poll", "Webhook Intake", "Global Hotkey"],
  },
  {
    step: "02",
    eyebrow: "MemRooms",
    title: "Context is dissected into rooms, never dumped into files.",
    description:
      "Instead of storing raw email blobs, Synapse extracts short words — subjects, objects, nouns, time anchors, and ties — routing them across linked rooms like finance, travel, or people-sarah.",
    chips: ["subjects", "objects", "nouns", "timeAnchor", "tie"],
  },
  {
    step: "03",
    eyebrow: "Autopilot",
    title: "Meetings book to Calendar and MCP tools update themselves.",
    description:
      "When an incoming message mentions a call, flight, or deadline, Synapse schedules it onto Google Calendar and can invoke enabled MCP tools in Notion, Todoist, Linear, or Slack.",
    chips: ["Google Calendar", "Notion MCP", "Todoist", "Linear"],
  },
  {
    step: "04",
    eyebrow: "Multi-Room Recall & PC",
    title: "Ask once — pull multiple rooms together or act on your PC.",
    description:
      "Your prompt is decomposed into searchable contexts first, routed across multiple MemRooms together, and optionally dispatched to your paired Synapse Inter desktop app.",
    chips: ["Prompt Decomposer", "Multi-Room Recall", "Computer Use"],
  },
];

const INTEGRATIONS = [
  {
    group: "Google (Optional)",
    title: "Gmail & Google Calendar",
    detail:
      "One-click Sign in with Google. Distill inbox threads into MemRooms, sync upcoming meetings, and auto-create calendar events from emails.",
  },
  {
    group: "22+ Presets · Universal MCP",
    title: "Notion, Obsidian, Jira, Todoist & more",
    detail:
      "Connect local stdio (npx / uvx) or remote OAuth 2.1 HTTP/SSE MCP servers — including Discord, Slack, GitHub, Asana, Linear, Airtable, Supabase, Figma, and Stripe.",
  },
  {
    group: "Desktop Companion · Tauri + Rust",
    title: "Synapse Inter (PC Client)",
    detail:
      "Connection-gated Computer Use skills (screen capture, mouse, keyboard, clipboard, apps) plus a silence-chunked voice listener that stops when you press Enter.",
  },
];

export function LandingPage() {
  const [scrollProgress, setScrollProgress] = useState(0);
  const [flowProgress, setFlowProgress] = useState(0);
  const [heroMounted, setHeroMounted] = useState(false);
  const [visibleSteps, setVisibleSteps] = useState<boolean[]>([
    true,
    false,
    false,
    false,
  ]);
  const [cardsVisible, setCardsVisible] = useState(false);

  const flowRef = useRef<HTMLDivElement>(null);
  const stepRefs = useRef<(HTMLDivElement | null)[]>([]);
  const cardsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setHeroMounted(true), 80);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    let raf = 0;

    const updateOnScroll = () => {
      raf = 0;
      const doc = document.documentElement;
      const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
      setScrollProgress(Math.min(1, Math.max(0, window.scrollY / maxScroll)));

      if (flowRef.current) {
        const rect = flowRef.current.getBoundingClientRect();
        const vh = window.innerHeight;
        const start = vh * 0.72;
        const total = rect.height + vh * 0.25;
        const raw = (start - rect.top) / Math.max(1, total);
        setFlowProgress(Math.min(1, Math.max(0, raw)));
      }
    };

    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(updateOnScroll);
    };

    updateOnScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const idxAttr = entry.target.getAttribute("data-step-idx");
          if (idxAttr !== null) {
            const idx = Number(idxAttr);
            setVisibleSteps((prev) =>
              prev[idx] ? prev : prev.map((v, i) => (i === idx ? true : v))
            );
          }
          if (entry.target === cardsRef.current) {
            setCardsVisible(true);
          }
        }
      },
      { threshold: 0.22 }
    );

    for (const el of stepRefs.current) {
      if (el) observer.observe(el);
    }
    if (cardsRef.current) observer.observe(cardsRef.current);

    return () => observer.disconnect();
  }, []);

  const spineLength = 760;
  const spineDashOffset = spineLength * (1 - flowProgress);

  return (
    <div className="min-h-screen bg-paper text-ink">
      {/* Top Scroll Progress Line */}
      <div className="fixed inset-x-0 top-0 z-50 h-[2px] bg-line/60">
        <div
          className="h-full bg-ink transition-[width] duration-75 ease-out"
          style={{ width: `${Math.round(scrollProgress * 100)}%` }}
        />
      </div>

      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-line bg-paper/90 backdrop-blur-xs">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 hover:opacity-85"
          >
            <SynapseLogo className="h-7 w-7 shrink-0" />
            <span className="wordmark text-sm">Synapse</span>
          </Link>

          <nav className="hidden items-center gap-7 text-xs text-quiet sm:flex">
            <a href="#how-it-goes" className="hover:text-ink">
              How it goes
            </a>
            <a href="#memrooms-flow" className="hover:text-ink">
              MemRooms
            </a>
            <a href="#connectors" className="hover:text-ink">
              Connectors
            </a>
            <Link href="/workspace?view=inter" className="hover:text-ink">
              Synapse Inter
            </Link>
          </nav>

          <Link href="/workspace" className="btn px-3.5 py-2 text-xs">
            Open Workspace
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </header>

      {/* Hero + Animated Connector Constellation */}
      <section className="mx-auto max-w-5xl px-6 pb-16 pt-16 sm:pt-24">
        <div className="max-w-2xl">
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-quiet">
            Built for Students · Complete Life Management · Autonomous OS
          </p>
          <h1 className="mt-4 font-serif text-4xl leading-[1.08] tracking-tight text-ink sm:text-6xl">
            Student life management that runs itself — timetable, memory, mail,
            and your PC.
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-quiet">
            Built specifically for students as a complete life management tool.
            When a class test, email, WhatsApp message, or study note arrives,
            Synapse remembers it in MemRooms, builds and auto-adjusts your
            timetable, manages bills and email follow-ups with Telegram
            approval, and executes tasks on your desktop autonomously.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link href="/workspace" className="btn">
              Open Synapse Workspace
              <ArrowRight className="h-4 w-4" />
            </Link>
            <a href="#how-it-goes" className="btn-quiet px-2 py-1 text-sm">
              Watch how things flow ↓
            </a>
          </div>
        </div>

        {/* Animated SVG Connector Lines Diagram */}
        <div className="mt-14 overflow-hidden rounded-[10px] border border-line bg-card p-5 sm:p-7">
          <div className="mb-3 flex items-center justify-between text-[11px] uppercase tracking-[0.14em] text-quiet">
            <span>Live Signal Architecture</span>
            <span>Triggers → Synapse Core → Memory &amp; Action</span>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox="0 0 880 300"
              className="h-auto w-full min-w-[640px]"
              aria-label="Animated connector diagram showing sources flowing into Synapse and out to MemRooms, Autopilot, and Synapse Inter"
            >
              {/* Left curved connectors: Sources -> Center Hub (440, 150) */}
              {SOURCES.map((src, idx) => {
                const pathD = `M 175 ${src.y} C 290 ${src.y}, 310 150, 392 150`;
                const delay = `${idx * 140}ms`;
                return (
                  <g key={src.label}>
                    <path
                      d={pathD}
                      fill="none"
                      stroke="#DCD5C7"
                      strokeWidth="1.5"
                    />
                    <path
                      d={pathD}
                      fill="none"
                      stroke="#1C1A17"
                      strokeWidth="1.5"
                      strokeDasharray="360"
                      strokeDashoffset={heroMounted ? 0 : 360}
                      style={{
                        transition: `stroke-dashoffset 950ms cubic-bezier(0.22,1,0.36,1) ${delay}`,
                      }}
                    />
                    {heroMounted && (
                      <path
                        d={pathD}
                        fill="none"
                        stroke="#1C1A17"
                        strokeWidth="2"
                        strokeOpacity="0.45"
                        className="animate-flow-dash"
                      />
                    )}
                    <rect
                      x="12"
                      y={src.y - 18}
                      width="163"
                      height="36"
                      rx="6"
                      fill="#F2EEE6"
                      stroke="#DCD5C7"
                    />
                    <text
                      x="93"
                      y={src.y + 4}
                      textAnchor="middle"
                      fill="#1C1A17"
                      fontSize="12"
                      fontWeight="500"
                    >
                      {src.label}
                    </text>
                    <circle cx="175" cy={src.y} r="3.5" fill="#1C1A17" />
                  </g>
                );
              })}

              {/* Center Hub: Synapse */}
              <g>
                <rect
                  x="392"
                  y="108"
                  width="116"
                  height="84"
                  rx="10"
                  fill="#1C1A17"
                />
                <text
                  x="450"
                  y="146"
                  textAnchor="middle"
                  fill="#FAF7F1"
                  fontSize="13"
                  fontWeight="600"
                  letterSpacing="3"
                >
                  SYNAPSE
                </text>
                <text
                  x="450"
                  y="166"
                  textAnchor="middle"
                  fill="#DCD5C7"
                  fontSize="10"
                >
                  Distill · Route · Act
                </text>
              </g>

              {/* Right curved connectors: Center Hub (508, 150) -> Outputs */}
              {OUTPUTS.map((out, idx) => {
                const pathD = `M 508 150 C 590 150, 610 ${out.y}, 688 ${out.y}`;
                const delay = `${550 + idx * 160}ms`;
                return (
                  <g key={out.label}>
                    <path
                      d={pathD}
                      fill="none"
                      stroke="#DCD5C7"
                      strokeWidth="1.5"
                    />
                    <path
                      d={pathD}
                      fill="none"
                      stroke="#1C1A17"
                      strokeWidth="1.5"
                      strokeDasharray="320"
                      strokeDashoffset={heroMounted ? 0 : 320}
                      style={{
                        transition: `stroke-dashoffset 950ms cubic-bezier(0.22,1,0.36,1) ${delay}`,
                      }}
                    />
                    {heroMounted && (
                      <path
                        d={pathD}
                        fill="none"
                        stroke="#1C1A17"
                        strokeWidth="2"
                        strokeOpacity="0.45"
                        className="animate-flow-dash"
                      />
                    )}
                    <rect
                      x="688"
                      y={out.y - 24}
                      width="180"
                      height="48"
                      rx="6"
                      fill="#F2EEE6"
                      stroke="#1C1A17"
                    />
                    <text
                      x="778"
                      y={out.y - 3}
                      textAnchor="middle"
                      fill="#1C1A17"
                      fontSize="12"
                      fontWeight="600"
                    >
                      {out.label}
                    </text>
                    <text
                      x="778"
                      y={out.y + 13}
                      textAnchor="middle"
                      fill="#6B655A"
                      fontSize="10"
                    >
                      {out.sub}
                    </text>
                    <circle cx="688" cy={out.y} r="3.5" fill="#1C1A17" />
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      </section>

      {/* Scroll-Driven "How Things Go" Flow Section */}
      <section
        id="how-it-goes"
        className="border-t border-line bg-card/50 py-20"
      >
        <div className="mx-auto max-w-5xl px-6">
          <div className="max-w-xl">
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-quiet">
              How Things Go
            </p>
            <h2 className="mt-2 font-serif text-3xl text-ink sm:text-4xl">
              From raw signal to memory, calendar, and action.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-quiet">
              Scroll to trace the exact path Synapse takes every time a new
              email, webhook, or voice command arrives.
            </p>
          </div>

          <div ref={flowRef} className="relative mt-14 pl-10 sm:pl-16">
            {/* Scroll-drawn vertical SVG spine */}
            <svg
              className="pointer-events-none absolute left-3 top-2 h-[calc(100%-16px)] w-6 sm:left-6"
              viewBox="0 0 24 760"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <line
                x1="12"
                y1="0"
                x2="12"
                y2="760"
                stroke="#DCD5C7"
                strokeWidth="2"
              />
              <line
                x1="12"
                y1="0"
                x2="12"
                y2="760"
                stroke="#1C1A17"
                strokeWidth="2.5"
                strokeDasharray={spineLength}
                strokeDashoffset={spineDashOffset}
              />
            </svg>

            <div className="space-y-10">
              {FLOW_STAGES.map((stage, idx) => {
                const active = visibleSteps[idx];
                const reached = flowProgress >= idx * 0.24;
                return (
                  <div
                    key={stage.step}
                    ref={(el) => {
                      stepRefs.current[idx] = el;
                    }}
                    data-step-idx={idx}
                    className={`relative transition-all duration-700 ease-out ${
                      active
                        ? "translate-y-0 opacity-100"
                        : "translate-y-6 opacity-0"
                    }`}
                  >
                    {/* Animated horizontal connector branch from spine to card */}
                    <span
                      className={`absolute -left-7 top-7 h-[1.5px] bg-ink transition-all duration-500 sm:-left-10 ${
                        reached ? "w-7 sm:w-10" : "w-0"
                      }`}
                    />
                    <span
                      className={`absolute -left-[34px] top-[22px] h-3 w-3 rounded-full border-2 transition-colors duration-300 sm:-left-[46px] ${
                        reached
                          ? "border-ink bg-ink"
                          : "border-line bg-paper"
                      }`}
                    />

                    <div className="card p-6 sm:p-7">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-quiet">
                          {stage.step} · {stage.eyebrow}
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {stage.chips.map((chip) => (
                            <span
                              key={chip}
                              className="rounded-[5px] border border-line bg-paper px-2 py-0.5 font-mono text-[10px] text-ink"
                            >
                              {chip}
                            </span>
                          ))}
                        </div>
                      </div>
                      <h3 className="mt-2 font-serif text-2xl text-ink">
                        {stage.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-quiet">
                        {stage.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* MemRooms Visual Dissection Example */}
      <section id="memrooms-flow" className="border-t border-line py-20">
        <div className="mx-auto max-w-5xl px-6">
          <div className="max-w-xl">
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-quiet">
              MemRooms Architecture
            </p>
            <h2 className="mt-2 font-serif text-3xl text-ink sm:text-4xl">
              One email becomes linked, searchable rooms.
            </h2>
          </div>

          <div className="mt-10 grid items-center gap-6 lg:grid-cols-[1fr_90px_1.1fr]">
            <div className="card p-5">
              <div className="text-[11px] uppercase tracking-[0.12em] text-quiet">
                Incoming Email
              </div>
              <div className="mt-2 text-sm font-medium text-ink">
                Re: Q4 Cloud Budget &amp; Invoice #4821
              </div>
              <p className="mt-2 text-xs leading-relaxed text-quiet">
                &ldquo;Sarah Chen confirmed Q4 Cloud Budget approval and flagged
                Stripe Invoice #4821 ($2,400) due December 1, 2026.&rdquo;
              </p>
            </div>

            {/* Animated SVG split lines */}
            <div className="hidden lg:block">
              <svg viewBox="0 0 90 180" className="h-44 w-full">
                {[30, 90, 150].map((y, i) => (
                  <path
                    key={y}
                    d={`M 0 90 C 45 90, 45 ${y}, 90 ${y}`}
                    fill="none"
                    stroke="#1C1A17"
                    strokeWidth="1.5"
                    className="animate-flow-dash"
                    style={{ animationDelay: `${i * 200}ms` }}
                  />
                ))}
              </svg>
            </div>

            <div className="space-y-3">
              <div className="card flex items-center justify-between px-4 py-3">
                <div>
                  <div className="font-mono text-xs font-medium text-ink">
                    room:finance
                  </div>
                  <div className="text-xs text-quiet">
                    Invoice #4821 · Stripe · budget · 2026-12-01
                  </div>
                </div>
                <span className="text-[11px] text-quiet">Linked</span>
              </div>
              <div className="card flex items-center justify-between px-4 py-3">
                <div>
                  <div className="font-mono text-xs font-medium text-ink">
                    room:people-sarah
                  </div>
                  <div className="text-xs text-quiet">
                    Sarah Chen · approval · Q4 Cloud Budget
                  </div>
                </div>
                <span className="text-[11px] text-quiet">Linked</span>
              </div>
              <div className="card flex items-center justify-between px-4 py-3">
                <div>
                  <div className="font-mono text-xs font-medium text-ink">
                    Google Calendar
                  </div>
                  <div className="text-xs text-quiet">
                    Deadline added · Dec 1, 2026
                  </div>
                </div>
                <span className="text-[11px] text-quiet">Autopilot</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Connectors & Desktop Grid */}
      <section
        id="connectors"
        className="border-t border-line bg-card/50 py-20"
      >
        <div className="mx-auto max-w-5xl px-6">
          <div className="max-w-xl">
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-quiet">
              Connected Ecosystem
            </p>
            <h2 className="mt-2 font-serif text-3xl text-ink sm:text-4xl">
              Plug in what you use. Everything else stays optional.
            </h2>
          </div>

          <div
            ref={cardsRef}
            className="mt-10 grid gap-5 md:grid-cols-3"
          >
            {INTEGRATIONS.map((item, idx) => (
              <div
                key={item.title}
                className={`card flex flex-col justify-between p-6 transition-all duration-700 ease-out ${
                  cardsVisible
                    ? "translate-y-0 opacity-100"
                    : "translate-y-6 opacity-0"
                }`}
                style={{ transitionDelay: `${idx * 120}ms` }}
              >
                <div>
                  <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-quiet">
                    {item.group}
                  </div>
                  <h3 className="mt-2 font-serif text-xl text-ink">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-quiet">
                    {item.detail}
                  </p>
                </div>
                <div className="mt-5 pt-3">
                  <Link
                    href="/workspace?view=connectors"
                    className="btn-quiet text-xs"
                  >
                    Configure in Workspace
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer CTA */}
      <footer className="border-t border-line py-16">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-6 px-6">
          <div>
            <h2 className="font-serif text-2xl text-ink">
              One quiet place for your mail, memory, calendar, and machine.
            </h2>
            <p className="mt-1 text-sm text-quiet">
              Local-first storage in <code>.synapse-data/</code> with optional
              cloud AI &amp; OAuth connectors.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/workspace" className="btn">
              Open Workspace
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/workspace?view=autopilot"
              className="rounded-[6px] border border-line bg-card px-4 py-2 text-xs font-medium text-ink hover:bg-[#EBE5D9]/60"
            >
              Open Autopilot
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
