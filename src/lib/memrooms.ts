import { callLLMJson, callLLMText } from "@/lib/llm";
import { getMemRoomsDb, saveMemRoomsDb } from "@/lib/store";
import {
  DecomposedContext,
  MatchedRoomInfo,
  MemRoom,
  MemRoomTrace,
  MemShard,
  ShardSource,
} from "@/types/synapse";

const STOPWORDS = new Set([
  "the",
  "a",
  "an",
  "and",
  "or",
  "but",
  "if",
  "then",
  "else",
  "when",
  "where",
  "what",
  "who",
  "whom",
  "whose",
  "which",
  "why",
  "how",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "have",
  "has",
  "had",
  "do",
  "does",
  "did",
  "will",
  "would",
  "should",
  "could",
  "can",
  "may",
  "might",
  "must",
  "to",
  "of",
  "in",
  "on",
  "at",
  "by",
  "for",
  "with",
  "about",
  "against",
  "between",
  "into",
  "through",
  "during",
  "before",
  "after",
  "above",
  "below",
  "from",
  "up",
  "down",
  "out",
  "off",
  "over",
  "under",
  "again",
  "further",
  "once",
  "here",
  "there",
  "all",
  "any",
  "both",
  "each",
  "few",
  "more",
  "most",
  "other",
  "some",
  "such",
  "no",
  "nor",
  "not",
  "only",
  "own",
  "same",
  "so",
  "than",
  "too",
  "very",
  "just",
  "my",
  "your",
  "his",
  "her",
  "its",
  "our",
  "their",
  "me",
  "you",
  "him",
  "them",
  "us",
  "i",
  "we",
  "they",
  "she",
  "he",
  "it",
  "this",
  "that",
  "these",
  "those",
  "please",
  "tell",
  "show",
  "find",
  "search",
  "remember",
  "email",
  "emails",
  "sent",
  "send",
  "got",
  "get",
  "re",
  "fwd",
]);

function slugifyRoom(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "general";
}

function humanizeRoom(slug: string): string {
  return slug
    .replace(/^people-/, "")
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function uniqueStrings(values: string[], max = 24): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const val of values) {
    const clean = val.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
    if (out.length >= max) break;
  }
  return out;
}

function extractTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9@#.\-\s]/g, " ")
    .split(/\s+/)
    .map((t) => t.replace(/^[.#-]+|[.#-]+$/g, ""))
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

function extractCapitalizedPhrases(text: string): string[] {
  const matches = text.match(/\b[A-Z][a-zA-Z0-9]{1,}(?:\s+[A-Z][a-zA-Z0-9]{1,}){0,2}\b/g);
  if (!matches) return [];
  return uniqueStrings(
    matches.filter((m) => !STOPWORDS.has(m.toLowerCase())),
    8
  );
}

function extractTimeAnchor(text: string, fallbackDate: string): string {
  const iso = text.match(/\b20\d{2}-\d{2}-\d{2}\b/);
  if (iso) return iso[0];

  const monthDay = text.match(
    /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:,?\s*20\d{2})?\b/i
  );
  if (monthDay) return monthDay[0];

  const quarter = text.match(/\bQ[1-4](?:\s*20\d{2})?\b/i);
  if (quarter) return quarter[0].toUpperCase();

  const relative = text.match(
    /\b(today|tomorrow|yesterday|next\s+\w+|this\s+\w+)\b/i
  );
  if (relative) return relative[0];

  return fallbackDate.slice(0, 10);
}

function inferRoomsFromText(text: string, from: string): string[] {
  const lower = `${from} ${text}`.toLowerCase();
  const rooms: string[] = [];

  const rules: [string, RegExp][] = [
    ["finance", /\b(invoice|payment|budget|stripe|wire|tax|receipt|bill|salary|bank|usd|\$)\b/],
    ["travel", /\b(flight|hotel|airport|boarding|booking|train|uber|trip|berlin|itinerary)\b/],
    ["engineering", /\b(api|deploy|build|server|bug|repo|github|pr|code|database|docker|nextjs|tauri)\b/],
    ["meetings", /\b(meeting|calendar|invite|zoom|call|agenda|sync|standup|schedule)\b/],
    ["security", /\b(otp|password|token|oauth|auth|login|security|2fa|verification)\b/],
    ["orders", /\b(order|shipping|package|delivered|tracking|amazon|purchase)\b/],
  ];

  for (const [slug, pattern] of rules) {
    if (pattern.test(lower)) rooms.push(slug);
  }

  const senderMatch = from.match(/^"?([^"<@]+)"?\s*</) || from.match(/^([^@]+)@/);
  if (senderMatch?.[1]) {
    const senderSlug = slugifyRoom(senderMatch[1]);
    if (senderSlug && senderSlug !== "noreply" && senderSlug !== "no-reply") {
      rooms.push(`people-${senderSlug}`);
    }
  }

  if (rooms.length === 0) {
    rooms.push("general");
  }

  return uniqueStrings(rooms, 4);
}

interface DistilledDraft {
  rooms: string[];
  subjects: string[];
  objects: string[];
  nouns: string[];
  timeAnchor: string;
  tie: string;
  fact: string;
}

function fallbackDistillEmail(params: {
  from: string;
  subject: string;
  body: string;
  receivedAt: string;
}): DistilledDraft[] {
  const combined = `${params.subject}\n${params.body}`;
  const rooms = inferRoomsFromText(combined, params.from);
  const entities = extractCapitalizedPhrases(`${params.from} ${params.subject} ${params.body}`);
  const tokens = uniqueStrings(extractTokens(combined), 10);
  const timeAnchor = extractTimeAnchor(combined, params.receivedAt);

  const objectMatches = combined.match(
    /(?:#\d+|Invoice\s*#?\d+|Flight\s+[A-Z0-9]+|PR\s*#?\d+|\$[0-9,.]+)/gi
  );

  const firstSentence =
    params.body
      .replace(/\s+/g, " ")
      .trim()
      .split(/(?<=[.!?])\s+/)[0]
      ?.slice(0, 180) || params.subject;

  return [
    {
      rooms,
      subjects: entities.slice(0, 4).length > 0 ? entities.slice(0, 4) : [params.from || "Sender"],
      objects: uniqueStrings([...(objectMatches ?? []), params.subject], 4),
      nouns: tokens.slice(0, 7),
      timeAnchor,
      tie: `${params.from.split("<")[0].trim() || "Contact"} -> ${params.subject} (${timeAnchor})`,
      fact: firstSentence,
    },
  ];
}

export async function distillEmailToMemRooms(input: {
  channel: ShardSource["channel"];
  externalId?: string;
  from: string;
  subject: string;
  body: string;
  receivedAt: string;
}): Promise<{ createdShards: MemShard[]; touchedRooms: MemRoom[]; providerUsed: string }> {
  const db = await getMemRoomsDb();
  if (input.externalId && db.ingestedIds.includes(input.externalId)) {
    return { createdShards: [], touchedRooms: [], providerUsed: "skipped-duplicate" };
  }

  const existingRoomsList = db.rooms.map((r) => r.id).join(", ");
  const systemPrompt = [
    "You are the Synapse MemRooms Distiller.",
    "NEVER store or copy the full email. Dissect the email into 1 to 3 compact, searchable memory shards.",
    "Break context into short words: mostly nouns, time/tie of the event, objects, and subjects.",
    "Reuse existing room slugs when appropriate, or create clear lowercase slugs (e.g. 'finance', 'travel', 'engineering', 'people-alex').",
    `Existing rooms: [${existingRoomsList || "none yet"}]`,
    "Return strict JSON matching:",
    `{
  "shards": [
    {
      "rooms": ["room-slug-1", "room-slug-2"],
      "subjects": ["Person or Org"],
      "objects": ["Invoice #123", "Project Alpha"],
      "nouns": ["short", "noun", "keywords"],
      "timeAnchor": "YYYY-MM-DD or short time phrase",
      "tie": "Short subject-action-object-time tie",
      "fact": "1 concise factual sentence"
    }
  ]
}`,
  ].join("\n");

  const userPrompt = [
    `From: ${input.from}`,
    `Subject: ${input.subject}`,
    `Date: ${input.receivedAt}`,
    `Body:\n${input.body.slice(0, 4000)}`,
  ].join("\n");

  const llmRes = await callLLMJson<{ shards?: DistilledDraft[] }>(
    systemPrompt,
    userPrompt
  );

  const drafts =
    llmRes?.data?.shards && Array.isArray(llmRes.data.shards) && llmRes.data.shards.length > 0
      ? llmRes.data.shards
      : fallbackDistillEmail(input);

  const providerUsed = llmRes?.providerUsed ?? "local-nlp";
  const now = new Date().toISOString();
  const createdShards: MemShard[] = [];
  const touchedRoomMap = new Map<string, MemRoom>();

  for (const draft of drafts.slice(0, 3)) {
    const roomIds = uniqueStrings(
      (draft.rooms?.length ? draft.rooms : ["general"]).map(slugifyRoom),
      4
    );
    const subjects = uniqueStrings(draft.subjects ?? [], 6);
    const objects = uniqueStrings(draft.objects ?? [], 6);
    const nouns = uniqueStrings(
      (draft.nouns ?? []).flatMap((n) => extractTokens(n)),
      10
    );
    const timeAnchor = (draft.timeAnchor || input.receivedAt.slice(0, 10)).trim();

    const shard: MemShard = {
      id: `shard-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      roomIds,
      subjects,
      objects,
      nouns,
      timeAnchor,
      tie: (draft.tie || input.subject || "Email context").trim(),
      fact: (draft.fact || input.subject || "").trim(),
      source: {
        channel: input.channel,
        externalId: input.externalId,
        from: input.from,
        subject: input.subject,
        receivedAt: input.receivedAt,
      },
      createdAt: now,
    };

    db.shards.unshift(shard);
    createdShards.push(shard);

    const shardKeywords = uniqueStrings(
      [
        ...subjects.flatMap(extractTokens),
        ...objects.flatMap(extractTokens),
        ...nouns,
        ...extractTokens(timeAnchor),
      ],
      20
    );

    for (const roomId of roomIds) {
      let room = db.rooms.find((r) => r.id === roomId);
      const siblingRooms = roomIds.filter((id) => id !== roomId);

      if (!room) {
        room = {
          id: roomId,
          name: humanizeRoom(roomId),
          description: `Memory room for ${humanizeRoom(roomId)} contexts`,
          keywords: [],
          shardIds: [],
          linkedRoomIds: [],
          updatedAt: now,
        };
        db.rooms.push(room);
      }

      room.shardIds = uniqueStrings([shard.id, ...room.shardIds], 200);
      room.keywords = uniqueStrings([...shardKeywords, ...room.keywords], 60);
      room.linkedRoomIds = uniqueStrings(
        [...room.linkedRoomIds, ...siblingRooms],
        20
      );
      room.updatedAt = now;
      touchedRoomMap.set(room.id, room);
    }
  }

  if (input.externalId) {
    db.ingestedIds = uniqueStrings([input.externalId, ...db.ingestedIds], 1000);
  }

  await saveMemRoomsDb(db);

  return {
    createdShards,
    touchedRooms: Array.from(touchedRoomMap.values()),
    providerUsed,
  };
}

function fallbackDecomposePrompt(
  prompt: string,
  rooms: MemRoom[]
): DecomposedContext[] {
  const parts = prompt
    .split(/\b(?:and|also|plus)\b|[?;]+/i)
    .map((p) => p.trim())
    .filter((p) => p.length > 2);

  const chunks = parts.length > 0 ? parts : [prompt];

  return chunks.slice(0, 4).map((chunk) => {
    const tokens = extractTokens(chunk);
    const subjects = extractCapitalizedPhrases(chunk);
    const timeHints = chunk.match(
      /\b(20\d{2}-\d{2}-\d{2}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|q[1-4]|today|tomorrow|yesterday|when|deadline|due)\b/gi
    ) ?? [];

    const roomHints = rooms
      .filter((r) => {
        const hay = `${r.id} ${r.name} ${r.keywords.join(" ")}`.toLowerCase();
        return tokens.some((t) => hay.includes(t));
      })
      .map((r) => r.id);

    return {
      label: chunk.slice(0, 60),
      subjects,
      objects: tokens.slice(0, 4),
      nouns: tokens,
      timeHints: uniqueStrings(timeHints, 4),
      roomHints: uniqueStrings(roomHints, 4),
    };
  });
}

async function decomposePromptContexts(
  prompt: string,
  rooms: MemRoom[]
): Promise<{ contexts: DecomposedContext[]; providerUsed: string }> {
  const directory = rooms.map((r) => ({
    id: r.id,
    name: r.name,
    keywords: r.keywords.slice(0, 12),
  }));

  const systemPrompt = [
    "You are the Synapse Prompt Context Decomposer.",
    "Do NOT answer the question. Break the user prompt down into distinct sub-contexts, then turn each context into short searchable words (subjects, objects, nouns, timeHints, and matching roomHints from the room directory).",
    `Room directory: ${JSON.stringify(directory)}`,
    "Return strict JSON:",
    `{
  "contexts": [
    {
      "label": "short context summary",
      "subjects": ["names or orgs"],
      "objects": ["artifacts or topics"],
      "nouns": ["short searchable nouns"],
      "timeHints": ["dates or time cues"],
      "roomHints": ["candidate-room-id"]
    }
  ]
}`,
  ].join("\n");

  const llmRes = await callLLMJson<{ contexts?: DecomposedContext[] }>(
    systemPrompt,
    prompt
  );

  if (
    llmRes?.data?.contexts &&
    Array.isArray(llmRes.data.contexts) &&
    llmRes.data.contexts.length > 0
  ) {
    return { contexts: llmRes.data.contexts, providerUsed: llmRes.providerUsed };
  }

  return {
    contexts: fallbackDecomposePrompt(prompt, rooms),
    providerUsed: "local-nlp",
  };
}

function tokenMatches(haystackToken: string, queryToken: string): boolean {
  if (haystackToken === queryToken) return true;
  if (queryToken.length >= 3 && haystackToken.includes(queryToken)) return true;
  if (haystackToken.length >= 3 && queryToken.includes(haystackToken)) return true;
  return false;
}

function searchMemRooms(
  contexts: DecomposedContext[],
  rooms: MemRoom[],
  shards: MemShard[]
): {
  searchableTokens: string[];
  matchedRooms: MatchedRoomInfo[];
  recalledShards: MemShard[];
} {
  const searchableTokens = uniqueStrings(
    contexts.flatMap((c) => [
      ...c.subjects.flatMap(extractTokens),
      ...c.objects.flatMap(extractTokens),
      ...c.nouns.flatMap(extractTokens),
      ...c.timeHints.flatMap(extractTokens),
    ]),
    24
  );

  const hintedRooms = new Set(
    contexts.flatMap((c) => c.roomHints.map(slugifyRoom))
  );

  const scoredRooms: MatchedRoomInfo[] = rooms
    .map((room) => {
      const roomTokens = uniqueStrings(
        [...extractTokens(room.id), ...extractTokens(room.name), ...room.keywords],
        60
      );
      const matched = new Set<string>();
      let score = 0;

      if (hintedRooms.has(room.id)) {
        score += 3;
        matched.add(`room:${room.id}`);
      }

      for (const qt of searchableTokens) {
        if (roomTokens.some((rt) => tokenMatches(rt, qt))) {
          score += 2;
          matched.add(qt);
        }
      }

      return {
        id: room.id,
        name: room.name,
        score,
        matchedTokens: Array.from(matched),
      };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);

  const matchedRoomIds = new Set(scoredRooms.map((r) => r.id));

  // Score only shards that live inside the matched MemRooms
  const candidateShards = shards.filter((s) =>
    s.roomIds.some((id) => matchedRoomIds.has(id))
  );

  const scoredShards = candidateShards
    .map((shard) => {
      const shardTokens = uniqueStrings(
        [
          ...shard.subjects.flatMap(extractTokens),
          ...shard.objects.flatMap(extractTokens),
          ...shard.nouns,
          ...extractTokens(shard.timeAnchor),
          ...extractTokens(shard.tie),
        ],
        40
      );

      let score = 0;
      for (const qt of searchableTokens) {
        if (shardTokens.some((st) => tokenMatches(st, qt))) {
          score += 2;
        }
      }
      // Slight bonus for shards spanning multiple matched rooms
      const roomHits = shard.roomIds.filter((id) => matchedRoomIds.has(id)).length;
      score += roomHits;

      return { shard, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map((item) => item.shard);

  return {
    searchableTokens,
    matchedRooms: scoredRooms,
    recalledShards: scoredShards,
  };
}

function buildLocalAgentReply(
  prompt: string,
  trace: Omit<MemRoomTrace, "providerUsed">
): string {
  if (trace.recalledShards.length === 0) {
    return [
      `I broke your prompt into **${trace.decomposedContexts.length} context(s)** (${
        trace.searchableTokens.join(", ") || "no specific entities"
      }), but no matching shards were found inside your current MemRooms.`,
      "",
      "Try ingesting an email in **MemRooms Explorer** or connecting **Gmail** in **Connectors** so Synapse can populate the relevant rooms.",
    ].join("\n");
  }

  const roomList = trace.matchedRooms
    .map((r) => `**${r.name}** (\`${r.id}\`)`)
    .join(" + ");

  const lines = [
    `I decomposed your prompt and routed across ${roomList}:`,
    "",
    ...trace.recalledShards.map(
      (shard) =>
        `- **[${shard.roomIds.join(", ")}]** ${shard.fact} *(Tie: ${shard.tie} · Time: ${shard.timeAnchor})*`
    ),
    "",
    `_Query handled by Synapse local multi-room synthesizer. Configure Gemini, OpenAI, or Ollama in **Settings** for full conversational reasoning over these recalled shards._`,
  ];

  void prompt;
  return lines.join("\n");
}

export async function runSynapseAgent(
  prompt: string,
  history: { role: "user" | "assistant"; content: string }[] = []
): Promise<{ reply: string; trace: MemRoomTrace }> {
  const db = await getMemRoomsDb();

  // Pass 1: Prompt -> Context Decomposition -> Searchable Tokens
  const decomp = await decomposePromptContexts(prompt, db.rooms);

  // MemRooms Lookup across multiple rooms together
  const routing = searchMemRooms(decomp.contexts, db.rooms, db.shards);

  if (routing.recalledShards.length === 0) {
    const trace: MemRoomTrace = {
      decomposedContexts: decomp.contexts,
      searchableTokens: routing.searchableTokens,
      matchedRooms: routing.matchedRooms,
      recalledShards: [],
      providerUsed: decomp.providerUsed,
    };
    return {
      reply: buildLocalAgentReply(prompt, trace),
      trace,
    };
  }

  // Pass 2: Answer synthesis grounded strictly in recalled MemRooms shards
  const memoryPayload = routing.recalledShards.map((s) => ({
    rooms: s.roomIds,
    subjects: s.subjects,
    objects: s.objects,
    nouns: s.nouns,
    timeAnchor: s.timeAnchor,
    tie: s.tie,
    fact: s.fact,
    source: {
      channel: s.source.channel,
      from: s.source.from,
      subject: s.source.subject,
    },
  }));

  const systemPrompt = [
    "You are Synapse, a personal automation agent backed by MemRooms memory.",
    "You have received distilled memory shards recalled from multiple MemRooms matching the user's decomposed contexts.",
    "Answer concisely and accurately using these recalled shards, and mention which MemRoom(s) or time anchors support each detail.",
    `Matched MemRooms: ${routing.matchedRooms.map((r) => `${r.name} (${r.id})`).join(", ")}`,
    `Recalled Shards:\n${JSON.stringify(memoryPayload, null, 2)}`,
  ].join("\n\n");

  const recentHistory = history
    .slice(-6)
    .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
    .join("\n");

  const userPrompt = recentHistory
    ? `Recent conversation:\n${recentHistory}\n\nUser question: ${prompt}`
    : prompt;

  const llmReply = await callLLMText(systemPrompt, userPrompt);

  const trace: MemRoomTrace = {
    decomposedContexts: decomp.contexts,
    searchableTokens: routing.searchableTokens,
    matchedRooms: routing.matchedRooms,
    recalledShards: routing.recalledShards,
    providerUsed: llmReply?.providerUsed ?? decomp.providerUsed,
  };

  return {
    reply: llmReply?.text ?? buildLocalAgentReply(prompt, trace),
    trace,
  };
}
