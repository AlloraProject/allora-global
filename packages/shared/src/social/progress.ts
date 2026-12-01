export const LEVEL_TITLES = [
  "Newcomer",
  "Explorer",
  "Regular",
  "Connector",
  "Host",
  "Organizer",
  "Catalyst",
  "Pathfinder",
  "Luminary",
  "Legend",
] as const;

/** Total XP needed to reach a level: 0, 100, 300, 600, 1000, 1500, ... */
export function xpForLevel(level: number): number {
  const n = Math.max(1, Math.floor(level));
  return 50 * n * (n - 1);
}

export function levelForXp(xp: number): number {
  let level = 1;
  while (level < 99 && xpForLevel(level + 1) <= xp) level += 1;
  return level;
}

export function levelTitle(level: number): string {
  return LEVEL_TITLES[Math.min(LEVEL_TITLES.length - 1, Math.max(0, level - 1))]!;
}

/**
 * Levels are grouped into five tiers, each with its own material. The tier colours the level
 * insignia, the ring around a member's photo and their progress bar.
 */
export interface LevelTier {
  key: "clay" | "bronze" | "silver" | "gold" | "ember";
  name: string;
  /** First level in the tier. */
  from: number;
  /** Main colour, a lighter highlight and a darker shade, for metal-like gradients. */
  color: string;
  light: string;
  deep: string;
}

export const LEVEL_TIERS: readonly LevelTier[] = [
  { key: "clay", name: "Clay", from: 1, color: "#b8917a", light: "#dcc0ad", deep: "#6e5445" },
  { key: "bronze", name: "Bronze", from: 3, color: "#cd8a52", light: "#f0b98a", deep: "#7a4a22" },
  { key: "silver", name: "Silver", from: 5, color: "#c3cad1", light: "#f4f6f8", deep: "#6f7882" },
  { key: "gold", name: "Gold", from: 7, color: "#e8c060", light: "#fff0b8", deep: "#9a6c14" },
  { key: "ember", name: "Ember", from: 9, color: "#ff6200", light: "#ffb27a", deep: "#a83d00" },
];

export function levelTier(level: number): LevelTier {
  let tier = LEVEL_TIERS[0]!;
  for (const candidate of LEVEL_TIERS) if (level >= candidate.from) tier = candidate;
  return tier;
}

/** The next tier and the level it starts at, or null at the top. */
export function nextTier(level: number): LevelTier | null {
  return LEVEL_TIERS.find((tier) => tier.from > level) ?? null;
}

export interface LevelProgress {
  level: number;
  title: string;
  xp: number;
  intoLevel: number;
  forNext: number;
  ratio: number;
}

export function levelProgress(xp: number): LevelProgress {
  const total = Math.max(0, Math.floor(xp));
  const level = levelForXp(total);
  const start = xpForLevel(level);
  const next = xpForLevel(level + 1);
  return { level, title: levelTitle(level), xp: total, intoLevel: total - start, forNext: next - start, ratio: (total - start) / (next - start) };
}

/** XP for each action. Every award is recorded once per subject. */
export const XP = {
  profileComplete: 50,
  placeShared: 20,
  followed: 5,
  groupCreated: 40,
  groupJoined: 10,
  meetupHosted: 30,
  meetupHappenedHost: 100,
  rsvpGoing: 10,
  meetupAttended: 40,
  callMade: 5,
  callBeatNetwork: 20,
  postCreated: 5,
  discussionStarted: 8,
  replyPosted: 3,
  offerMade: 5,
  offerAccepted: 15,
  walletLinked: 30,
} as const;

export type XpReason = keyof typeof XP;

export type BadgeTier = "bronze" | "silver" | "gold";

export interface BadgeDef {
  slug: string;
  title: string;
  description: string;
  icon: string;
  tier: BadgeTier;
}

export const BADGES: readonly BadgeDef[] = [
  { slug: "pioneer", title: "Pioneer", description: "Joined during the first season.", icon: "Rocket", tier: "gold" },
  { slug: "first-steps", title: "First steps", description: "Finished a profile with a photo, a headline and interests.", icon: "Footprints", tier: "bronze" },
  { slug: "on-the-map", title: "On the map", description: "Shared a real location.", icon: "MapPin", tier: "bronze" },
  { slug: "first-call", title: "First call", description: "Called whether a plan would happen.", icon: "Target", tier: "bronze" },
  { slug: "sharp-eye", title: "Sharp eye", description: "Beat the network forecast on five resolved calls.", icon: "Eye", tier: "silver" },
  { slug: "oracle", title: "Oracle", description: "Reached 500 Foresight.", icon: "Sparkles", tier: "gold" },
  { slug: "host", title: "Host", description: "Hosted a first meetup.", icon: "CalendarPlus", tier: "bronze" },
  { slug: "it-happened", title: "It happened", description: "Hosted a meetup that reached its minimum.", icon: "PartyPopper", tier: "silver" },
  { slug: "regular", title: "Regular", description: "Went to five meetups that happened.", icon: "Repeat", tier: "silver" },
  { slug: "founder", title: "Founder", description: "Started a group.", icon: "Flag", tier: "bronze" },
  { slug: "community-builder", title: "Community builder", description: "Grew a group to 25 members.", icon: "Users", tier: "gold" },
  { slug: "connector", title: "Connector", description: "Followed by ten people.", icon: "Network", tier: "silver" },
  { slug: "conversation-starter", title: "Conversation starter", description: "Started three discussions.", icon: "MessagesSquare", tier: "bronze" },
  { slug: "deal-maker", title: "Deal maker", description: "Had an offer accepted.", icon: "Handshake", tier: "bronze" },
  { slug: "on-chain", title: "On chain", description: "Linked a verified Allora wallet.", icon: "Wallet", tier: "silver" },
];

const BADGE_BY_SLUG: ReadonlyMap<string, BadgeDef> = new Map(BADGES.map((badge) => [badge.slug, badge]));

export function badgeBySlug(slug: string): BadgeDef | undefined {
  return BADGE_BY_SLUG.get(slug);
}
