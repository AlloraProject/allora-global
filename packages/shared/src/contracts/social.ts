import { z } from "zod";
import { GUILD_MODES, type GuildMode } from "../domain/vocabulary";
import type { BadgeTier } from "../social/progress";
import type { WorkerKey } from "../social/forecast";

export interface PersonMiniDto {
  id: string;
  handle: string;
  name: string;
  /** A photo, or null when the member has not added one (shown as their initials). */
  portrait: string | null;
  level: number;
}

export interface PersonCardDto extends PersonMiniDto {
  headline: string;
  city: string | null;
  state: string | null;
  interests: string[];
  xp: number;
  foresight: number;
  followers: number;
  isShowcase: boolean;
  following: boolean;
  followsYou: boolean;
}

export interface ProgressDto {
  level: number;
  title: string;
  xp: number;
  intoLevel: number;
  forNext: number;
  ratio: number;
  foresight: number;
  weeklyXp: number;
  foresightRank: number | null;
}

export interface EarnedBadgeDto {
  slug: string;
  title: string;
  description: string;
  icon: string;
  tier: BadgeTier;
  awardedAt: string | null;
}

export interface ProfileViewDto extends PersonCardDto {
  self: boolean;
  bio: string;
  pronouns: string;
  languages: string[];
  links: Record<string, string>;
  banner: string | null;
  joinedAt: string;
  lastActiveAt: string | null;
  phone: string | null;
  phoneVerified: boolean;
  wallet: string | null;
  stats: { followers: number; following: number; hosted: number; happened: number; attended: number; calls: number; beatNetwork: number; groups: number };
  progress: ProgressDto;
  badges: EarnedBadgeDto[];
  canMessage: boolean;
  canOffer: boolean;
  hidden: boolean;
}

export type RsvpStatus = "going" | "maybe" | "declined";
export type MeetupStatus = "open" | "happening" | "not_enough" | "cancelled" | "completed";

export interface MeetupCardDto {
  id: string;
  title: string;
  mode: GuildMode;
  interests: string[];
  cover: string;
  host: PersonMiniDto;
  group: { slug: string; name: string } | null;
  startsAt: string;
  endsAt: string;
  rsvpDeadline: string;
  placeLabel: string;
  city: string | null;
  state: string | null;
  online: boolean;
  capacity: number;
  minGoing: number;
  going: number;
  maybe: number;
  status: MeetupStatus;
  happened: boolean | null;
  chance: number;
  chanceLow: number;
  chanceHigh: number;
  calls: number;
  myRsvp: RsvpStatus | null;
  myCall: number | null;
  attendees: PersonMiniDto[];
  isShowcase: boolean;
}

export interface MeetupDetailDto extends MeetupCardDto {
  description: string;
  address: string | null;
  onlineUrl: string | null;
  lat: number | null;
  lon: number | null;
  forecast: Array<{ key: WorkerKey; label: string; probability: number; weight: number }>;
  forecastAt: string | null;
  crowd: { count: number; mean: number | null; histogram: number[] };
  myCallPoints: number | null;
  myCallNetwork: number | null;
  isHost: boolean;
  canCall: boolean;
  canRsvp: boolean;
  discussionId: string | null;
  going: number;
  rsvps: { going: PersonMiniDto[]; maybe: PersonMiniDto[] };
  recentCalls: Array<{ person: PersonMiniDto; probability: number; at: string; points: number | null }>;
}

export interface MyCallDto {
  meetup: MeetupCardDto;
  probability: number;
  network: number;
  points: number | null;
  at: string;
}

export type GroupRole = "owner" | "admin" | "member";

export interface GroupCardDto {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  mode: GuildMode;
  interests: string[];
  banner: string;
  avatar: string | null;
  city: string | null;
  state: string | null;
  memberCount: number;
  visibility: "public" | "private";
  joinPolicy: "open" | "request";
  myRole: GroupRole | null;
  myStatus: "active" | "pending" | null;
  upcoming: number;
  members: PersonMiniDto[];
  isShowcase: boolean;
}

export interface GroupDetailDto extends GroupCardDto {
  description: string;
  owner: PersonMiniDto;
  createdAt: string;
  pendingCount: number;
  bannerKey: string | null;
  avatarKey: string | null;
  canSee: boolean;
}

