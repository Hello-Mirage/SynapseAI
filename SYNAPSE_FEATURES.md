# Synapse AI — Complete Feature & Video Briefing Guide

## 1. Product Overview
Synapse AI is a local-first autonomous personal agent workspace built with Next.js 16, React 19, TypeScript, and a Rust/Tauri desktop companion (`synapse-inter`). Instead of scattering your life across disconnected inboxes, chat threads, calendars, and cloud notes, Synapse keeps structured memory privately on your own machine, runs 24/7 background automations, connects to your real tools, enforces an instant Emergency Kill Switch, and saves every completed automation with all of its generated assets into inspectable Modules.

## 2. Core Features

### A. Local MemRooms (Private Structured Memory)
- **Local-Only Storage**: All rooms and distilled memory shards are stored locally in `.synapse-data/memrooms.json` on the user's machine.
- **Automatic Distillation**: Incoming emails, calendar events, Telegram chats, MCP tool results, and agent actions are distilled into concise facts with subjects, objects, nouns, and time hints rather than keeping raw inbox clutter.
- **Context Decomposition & Routing**: When you ask a question, Synapse decomposes your prompt into sub-contexts (`decomposePromptContexts`), searches only matching rooms (`searchMemRooms`), and grounds its response in recalled shards.
- **MemRooms Explorer**: Visual workspace view to browse rooms, inspect shards, and verify what the agent knows locally.

### B. Iterative Autonomous Agent
- **Multi-Step Tool Loop (`src/lib/agent.ts`)**: Runs an iterative loop (`MAX_ITERATIONS = 4`) that recalls MemRooms context, invokes MCP tools, queries or creates Google Calendar events, dispatches approved PC skills to Synapse Inter, and saves action outcomes back into local MemRooms.
- **Flexible AI Providers (`src/lib/llm.ts`)**: Supports Gemini, OpenAI, local Ollama, and deterministic local synthesis fallback so core workflows still function even without paid API keys.

### C. 24/7 Autopilot & Live Activity Feed
- **Continuous Background Scheduler (`src/lib/autopilot.ts`)**: Polls Gmail, syncs Google Calendar into MemRooms, polls Telegram Bot updates (working on localhost without ngrok), and processes incoming webhooks.
- **24/7 Live Activity Feed**: Displays real-time entries showing both what Synapse is actively doing (`done`, `doing`) and what it is skipping or waiting on (`skipped`, `waiting`, `blocked`) with exact reasons.
- **Smart Bill Detection & Follow-Up Drafting**: Extracts vendor, invoice number, amount, and due date from incoming bills, validates invoice math (`validateBillMath`), drafts follow-up replies for human emails, and queues them for explicit approval before sending.

### D. Emergency Kill Switch (Website + Telegram + Backend)
- **Instant Global Halt (`src/lib/killswitch.ts`)**: Stops Autopilot (`enabled = false`, clears scheduler timer), blocks `runSynapseAgent`, blocks `processIncomingEvent` and `runAutopilotTick`, blocks Telegram autonomous handling, and rejects any queued or running Synapse Inter PC commands.
- **Website Controls**: Accessible from the persistent Sidebar footer on every tab and from the Autopilot header (`Emergency Kill Switch` / `Resume Agent`).
- **Telegram Controls**: Every event-start notice and approval request includes an inline `Kill Switch` button (`kill:agent:now`), alongside `/kill`, `/stop`, `/resume`, and `/status` commands.

### E. Synapse Studio (End-to-End Content & Declutter Pipeline)
- **Email Decluttering (`src/lib/studio.ts`)**: Separates important emails (exams, invoices, deadlines, personal messages) from promotional clutter/newsletters and distills important messages into local MemRooms.
- **Structured Notes (`notes.md`)**: Generates clean Markdown study and briefing notes from decluttered emails and recalled MemRooms shards.
- **Real PDF Generation (`briefing.pdf`)**: Builds a multi-page PDF 1.4 document locally with zero external dependencies.
- **Google NotebookLM Source Bundle (`notebooklm-source.md`)**: Prepares a NotebookLM-ready source pack (and syncs via MCP if a NotebookLM/Notebook MCP server is enabled), with a direct launch link to Google NotebookLM.
- **Explainer Video Generator (`explainer-video.html`)**: Creates an interactive multi-scene HTML5 Canvas explainer player with voiceover narration toggle and client-side `.webm` video recording export.

