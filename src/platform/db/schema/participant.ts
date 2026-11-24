/**
 * Participant plane: identity, boundaries, declared roles, wallets, and private intent.
 * Free-text notes and exact boundaries never leave this plane except as structured, expiring features.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  doublePrecision,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { AssetCode, GuildMode, IntentStatus, RiskTier, WalletProvider } from "@allora-global/shared/domain";
import type { NotificationSettings, PrivacySettings } from "@allora-global/shared/social";
import { user } from "./auth";
import { roles } from "./application";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

/** Hidden behavioural parameters for seeded demo participants; read only by the participant simulator. */
export interface DemoTraits {
  acceptanceBias: number;
  costSensitivity: number;
  reliability: number;
  preferredHours: [number, number];
}

export const profiles = pgTable(
  "profiles",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    handle: text("handle").notNull().unique(),
    bio: text("bio").notNull().default(""),
    /** Chosen file in the portrait library. Empty until the member picks one. */
    avatarKey: text("avatar_key"),
    /** Where the member really is. Matching, nearby suggestions and People on Earth all read this one place. */
    placeLat: doublePrecision("place_lat"),
    placeLon: doublePrecision("place_lon"),
    placeLabel: text("place_label"),
    placeCity: text("place_city"),
    placeState: text("place_state"),
    placeStreet: text("place_street"),
    travelRadiusKm: doublePrecision("travel_radius_km").notNull().default(3),
    maxRiskTier: text("max_risk_tier").$type<RiskTier>().notNull().default("low"),
    ageConfirmedAt: ts("age_confirmed_at"),
    onboardedAt: ts("onboarded_at"),
    isDemo: boolean("is_demo").notNull().default(false),
    demoTraits: jsonb("demo_traits").$type<DemoTraits>(),
    headline: text("headline").notNull().default(""),
    pronouns: text("pronouns").notNull().default(""),
    interests: text("interests").array().notNull().default(sql`'{}'::text[]`),
    languages: text("languages").array().notNull().default(sql`'{}'::text[]`),
    links: jsonb("links").$type<Record<string, string>>().notNull().default({}),
    bannerKey: text("banner_key"),
    phone: text("phone"),
    phoneVerifiedAt: ts("phone_verified_at"),
    privacy: jsonb("privacy").$type<Partial<PrivacySettings>>().notNull().default({}),
    notify: jsonb("notify").$type<Partial<NotificationSettings>>().notNull().default({}),
    /** Seeded community members shown so a new deployment is not empty. Nobody signs in as them. */
    isShowcase: boolean("is_showcase").notNull().default(false),
    xp: integer("xp").notNull().default(0),
    foresight: integer("foresight").notNull().default(0),
    lastActiveAt: ts("last_active_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("profiles_xp_idx").on(t.xp),
    index("profiles_foresight_idx").on(t.foresight),
    check("profiles_risk_tier_chk", sql`${t.maxRiskTier} in ('low','moderate','high')`),
    check("profiles_radius_chk", sql`${t.travelRadiusKm} > 0 and ${t.travelRadiusKm} <= 50`),
    check(
      "profiles_place_chk",
      sql`(${t.placeLat} is null and ${t.placeLon} is null and ${t.placeLabel} is null) or (${t.placeLat} between -90 and 90 and ${t.placeLon} between -180 and 180 and char_length(${t.placeLabel}) between 2 and 240)`,
    ),
  ],
);

export const participantRoles = pgTable(
  "participant_roles",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    roleSlug: text("role_slug")
      .notNull()
      .references(() => roles.slug),
    attestation: text("attestation").$type<"self" | "verified">().notNull().default("self"),
    successes: integer("successes").notNull().default(0),
    failures: integer("failures").notNull().default(0),
    lastOutcomeAt: ts("last_outcome_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.roleSlug] }), index("participant_roles_role_idx").on(t.roleSlug)],
);

export const blocks = pgTable(
  "blocks",
  {
    blockerId: text("blocker_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    blockedId: text("blocked_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.blockerId, t.blockedId] }),
    check("blocks_not_self_chk", sql`${t.blockerId} <> ${t.blockedId}`),
  ],
);

export const walletLinks = pgTable(
  "wallet_links",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    address: text("address").notNull(),
    provider: text("provider").$type<WalletProvider>().notNull(),
    pubKey: text("pub_key").notNull(),
    chainId: text("chain_id").notNull(),
    verifiedAt: ts("verified_at").notNull(),
    revokedAt: ts("revoked_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("wallet_links_active_address_uq").on(t.address).where(sql`${t.revokedAt} is null`),
    index("wallet_links_user_idx").on(t.userId),
  ],
);

export const walletChallenges = pgTable(
  "wallet_challenges",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    address: text("address").notNull(),
    provider: text("provider").$type<WalletProvider>().notNull(),
    chainId: text("chain_id").notNull(),
    nonce: text("nonce").notNull().unique(),
    message: text("message").notNull(),
    issuedAt: ts("issued_at").notNull(),
    expiresAt: ts("expires_at").notNull(),
    consumedAt: ts("consumed_at"),
  },
  (t) => [index("wallet_challenges_user_idx").on(t.userId, t.issuedAt)],
);

export const intents = pgTable(
  "intents",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    mode: text("mode").$type<GuildMode>().notNull(),
    rolesOffered: text("roles_offered").array().notNull(),
    templateInterests: text("template_interests").array().notNull().default(sql`'{}'::text[]`),
    windowStart: ts("window_start").notNull(),
    windowEnd: ts("window_end").notNull(),
    /** Where the member wants it to happen: a real city, optionally a street or spot. */
    placeLabel: text("place_label").notNull(),
    city: text("city"),
    state: text("state"),
    street: text("street"),
    /** Null only for simulated practice partners, who are placed near whoever is asking. */
    lat: doublePrecision("lat"),
    lon: doublePrecision("lon"),
    radiusKm: doublePrecision("radius_km").notNull(),
    budgetAsset: text("budget_asset").$type<AssetCode>(),
    budgetAmount: numeric("budget_amount", { precision: 78, scale: 0 }),
    maxGroupSize: integer("max_group_size"),
    note: text("note").notNull().default(""),
    parsedBy: text("parsed_by").$type<"manual" | "local_parser" | "ai_provider">().notNull().default("manual"),
    status: text("status").$type<IntentStatus>().notNull().default("active"),
    expiresAt: ts("expires_at").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("intents_pool_idx").on(t.status, t.mode),
    index("intents_user_idx").on(t.userId, t.createdAt),
    check("intents_window_chk", sql`${t.windowEnd} > ${t.windowStart}`),
    check("intents_point_chk", sql`(${t.lat} is null) = (${t.lon} is null)`),
    check("intents_status_chk", sql`${t.status} in ('active','withdrawn','expired')`),
  ],
);
