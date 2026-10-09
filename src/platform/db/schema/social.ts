/**
 * The social platform: uploads, follows, groups, meetups with RSVPs and prediction calls,
 * discussions, offers, progression (XP and badges) and notifications.
 */
import { sql } from "drizzle-orm";
import { boolean, check, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique } from "drizzle-orm/pg-core";
import type { GuildMode } from "@allora-global/shared/domain";
import type { WorkerForecast } from "@allora-global/shared/social";
import { user } from "./auth";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const emptyText = sql`'{}'::text[]`;

export type MediaKind = "avatar" | "banner" | "cover";
export type GroupRole = "owner" | "admin" | "member";
export type MeetupStatus = "open" | "happening" | "not_enough" | "cancelled" | "completed";
export type RsvpStatus = "going" | "maybe" | "declined";
export type DiscussionKind = "discussion" | "question" | "announcement";
export type OfferKind = "offer" | "request";
export type OfferStatus = "open" | "accepted" | "declined" | "withdrawn" | "closed";

export const media = pgTable(
  "media",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").$type<MediaKind>().notNull(),
    mime: text("mime").notNull(),
    /** Base64 image bytes; uploads are resized in the browser and capped at 1.5 MB. */
    data: text("data").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    bytes: integer("bytes").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("media_owner_idx").on(t.ownerId, t.createdAt),
    check("media_kind_chk", sql`${t.kind} in ('avatar', 'banner', 'cover')`),
    check("media_mime_chk", sql`${t.mime} in ('image/jpeg', 'image/png', 'image/webp')`),
    check("media_bytes_chk", sql`${t.bytes} > 0 and ${t.bytes} <= 1500000`),
  ],
);

export const follows = pgTable(
  "follows",
  {
    followerId: text("follower_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    followeeId: text("followee_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.followerId, t.followeeId] }),
    index("follows_followee_idx").on(t.followeeId, t.createdAt),
    check("follows_not_self_chk", sql`${t.followerId} <> ${t.followeeId}`),
  ],
);

export const groups = pgTable(
  "groups",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    tagline: text("tagline").notNull().default(""),
    description: text("description").notNull().default(""),
    mode: text("mode").$type<GuildMode>().notNull(),
    interests: text("interests").array().notNull().default(emptyText),
    visibility: text("visibility").$type<"public" | "private">().notNull().default("public"),
    joinPolicy: text("join_policy").$type<"open" | "request">().notNull().default("open"),
    bannerKey: text("banner_key"),
    avatarKey: text("avatar_key"),
    city: text("city"),
    state: text("state"),
    lat: doublePrecision("lat"),
    lon: doublePrecision("lon"),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    memberCount: integer("member_count").notNull().default(0),
    isShowcase: boolean("is_showcase").notNull().default(false),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("groups_state_idx").on(t.state),
    index("groups_members_idx").on(t.memberCount),
    check("groups_visibility_chk", sql`${t.visibility} in ('public', 'private')`),
    check("groups_join_chk", sql`${t.joinPolicy} in ('open', 'request')`),
    check("groups_mode_chk", sql`${t.mode} in ('work', 'play', 'learn', 'social', 'build')`),
    check("groups_name_chk", sql`char_length(${t.name}) between 3 and 60`),
  ],
);

export const groupMembers = pgTable(
  "group_members",
  {
    groupId: text("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").$type<GroupRole>().notNull().default("member"),
    status: text("status").$type<"active" | "pending">().notNull().default("active"),
    joinedAt: ts("joined_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.groupId, t.userId] }),
    index("group_members_user_idx").on(t.userId),
    check("group_members_role_chk", sql`${t.role} in ('owner', 'admin', 'member')`),
    check("group_members_status_chk", sql`${t.status} in ('active', 'pending')`),
  ],
);

export const meetups = pgTable(
  "meetups",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    mode: text("mode").$type<GuildMode>().notNull(),
    interests: text("interests").array().notNull().default(emptyText),
    coverKey: text("cover_key"),
    hostId: text("host_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    groupId: text("group_id").references(() => groups.id, { onDelete: "set null" }),
    startsAt: ts("starts_at").notNull(),
    endsAt: ts("ends_at").notNull(),
    rsvpDeadline: ts("rsvp_deadline").notNull(),
    placeLabel: text("place_label").notNull(),
    city: text("city"),
    state: text("state"),
    lat: doublePrecision("lat"),
    lon: doublePrecision("lon"),
    /** Shown only to people who are going. */
    address: text("address"),
    onlineUrl: text("online_url"),
    capacity: integer("capacity").notNull(),
    minGoing: integer("min_going").notNull(),
    status: text("status").$type<MeetupStatus>().notNull().default("open"),
    happened: boolean("happened"),
    resolvedAt: ts("resolved_at"),
    completedAt: ts("completed_at"),
    cancelledAt: ts("cancelled_at"),
    goingCount: integer("going_count").notNull().default(0),
    maybeCount: integer("maybe_count").notNull().default(0),
    callCount: integer("call_count").notNull().default(0),
    chance: doublePrecision("chance").notNull().default(0.5),
    chanceLow: doublePrecision("chance_low").notNull().default(0.3),
    chanceHigh: doublePrecision("chance_high").notNull().default(0.7),
    forecast: jsonb("forecast").$type<WorkerForecast[]>().notNull().default([]),
    forecastAt: ts("forecast_at"),
    isShowcase: boolean("is_showcase").notNull().default(false),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("meetups_status_deadline_idx").on(t.status, t.rsvpDeadline),
    index("meetups_starts_idx").on(t.startsAt),
    index("meetups_group_idx").on(t.groupId, t.startsAt),
    index("meetups_host_idx").on(t.hostId, t.startsAt),
    check("meetups_status_chk", sql`${t.status} in ('open', 'happening', 'not_enough', 'cancelled', 'completed')`),
    check("meetups_mode_chk", sql`${t.mode} in ('work', 'play', 'learn', 'social', 'build')`),
    check("meetups_size_chk", sql`${t.capacity} between 2 and 500 and ${t.minGoing} between 2 and ${t.capacity}`),
    check("meetups_schedule_chk", sql`${t.endsAt} > ${t.startsAt} and ${t.rsvpDeadline} <= ${t.startsAt}`),
    check("meetups_title_chk", sql`char_length(${t.title}) between 3 and 100`),
  ],
);

export const meetupRsvps = pgTable(
  "meetup_rsvps",
  {
    meetupId: text("meetup_id")
      .notNull()
      .references(() => meetups.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    status: text("status").$type<RsvpStatus>().notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.meetupId, t.userId] }),
    index("meetup_rsvps_user_idx").on(t.userId, t.status),
    check("meetup_rsvps_status_chk", sql`${t.status} in ('going', 'maybe', 'declined')`),
  ],
);

