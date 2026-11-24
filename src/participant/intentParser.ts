/**
 * Personal intent agent (research paper §6.1, whitepaper v0.1 §4.1): turns natural language into a
 * structured, expiring intent draft that the participant reviews before anything is stored.
 * The parser never decides or publishes; it only proposes field values.
 */
import { z } from "zod";
import { GUILD_MODES, type GuildMode } from "@allora-global/shared/domain";
import type { IntentDraftDto } from "@allora-global/shared/contracts";
import { cityInText, findCity, type City } from "../places/cities";

export interface ParserCatalog {
  roles: Array<{ slug: string; name: string; modes: GuildMode[] }>;
  templates: Array<{ slug: string; title: string; mode: GuildMode }>;
}

export interface ParseRequest {
  text: string;
  /** Minutes to add to UTC to obtain the participant's local time (e.g. −240 for UTC−4). */
  timezoneOffsetMinutes: number;
  now: Date;
  catalog: ParserCatalog;
  /** The member's own state, so "in Springfield" means the one near them. */
  preferState: string | null;
}

const MAX_RADIUS_KM = 50;
const KM_PER_MILE = 1.609344;

const draftPlace = (city: City): NonNullable<IntentDraftDto["draft"]["place"]> => ({ state: city.state, city: city.name, street: null, lat: city.lat, lon: city.lon });

export interface IntentParser {
  readonly kind: "local" | "openai";
  parse(request: ParseRequest): Promise<IntentDraftDto>;
}

const MODE_KEYWORDS: Record<GuildMode, string[]> = {
  work: ["work", "sprint", "prototype", "freelance", "client", "paid project", "hackathon", "mvp", "startup"],
  play: ["football", "soccer", "five-a-side", "5-a-side", "match", "tabletop", "board game", "boardgame", "basketball", "game night", "play"],
  learn: ["learn", "workshop", "class", "mentor", "teach", "tutor", "language", "practice", "study", "lesson"],
  social: ["dinner", "newcomer", "meet people", "social", "coffee", "lunch", "make friends", "hang out"],
  build: ["pop-up", "popup", "zine", "creative", "maker", "craft", "produce", "exhibition", "build something"],
};

const ROLE_SYNONYMS: Record<string, string[]> = {
  developer: ["developer", "code", "coding", "programmer", "engineer", "software", "frontend", "backend"],
  designer: ["design", "designer", "ux", "ui", "figma", "illustrat"],
  product: ["product manager", "product", " pm "],
  facilitator: ["facilitat", "moderat"],
  mentor: ["mentor", "teach", "tutor", "coach", "instructor"],
  learner: ["learn", "beginner", "student", "improve my"],
  player: ["player", "play ", "playing", "football", "soccer", "board game", "tabletop"],
  goalkeeper: ["goalkeeper", "keeper", "goalie"],
  host: ["host", "hosting"],
  cook: ["cook", "chef", "bake", "baking"],
  photographer: ["photo", "camera", "photograph"],
  musician: ["music", "guitar", "piano", "drum", "dj", "sing"],
  writer: ["write", "writer", "writing", "editor"],
  organizer: ["organis", "organiz", "coordinate"],
  translator: ["translat", "bilingual", "fluent", "native speaker"],
  participant: ["meet people", "join", "attend", "newcomer"],
};

const TEMPLATE_KEYWORDS: Record<string, string[]> = {
  "pickup-football": ["football", "soccer", "five-a-side", "5-a-side", "kickabout"],
  "tabletop-night": ["tabletop", "board game", "boardgame", "game night", "dnd", "d&d"],
  "mentor-workshop": ["workshop", "mentor", "masterclass", "class"],
  "language-exchange": ["language", "conversation practice", "exchange"],
  "newcomer-dinner": ["dinner", "newcomer", "supper"],
  "photo-walk": ["photo walk", "photowalk", "photography walk", "street photo"],
  "prototype-sprint": ["sprint", "prototype", "mvp", "hack"],
  "weekend-popup": ["pop-up", "popup", "market stall", "exhibition"],
  "zine-sprint": ["zine", "magazine", "publication"],
};

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