export interface GroupMemberDto {
  person: PersonCardDto;
  role: GroupRole;
  status: "active" | "pending";
  joinedAt: string;
}

export type DiscussionKind = "discussion" | "question" | "announcement";

export interface DiscussionDto {
  id: string;
  kind: DiscussionKind;
  title: string;
  body: string;
  author: PersonMiniDto;
  replyCount: number;
  pinned: boolean;
  lastActivityAt: string;
  createdAt: string;
  group: { slug: string; name: string } | null;
  meetupId: string | null;
  mine: boolean;
}

export interface ReplyDto {
  id: string;
  body: string;
  author: PersonMiniDto;
  createdAt: string;
  mine: boolean;
}

export type OfferKind = "offer" | "request";
export type OfferStatus = "open" | "accepted" | "declined" | "withdrawn" | "closed";

export interface OfferDto {
  id: string;
  kind: OfferKind;
  title: string;
  body: string;
  mode: GuildMode;
  interests: string[];
  whenText: string;
  placeLabel: string;
  city: string | null;
  state: string | null;
  price: string;
  status: OfferStatus;
  from: PersonMiniDto;
  to: PersonMiniDto | null;
  responseCount: number;
  conversationId: string | null;
  createdAt: string;
  respondedAt: string | null;
  mine: boolean;
  isShowcase: boolean;
}

export interface NotificationDto {
  id: string;
  kind: string;
  title: string;
  body: string;
  href: string | null;
  actor: PersonMiniDto | null;
  readAt: string | null;
  createdAt: string;
}

export type LeaderboardKind = "foresight" | "xp" | "weekly" | "hosts" | "regulars";

export interface LeaderboardRowDto {
  rank: number;
  person: PersonCardDto;
  value: number;
}

export interface SearchResultDto {
  people: PersonCardDto[];
  groups: GroupCardDto[];
  meetups: MeetupCardDto[];
}

export interface PublicStatsDto {
  members: number;
  groups: number;
  upcomingMeetups: number;
  happenedMeetups: number;
  callsMade: number;
  happenedRate: number | null;
  states: number;
}

const handle = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,24}$/, "Use 3 to 24 lowercase letters, numbers or underscores");
const imageKey = z.string().trim().min(2).max(60);
const mode = z.enum(GUILD_MODES);
const isoDate = z.iso.datetime({ offset: true });
const placeText = z.string().trim().max(60);

export const LINK_KINDS = ["website", "x", "instagram", "github", "linkedin"] as const;

export const saveIdentitySchema = z.object({
  displayName: z.string().trim().min(2, "Enter your name").max(60),
  handle,
  headline: z.string().trim().max(100).default(""),
  bio: z.string().trim().max(600).default(""),
  pronouns: z.string().trim().max(30).default(""),
  interests: z.array(z.string().trim().min(2).max(24)).max(20).default([]),
  languages: z.array(z.string().trim().min(2).max(30)).max(8).default([]),
  links: z.partialRecord(z.enum(LINK_KINDS), z.string().trim().max(200)).default({}),
  avatarKey: imageKey.nullable().optional(),
  bannerKey: imageKey.nullable().optional(),
  ageConfirmed: z.literal(true, { error: "You must confirm you are 18 or older" }),
});
export type SaveIdentityInput = z.infer<typeof saveIdentitySchema>;

export const saveMatchingSchema = z.object({
  travelRadiusKm: z.number().min(0.5).max(50),
  maxRiskTier: z.enum(["low", "moderate"]),
});
export type SaveMatchingInput = z.infer<typeof saveMatchingSchema>;

export const privacySchema = z.object({
  profile: z.enum(["everyone", "members"]).optional(),
  messages: z.enum(["everyone", "members", "following", "nobody"]).optional(),
  offers: z.enum(["everyone", "members", "following", "nobody"]).optional(),
  location: z.enum(["exact", "city", "state", "hidden"]).optional(),
  showOnEarth: z.boolean().optional(),
  showCalls: z.boolean().optional(),
  showActivity: z.boolean().optional(),
  showPhone: z.boolean().optional(),
  searchable: z.boolean().optional(),
});

