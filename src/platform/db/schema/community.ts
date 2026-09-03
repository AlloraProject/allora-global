/**
 * Field and identity additions. Demo map markers and demo posts are not stored here.
 * Identity tokens are always simulated: the database rejects any row that claims otherwise,
 * because the Allora chain does not issue these tokens.
 */
import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./auth";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const communityPosts = pgTable(
  "community_posts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    authorName: text("author_name").notNull(),
    authorHandle: text("author_handle").notNull(),
    body: text("body").notNull(),
    stateName: text("state_name"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("community_posts_created_idx").on(t.createdAt),
    check("community_posts_body_chk", sql`char_length(${t.body}) between 1 and 500`),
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