function localNow(now: Date, offset: number): Date {
  return new Date(now.getTime() + offset * 60_000);
}

/** Build a UTC instant from a local calendar day (shifted date) and local hour/minute. */
function atLocal(localDay: Date, hour: number, minute: number, offset: number): Date {
  const utc = Date.UTC(localDay.getUTCFullYear(), localDay.getUTCMonth(), localDay.getUTCDate(), hour, minute);
  return new Date(utc - offset * 60_000);
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86_400_000);
}

function includesAny(haystack: string, needles: string[]): string | null {
  for (const n of needles) if (haystack.includes(n)) return n;
  return null;
}

interface TimeParse {
  start: Date | null;
  end: Date | null;
  matched: string[];
}

export function parseTimeWindow(text: string, now: Date, offset: number): TimeParse {
  const t = ` ${text.toLowerCase()} `;
  const local = localNow(now, offset);
  const matched: string[] = [];
  let day: Date | null = null;
  let weekendSpan = false;

  if (/\btonight\b|\bthis evening\b/.test(t)) {
    day = local;
    matched.push("tonight");
  } else if (/\btomorrow\b/.test(t)) {
    day = addDays(local, 1);
    matched.push("tomorrow");
  } else if (/\bthis weekend\b|\bweekend\b/.test(t)) {
    const delta = (6 - local.getUTCDay() + 7) % 7;
    day = addDays(local, delta);
    weekendSpan = true;
    matched.push("weekend");
  } else if (/\btoday\b/.test(t)) {
    day = local;
    matched.push("today");
  } else {
    for (let i = 0; i < WEEKDAYS.length; i += 1) {
      const name = WEEKDAYS[i] as string;
      if (t.includes(name)) {
        const delta = (i - local.getUTCDay() + 7) % 7 || 7;
        day = addDays(local, delta);
        matched.push(name);
        break;
      }
    }
  }

  let startHour: number | null = null;
  let startMinute = 0;
  let span = 3;
  const clock = t.match(/\b(?:at|from|around)?\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/) ?? t.match(/\b(\d{1,2}):(\d{2})\b/);
  if (clock) {
    let hour = Number(clock[1]);
    const minute = clock[2] ? Number(clock[2]) : 0;
    const meridiem = clock[3];
    if (meridiem === "pm" && hour < 12) hour += 12;
    if (meridiem === "am" && hour === 12) hour = 0;
    if (hour <= 23 && minute <= 59) {
      startHour = hour;
      startMinute = minute;
      matched.push(clock[0].trim());
    }
  }
  if (startHour === null) {
    if (/\bmorning\b/.test(t)) [startHour, span] = [9, 3];
    else if (/\bafternoon\b/.test(t)) [startHour, span] = [13, 4];
    else if (/\bevening\b|\btonight\b/.test(t)) [startHour, span] = [18, 4];
    else if (/\blunch\b/.test(t)) [startHour, span] = [12, 2];
    if (startHour !== null) matched.push("part of day");
  }
  const hours = t.match(/\bfor\s+(\d{1,2})\s*(?:hours?|hrs?|h)\b/);
  if (hours) {
    span = Math.min(12, Math.max(1, Number(hours[1])));
    matched.push(hours[0].trim());
  }

  if (!day && startHour === null) return { start: null, end: null, matched };
  if (weekendSpan && startHour === null) {
    const start = atLocal(day ?? local, 10, 0, offset);
    return { start, end: addDays(atLocal(day ?? local, 20, 0, offset), 1), matched };
  }
  let resolvedDay = day ?? local;
  let start = atLocal(resolvedDay, startHour ?? 10, startMinute, offset);
  if (start.getTime() <= now.getTime()) {
    if (day && day.getUTCDate() === local.getUTCDate()) {
      start = new Date(Math.ceil((now.getTime() + 15 * 60_000) / (30 * 60_000)) * 30 * 60_000);
    } else if (!day) {
      resolvedDay = addDays(local, 1);
      start = atLocal(resolvedDay, startHour ?? 10, startMinute, offset);
    }
  }
  return { start, end: new Date(start.getTime() + span * 3_600_000), matched };
}

export class LocalIntentParser implements IntentParser {
  readonly kind = "local" as const;

