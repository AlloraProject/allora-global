/**
 * Published field profiles, the social feed, and direct messages.
 * Identity tokens are always simulated: the database rejects any row that claims otherwise,
 * because the Allora chain does not issue these tokens.
 */
import { sql } from "drizzle-orm";
import { boolean, check, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import type { LngLat, MotionMode } from "@allora-global/shared/field";
import { user } from "./auth";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const fieldPeople = pgTable(
  "field_people",
  {
    id: text("id").primaryKey(),
    handle: text("handle").notNull().unique(),
    name: text("name").notNull(),
    portrait: text("portrait").notNull(),
    bio: text("bio").notNull(),
    skill: text("skill").notNull(),
    level: integer("level").notNull(),
    score: integer("score").notNull(),
    badges: jsonb("badges").$type<string[]>().notNull(),
    stateName: text("state_name").notNull(),
    city: text("city").notNull(),
    lon: doublePrecision("lon").notNull(),
    lat: doublePrecision("lat").notNull(),
    motion: text("motion").$type<MotionMode>(),
    speedMps: doublePrecision("speed_mps"),
    path: jsonb("path").$type<LngLat[]>(),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("field_people_user_uq").on(t.userId),
    index("field_people_bbox_idx").on(t.lat, t.lon),
    index("field_people_state_idx").on(t.stateName),
    check("field_people_motion_chk", sql`${t.motion} is null or ${t.motion} in ('walk', 'cycle', 'drive')`),
    check(
      "field_people_route_chk",
      sql`(${t.motion} is null and ${t.speedMps} is null and ${t.path} is null) or (${t.motion} is not null and ${t.speedMps} > 0 and ${t.speedMps} < 40 and jsonb_typeof(${t.path}) = 'array')`,
    ),
  ],
);

export const communityPosts = pgTable(
  "community_posts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    fieldPersonId: text("field_person_id").references(() => fieldPeople.id, { onDelete: "cascade" }),
    authorName: text("author_name").notNull(),
    authorHandle: text("author_handle").notNull(),
    body: text("body").notNull(),
    stateName: text("state_name"),
    city: text("city"),
    likeCount: integer("like_count").notNull().default(0),
    commentCount: integer("comment_count").notNull().default(0),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("community_posts_created_idx").on(t.createdAt),
    index("community_posts_field_person_idx").on(t.fieldPersonId),
    check("community_posts_body_chk", sql`char_length(${t.body}) between 1 and 2000`),
    check("community_posts_counts_chk", sql`${t.likeCount} >= 0 and ${t.commentCount} >= 0`),
    check(
      "community_posts_author_chk",
      sql`(${t.userId} is not null and ${t.fieldPersonId} is null) or (${t.userId} is null and ${t.fieldPersonId} is not null)`,
    ),
  ],
);

export const postLikes = pgTable(
  "post_likes",
  {
    postId: text("post_id")
      .notNull()
      .references(() => communityPosts.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.postId, t.userId] }), index("post_likes_user_idx").on(t.userId)],
);

export const postComments = pgTable(
  "post_comments",
  {
    id: text("id").primaryKey(),
    postId: text("post_id")
      .notNull()
      .references(() => communityPosts.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("post_comments_post_idx").on(t.postId, t.createdAt),
    check("post_comments_body_chk", sql`char_length(${t.body}) between 1 and 1000`),
  ],
);

export const conversations = pgTable("conversations", {
  id: text("id").primaryKey(),
  pairKey: text("pair_key").notNull().unique(),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const conversationMembers = pgTable(
  "conversation_members",
  {
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    lastReadAt: ts("last_read_at"),
  },
  (t) => [primaryKey({ columns: [t.conversationId, t.userId] }), index("conversation_members_user_idx").on(t.userId)],
);

export const messages = pgTable(
  "messages",
  {
    id: text("id").primaryKey(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    senderId: text("sender_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("messages_conversation_created_idx").on(t.conversationId, t.createdAt),
    check("messages_body_chk", sql`char_length(${t.body}) between 1 and 2000`),
  ],
);

export const accessGrants = pgTable("access_grants", {
  id: text("id").primaryKey(),
  mode: text("mode").notNull(),
  address: text("address"),
  expiresAt: ts("expires_at").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const fieldIdentities = pgTable("field_identities", {
  id: text("id").primaryKey(),
  grantId: text("grant_id")
    .notNull()
    .unique()
    .references(() => accessGrants.id, { onDelete: "cascade" }),
  did: text("did").notNull().unique(),
  displayName: text("display_name").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const fieldCredentials = pgTable(
  "field_credentials",
  {
    id: text("id").primaryKey(),
    identityId: text("identity_id")
      .notNull()
      .references(() => fieldIdentities.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    /** Registry record. The Allora chain does not mint these, so this stays true. */
    isSimulated: boolean("is_simulated").notNull().default(true),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("field_credentials_identity_idx").on(t.identityId),
    check("field_credentials_simulated_chk", sql`${t.isSimulated} = true`),
  ],
);

export const identityTokens = pgTable(
  "identity_tokens",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    kind: text("kind").notNull(),
    isSimulated: boolean("is_simulated").notNull().default(true),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("identity_tokens_user_idx").on(t.userId),
    check("identity_tokens_simulated_chk", sql`${t.isSimulated} = true`),
    check("identity_tokens_kind_chk", sql`${t.kind} = 'simulated_sbt'`),
  ],
);