export const calls = pgTable(
  "calls",
  {
    id: text("id").primaryKey(),
    meetupId: text("meetup_id")
      .notNull()
      .references(() => meetups.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The caller's probability that the meetup reaches its minimum. */
    probability: doublePrecision("probability").notNull(),
    /** The network forecast when the call was last changed; Foresight is scored against it. */
    network: doublePrecision("network").notNull(),
    points: integer("points"),
    resolvedAt: ts("resolved_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    unique("calls_member_uq").on(t.meetupId, t.userId),
    index("calls_user_idx").on(t.userId, t.createdAt),
    check("calls_probability_chk", sql`${t.probability} between 0.01 and 0.99 and ${t.network} between 0 and 1`),
  ],
);

export const discussions = pgTable(
  "discussions",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id").references(() => groups.id, { onDelete: "cascade" }),
    meetupId: text("meetup_id").references(() => meetups.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").$type<DiscussionKind>().notNull().default("discussion"),
    title: text("title").notNull(),
    body: text("body").notNull(),
    replyCount: integer("reply_count").notNull().default(0),
    pinned: boolean("pinned").notNull().default(false),
    lastActivityAt: ts("last_activity_at").notNull().defaultNow(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("discussions_group_idx").on(t.groupId, t.lastActivityAt),
    index("discussions_meetup_idx").on(t.meetupId, t.lastActivityAt),
    check("discussions_kind_chk", sql`${t.kind} in ('discussion', 'question', 'announcement')`),
    check("discussions_title_chk", sql`char_length(${t.title}) between 3 and 140`),
    check("discussions_body_chk", sql`char_length(${t.body}) between 1 and 5000`),
  ],
);

export const discussionReplies = pgTable(
  "discussion_replies",
  {
    id: text("id").primaryKey(),
    discussionId: text("discussion_id")
      .notNull()
      .references(() => discussions.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("discussion_replies_discussion_idx").on(t.discussionId, t.createdAt), check("discussion_replies_body_chk", sql`char_length(${t.body}) between 1 and 3000`)],
);

export const offers = pgTable(
  "offers",
  {
    id: text("id").primaryKey(),
    fromUserId: text("from_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Null for a public board post; set for an offer made to one person. */
    toUserId: text("to_user_id").references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").$type<OfferKind>().notNull(),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    mode: text("mode").$type<GuildMode>().notNull(),
    interests: text("interests").array().notNull().default(emptyText),
    whenText: text("when_text").notNull().default(""),
    placeLabel: text("place_label").notNull().default(""),
    city: text("city"),
    state: text("state"),
    price: text("price").notNull().default(""),
    status: text("status").$type<OfferStatus>().notNull().default("open"),
    meetupId: text("meetup_id").references(() => meetups.id, { onDelete: "set null" }),
    conversationId: text("conversation_id"),
    responseCount: integer("response_count").notNull().default(0),
    createdAt: ts("created_at").notNull().defaultNow(),
    respondedAt: ts("responded_at"),
  },
  (t) => [
    index("offers_to_idx").on(t.toUserId, t.status, t.createdAt),
    index("offers_from_idx").on(t.fromUserId, t.createdAt),
    index("offers_board_idx").on(t.status, t.createdAt),
    check("offers_kind_chk", sql`${t.kind} in ('offer', 'request')`),
    check("offers_status_chk", sql`${t.status} in ('open', 'accepted', 'declined', 'withdrawn', 'closed')`),
    check("offers_mode_chk", sql`${t.mode} in ('work', 'play', 'learn', 'social', 'build')`),
    check("offers_title_chk", sql`char_length(${t.title}) between 3 and 100`),
    check("offers_not_self_chk", sql`${t.toUserId} is null or ${t.fromUserId} <> ${t.toUserId}`),
  ],
);

export const xpEvents = pgTable(
  "xp_events",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    subjectId: text("subject_id").notNull(),
    amount: integer("amount").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [unique("xp_events_once_uq").on(t.userId, t.reason, t.subjectId), index("xp_events_user_idx").on(t.userId, t.createdAt), index("xp_events_created_idx").on(t.createdAt)],
);

export const userBadges = pgTable(
  "user_badges",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    badge: text("badge").notNull(),
    awardedAt: ts("awarded_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.badge] })],
);

export const notifications = pgTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    actorId: text("actor_id").references(() => user.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    href: text("href"),
    readAt: ts("read_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)],
);

export const phoneCodes = pgTable("phone_codes", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  phone: text("phone").notNull(),
  codeHash: text("code_hash").notNull(),
  attempts: integer("attempts").notNull().default(0),
  expiresAt: ts("expires_at").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});