### F. Modules (Start-to-Finish Automation Archive)
- **Complete Run Snapshots (`src/lib/modules.ts`, `ModulesPanel.tsx`)**: Every full automation (Studio runs, Telegram workflows, Autopilot runs, Agent tasks) is saved as a single Module containing:
  - Trigger source and status (`completed`, `awaiting_approval`, `blocked`, `partial`)
  - Step-by-step execution timeline
  - All saved assets (`email_declutter`, `memroom_shard`, `note`, `pdf`, `notebooklm`, `video`, `bill`, `followup`, `calendar_event`, `pc_skill`, `mcp_call`, `report`)
  - Direct buttons to open/play generated PDFs, Notes, Explainer Videos, NotebookLM bundles, or export the full Module as Markdown.

### G. Connectors & Integrations
- **Gmail & Google Calendar OAuth (`src/lib/gmail.ts`, `src/lib/calendar.ts`, `ConnectorsPanel.tsx`)**: One-click Google Sign-In requesting `gmail.readonly`, `gmail.send`, `calendar.readonly`, and `calendar.events` in a single flow, plus an interactive 2-step onboarding wizard for self-hosters.
- **Telegram Approval & Control Bot (`src/lib/telegram.ts`, `src/lib/telegram-agent.ts`)**: Approve or reject bills and Gmail follow-up drafts from Telegram, chat with the agent remotely, or trigger the Kill Switch on the go.
- **WhatsApp & Webhook Bridges (`/api/autopilot/webhook`)**: Authenticated Bearer-token endpoint compatible with Meta WhatsApp Cloud API payloads, n8n, Discord, or custom bridges.
- **MCP Tools (`src/lib/mcp.ts`)**: Supports both HTTP and stdio Model Context Protocol servers with tool discovery and optional MemRooms ingestion.

### H. Synapse Inter (Rust / Tauri Desktop Companion)
- **Paired Desktop Control (`synapse-inter/`)**: Connects a local Windows/desktop companion to the workspace via pairing code (`/api/inter/*`).
- **Voice & PC Skills**: Captures voice commands (`/api/inter/transcribe`) and executes approved local PC skills (`open_app`, `run_shell`, `clipboard_write`, file tools).

### I. Security Guardrails & Sandbox Arena
- **Prompt Injection & Exfiltration Defense (`src/lib/security.ts`)**: Blocks secret/exfiltration attempts (such as fake CEO `.env` requests), flags invoice math mismatches before queuing payments, and validates calendar dates.
- **10-Scenario Sandbox Arena (`src/components/SandboxArena.tsx`)**: One-click live testing for Bill Emails, Follow-up Drafts, WhatsApp Cloud Webhooks, Security Traps, Agent Recall, Telegram Chat, the Big Studio Automation, 24/7 Autopilot Live Activity, and Emergency Kill Switch roundtrips.

## 3. Suggested Demo Video Flow (2-3 Minutes)
1. **The Problem (0:00 - 0:20)**: Raw emails, scattered notes, and cloud AI tools that either forget everything or take unsafe actions without oversight.
2. **Connectors & Local MemRooms (0:20 - 0:50)**: Show one-click Google OAuth (Gmail + Calendar), Telegram, and MemRooms storing distilled facts privately on disk.
3. **24/7 Autopilot & Security Guardrails (0:50 - 1:25)**: Run Sandbox scenarios showing bill detection, invoice math trap blocking, and the 24/7 Live Activity feed (what the agent is doing vs. skipping).
4. **Big Studio Automation -> Modules (1:25 - 2:00)**: Trigger the Studio pipeline to declutter emails, save to MemRooms, generate Notes + real PDF + NotebookLM bundle + Explainer Video, and open all assets inside Modules.
5. **Telegram Approvals & Emergency Kill Switch (2:00 - 2:30)**: Show an event-start notice arriving on Telegram with the inline Kill Switch button, trigger the Kill Switch from the Website or Telegram to halt everything instantly, then resume cleanly.