export const notifySchema = z.object({
  follows: z.boolean().optional(),
  offers: z.boolean().optional(),
  rsvps: z.boolean().optional(),
  calls: z.boolean().optional(),
  groups: z.boolean().optional(),
  badges: z.boolean().optional(),
  messages: z.boolean().optional(),
  digest: z.enum(["off", "daily", "weekly"]).optional(),
});

export const phoneSchema = z.object({
  phone: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s().-]/g, ""))
    .pipe(z.string().regex(/^\+[1-9]\d{7,14}$/, "Use international format, for example +14155550123")),
});

export const phoneCodeSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code") });

export const uploadSchema = z.object({
  kind: z.enum(["avatar", "banner", "cover"]),
  dataUrl: z.string().max(2_100_000),
});

export const createGroupSchema = z.object({
  name: z.string().trim().min(3).max(60),
  tagline: z.string().trim().max(120).default(""),
  description: z.string().trim().max(4000).default(""),
  mode,
  interests: z.array(z.string().trim().min(2).max(24)).max(8).default([]),
  visibility: z.enum(["public", "private"]).default("public"),
  joinPolicy: z.enum(["open", "request"]).default("open"),
  bannerKey: imageKey.nullable().optional(),
  avatarKey: imageKey.nullable().optional(),
  city: placeText.nullable().optional(),
  state: placeText.nullable().optional(),
  lat: z.number().gte(-90).lte(90).nullable().optional(),
  lon: z.number().gte(-180).lte(180).nullable().optional(),
});
export type CreateGroupInput = z.infer<typeof createGroupSchema>;

export const updateGroupSchema = createGroupSchema.partial();

export const memberActionSchema = z.object({ action: z.enum(["approve", "remove", "promote", "demote"]) });

export const createMeetupSchema = z
  .object({
    title: z.string().trim().min(3).max(100),
    description: z.string().trim().max(4000).default(""),
    mode,
    interests: z.array(z.string().trim().min(2).max(24)).max(6).default([]),
    coverKey: imageKey.nullable().optional(),
    groupSlug: z.string().trim().min(2).max(80).nullable().optional(),
    startsAt: isoDate,
    endsAt: isoDate,
    rsvpDeadline: isoDate.nullable().optional(),
    placeLabel: z.string().trim().min(2).max(120),
    city: placeText.nullable().optional(),
    state: placeText.nullable().optional(),
    lat: z.number().gte(-90).lte(90).nullable().optional(),
    lon: z.number().gte(-180).lte(180).nullable().optional(),
    address: z.string().trim().max(200).nullable().optional(),
    onlineUrl: z.url().max(300).nullable().optional(),
    capacity: z.number().int().min(2).max(500),
    minGoing: z.number().int().min(2).max(500),
  })
  .refine((v) => v.minGoing <= v.capacity, { message: "The minimum cannot be above capacity", path: ["minGoing"] })
  .refine((v) => new Date(v.endsAt).getTime() > new Date(v.startsAt).getTime(), { message: "End after the start", path: ["endsAt"] });
export type CreateMeetupInput = z.infer<typeof createMeetupSchema>;

export const rsvpSchema = z.object({ status: z.enum(["going", "maybe", "declined", "none"]) });

export const callSchema = z.object({ probability: z.number().min(0.01).max(0.99) });

export const createDiscussionSchema = z.object({
  kind: z.enum(["discussion", "question", "announcement"]).default("discussion"),
  title: z.string().trim().min(3).max(140),
  body: z.string().trim().min(1).max(5000),
});

export const replySchema = z.object({ body: z.string().trim().min(1).max(3000) });

export const createOfferSchema = z.object({
  kind: z.enum(["offer", "request"]),
  title: z.string().trim().min(3).max(100),
  body: z.string().trim().max(2000).default(""),
  mode,
  interests: z.array(z.string().trim().min(2).max(24)).max(6).default([]),
  whenText: z.string().trim().max(80).default(""),
  placeLabel: z.string().trim().max(120).default(""),
  city: placeText.nullable().optional(),
  state: placeText.nullable().optional(),
  price: z.string().trim().max(40).default(""),
  toHandle: handle.nullable().optional(),
  meetupId: z.string().min(1).max(64).nullable().optional(),
});
export type CreateOfferInput = z.infer<typeof createOfferSchema>;

export const offerReplySchema = z.object({ message: z.string().trim().min(1).max(1000) });