  async parse({ text, timezoneOffsetMinutes, now, catalog, preferState }: ParseRequest): Promise<IntentDraftDto> {
    const lower = ` ${text.toLowerCase().replace(/\s+/g, " ")} `;
    const matched: string[] = [];
    const unresolved: string[] = [];

    const modeScores = GUILD_MODES.map((mode) => ({
      mode,
      score: MODE_KEYWORDS[mode].filter((k) => lower.includes(k)).length,
    })).sort((a, b) => b.score - a.score);
    const mode = modeScores[0] && modeScores[0].score > 0 ? modeScores[0].mode : null;
    if (mode) matched.push(`mode: ${mode}`);
    else unresolved.push("mode");

    const roleSlugs = new Set(catalog.roles.map((r) => r.slug));
    const rolesOffered: string[] = [];
    for (const [slug, synonyms] of Object.entries(ROLE_SYNONYMS)) {
      if (!roleSlugs.has(slug)) continue;
      const hit = includesAny(lower, synonyms);
      if (hit) rolesOffered.push(slug);
    }
    const compatibleRoles = mode
      ? rolesOffered.filter((slug) => catalog.roles.find((r) => r.slug === slug)?.modes.includes(mode))
      : rolesOffered;
    const finalRoles = compatibleRoles.slice(0, 3);
    if (finalRoles.length > 0) matched.push(`roles: ${finalRoles.join(", ")}`);
    else unresolved.push("rolesOffered");

    const templateSlugs = new Set(catalog.templates.map((tpl) => tpl.slug));
    const templateInterests = Object.entries(TEMPLATE_KEYWORDS)
      .filter(([slug, keys]) => templateSlugs.has(slug) && includesAny(lower, keys))
      .map(([slug]) => slug)
      .filter((slug) => !mode || catalog.templates.find((tpl) => tpl.slug === slug)?.mode === mode);
    if (templateInterests.length > 0) matched.push(`templates: ${templateInterests.join(", ")}`);

    const time = parseTimeWindow(text, now, timezoneOffsetMinutes);
    if (time.start && time.end) matched.push(`time: ${time.matched.join(" ")}`);
    else unresolved.push("window");

    // A city named in the text. Without one the member's saved location is used, which the form fills in.
    const city = cityInText(text, preferState);
    const place = city ? draftPlace(city) : null;
    if (city) matched.push(`place: ${city.name}, ${city.stateCode}`);
    else unresolved.push("place");

    let radiusKm: number | null = null;
    const radius = lower.match(/within\s+(\d+(?:\.\d+)?)\s*(km|kilomet|mi\b|miles?)/);
    if (radius) radiusKm = Number(radius[1]) * (radius[2]!.startsWith("k") ? 1 : KM_PER_MILE);
    else if (lower.includes("walking distance")) radiusKm = 1.5;
    else if (lower.includes("nearby") || lower.includes("near me")) radiusKm = 5;
    if (radiusKm !== null) {
      radiusKm = Math.round(Math.min(MAX_RADIUS_KM, Math.max(0.5, radiusKm)) * 10) / 10;
      matched.push(`radius: ${radiusKm} km`);
    }

    let budget: IntentDraftDto["draft"]["budget"] = null;
    const allo = lower.match(/(\d+(?:\.\d+)?)\s*allo\b/);
    const usd = lower.match(/(?:\$\s*(\d+(?:\.\d+)?))|(?:(\d+(?:\.\d+)?)\s*(?:usd|usdc|dollars?))/);
    if (allo) budget = { asset: "ALLO", amount: allo[1] as string };
    else if (usd) budget = { asset: "USDC_SIM", amount: (usd[1] ?? usd[2]) as string };
    else if (/\bfree\b|no cost|no budget/.test(lower)) budget = { asset: "USDC_SIM", amount: "0" };
    if (budget) matched.push(`budget: ${budget.amount} ${budget.asset}`);

    return {
      parser: "local",
      notice: null,
      draft: {
        mode,
        rolesOffered: finalRoles,
        templateInterests,
        windowStart: time.start?.toISOString() ?? null,
        windowEnd: time.end?.toISOString() ?? null,
        place,
        radiusKm,
        budget,
      },
      matched,
      unresolved,
    };
  }
}

const aiDraftSchema = z.object({
  mode: z.enum(GUILD_MODES).nullable(),
  rolesOffered: z.array(z.string()).max(5),
  templateInterests: z.array(z.string()).max(6),
  windowStart: z.string().nullable(),
  windowEnd: z.string().nullable(),
  city: z.string().nullable(),
  state: z.string().nullable(),
  radiusKm: z.number().nullable(),
  budget: z.object({ asset: z.enum(["ALLO", "USDC_SIM"]), amount: z.string() }).nullable(),
});

/**
 * OpenAI-compatible chat-completions adapter. Output is validated against the catalog; anything the
 * model invents (unknown roles, templates, or a city that is not on the list) is dropped and
 * reported as unresolved.
 */
export class OpenAiIntentParser implements IntentParser {
  readonly kind = "openai" as const;
  constructor(
    private readonly options: { apiKey: string; baseUrl: string; model: string; timeoutMs: number },
    private readonly fallback: IntentParser,
  ) {}

  async parse(request: ParseRequest): Promise<IntentDraftDto> {
    try {
      return await this.callProvider(request);
    } catch (error) {
      const result = await this.fallback.parse(request);
      return { ...result, notice: `AI provider unavailable (${(error as Error).message}); parsed with the local parser instead.` };
    }
  }

  private async callProvider({ text, timezoneOffsetMinutes, now, catalog, preferState }: ParseRequest): Promise<IntentDraftDto> {
    const system = [
      "You convert a participant's description of what they want to do into a structured intent draft.",
      "Only use identifiers from the provided catalog. Use null for anything not stated. Times are ISO-8601 UTC.",
      `Current time (UTC): ${now.toISOString()}. Participant UTC offset (minutes): ${timezoneOffsetMinutes}.`,
      `Roles: ${catalog.roles.map((r) => r.slug).join(", ")}`,
      `Templates: ${catalog.templates.map((t) => `${t.slug} (${t.mode})`).join(", ")}`,
      `Place: a US city and its state (full state name), only if the text names one.${preferState ? ` The participant lives in ${preferState}.` : ""} radiusKm is in kilometres.`,
    ].join("\n");
    const response = await fetch(`${this.options.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      signal: AbortSignal.timeout(this.options.timeoutMs),
      headers: { "content-type": "application/json", authorization: `Bearer ${this.options.apiKey}` },
      body: JSON.stringify({
        model: this.options.model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: `${system}\nRespond with a JSON object with keys: mode, rolesOffered, templateInterests, windowStart, windowEnd, city, state, radiusKm, budget.` },
          { role: "user", content: text },
        ],
      }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = body.choices?.[0]?.message?.content;
    if (!content) throw new Error("empty response");
    const parsed = aiDraftSchema.parse(JSON.parse(content));

    const unresolved: string[] = [];
    const roleSet = new Set(catalog.roles.map((r) => r.slug));
    const templateSet = new Set(catalog.templates.map((t) => t.slug));
    const rolesOffered = parsed.rolesOffered.filter((r) => roleSet.has(r));
    const templateInterests = parsed.templateInterests.filter((t) => templateSet.has(t));
    const city = parsed.city ? findCity(parsed.city, parsed.state ?? preferState) : null;
    const validDate = (v: string | null) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
    const windowStart = validDate(parsed.windowStart);
    const windowEnd = validDate(parsed.windowEnd);
    if (!parsed.mode) unresolved.push("mode");
    if (rolesOffered.length === 0) unresolved.push("rolesOffered");
    if (!windowStart || !windowEnd) unresolved.push("window");
    if (!city) unresolved.push("place");
    return {
      parser: "openai",
      notice: null,
      draft: {
        mode: parsed.mode,
        rolesOffered,
        templateInterests,
        windowStart,
        windowEnd,
        place: city ? draftPlace(city) : null,
        radiusKm: parsed.radiusKm === null ? null : Math.min(MAX_RADIUS_KM, Math.max(0.5, parsed.radiusKm)),
        budget: parsed.budget,
      },
      matched: [`model: ${this.options.model}`],
      unresolved,
    };
  }
}
