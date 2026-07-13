/**
 * Application plane: opportunity graph (territory, zones, venues, roles, templates), candidate
 * guilds and their slots, decision records, generation logs, activity, and idempotency.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  doublePrecision,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type {
  ActivityType,
  AssetCode,
  CandidateStatus,
  DecisionAction,
  GuildMode,
  ResponseSource,
  RiskTier,
  SlotStatus,
} from "@allora-global/shared/domain";
import { user } from "./auth";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const territories = pgTable("territories", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  cellSizeKm: doublePrecision("cell_size_km").notNull(),
  isDemo: boolean("is_demo").notNull().default(true),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const zones = pgTable(
  "zones",
  {
    id: text("id").primaryKey(),
    territoryId: text("territory_id")
      .notNull()
      .references(() => territories.id),
    code: text("code").notNull(),
    name: text("name").notNull(),
    kind: text("kind").notNull(),
    q: integer("q").notNull(),
    r: integer("r").notNull(),
    description: text("description").notNull().default(""),
  },
  (t) => [uniqueIndex("zones_territory_code_uq").on(t.territoryId, t.code), uniqueIndex("zones_axial_uq").on(t.territoryId, t.q, t.r)],
);

export const venues = pgTable(
  "venues",
  {
    id: text("id").primaryKey(),
    territoryId: text("territory_id")
      .notNull()
      .references(() => territories.id),
    zoneId: text("zone_id")
      .notNull()
      .references(() => zones.id),
    name: text("name").notNull(),
    kind: text("kind").notNull(),
    capacity: integer("capacity").notNull(),
    riskTier: text("risk_tier").$type<RiskTier>().notNull(),
    isPublic: boolean("is_public").notNull().default(true),
    accessibility: text("accessibility").notNull().default(""),
    /** Exact meeting point, disclosed only to committed participants after a guild forms. */
    meetingPoint: text("meeting_point").notNull(),
  },
  (t) => [index("venues_zone_idx").on(t.zoneId), check("venues_capacity_chk", sql`${t.capacity} > 0`)],
);

export const roles = pgTable("roles", {
  slug: text("slug").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  modes: text("modes").array().$type<GuildMode[]>().notNull(),
  credentialRequired: boolean("credential_required").notNull().default(false),
});

export interface TemplateRole {
  slug: string;
  min: number;
  max: number;
  mandatory: boolean;
}

/** Per-participant contributions and pools, in base units of the named asset. */
export interface AssetTerms {
  costShare: { asset: AssetCode; amount: string; payee: "venue" | "host" | "mentor" } | null;
  bond: { asset: AssetCode; amount: string; cap: string; waivable: boolean } | null;
  sponsorPool: { asset: AssetCode; amount: string; split: Record<string, number> } | null;
  inferenceFee: { asset: "ALLO"; amount: string };
}

/** Domain-governed decision-policy parameters (paper §5.3, Eq. 5.10). */
export interface TemplatePolicy {
  gain: number;
  loss: number;
  riskAversion: number;
  cvarAlpha: number;
  minProbability: number;
  maxCiWidth: number;
  exploreEpsilon: number;
  activationThreshold: number;
}

export const templates = pgTable(
  "templates",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    version: integer("version").notNull(),
    mode: text("mode").$type<GuildMode>().notNull(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    roles: jsonb("roles").$type<TemplateRole[]>().notNull(),
    minSize: integer("min_size").notNull(),
    maxSize: integer("max_size").notNull(),
    durationMinutes: integer("duration_minutes").notNull(),
    riskTier: text("risk_tier").$type<RiskTier>().notNull(),
    venueKinds: text("venue_kinds").array().notNull(),
    assetTerms: jsonb("asset_terms").$type<AssetTerms>().notNull(),
    policy: jsonb("policy").$type<TemplatePolicy>().notNull(),
    evidenceRule: text("evidence_rule").notNull(),
    outcomeSpec: text("outcome_spec").notNull(),
    disputeWindowMinutes: integer("dispute_window_minutes").notNull(),
    contentHash: text("content_hash").notNull(),
    status: text("status").$type<"active" | "retired">().notNull().default("active"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("templates_slug_version_uq").on(t.slug, t.version), check("templates_size_chk", sql`${t.maxSize} >= ${t.minSize}`)],
);

/** Permitted predictive context X_g: structured features only, never raw text or exact location. */
export type CandidateContext = Record<string, number | string | boolean>;

export const candidates = pgTable(
  "candidates",
  {
    id: text("id").primaryKey(),
    territoryId: text("territory_id")
      .notNull()
      .references(() => territories.id),
    templateId: text("template_id")
      .notNull()
      .references(() => templates.id),
    templateVersion: integer("template_version").notNull(),
    title: text("title").notNull(),
    mode: text("mode").$type<GuildMode>().notNull(),
    status: text("status").$type<CandidateStatus>().notNull(),
    origin: text("origin").$type<"intent" | "proposal" | "simulation_lab">().notNull(),
    originIntentId: text("origin_intent_id"),
    proposerUserId: text("proposer_user_id").references(() => user.id),
    zoneId: text("zone_id")
      .notNull()
      .references(() => zones.id),
    venueId: text("venue_id")
      .notNull()
      .references(() => venues.id),
    scheduledStart: ts("scheduled_start").notNull(),
    scheduledEnd: ts("scheduled_end").notNull(),
    commitmentDeadline: ts("commitment_deadline").notNull(),
    disputeWindowMinutes: integer("dispute_window_minutes").notNull(),
    capacity: integer("capacity").notNull(),
    roles: jsonb("roles").$type<TemplateRole[]>().notNull(),
    assetTerms: jsonb("asset_terms").$type<AssetTerms>().notNull(),
    context: jsonb("context").$type<CandidateContext>().notNull(),
    outcomeSpec: text("outcome_spec").notNull(),
    contentHash: text("content_hash").notNull(),
    nonce: text("nonce").notNull(),
    isMaterial: boolean("is_material").notNull(),
    isSimulated: boolean("is_simulated").notNull().default(false),
    version: integer("version").notNull().default(1),
    formedAt: ts("formed_at"),
    failedAt: ts("failed_at"),
    cancelledAt: ts("cancelled_at"),
    completedAt: ts("completed_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("candidates_status_deadline_idx").on(t.status, t.commitmentDeadline),
    index("candidates_proposer_idx").on(t.proposerUserId),
    index("candidates_territory_idx").on(t.territoryId, t.createdAt),
    uniqueIndex("candidates_nonce_uq").on(t.nonce),
    check("candidates_schedule_chk", sql`${t.scheduledEnd} > ${t.scheduledStart} and ${t.commitmentDeadline} <= ${t.scheduledStart}`),
  ],
);

export const candidateSlots = pgTable(
  "candidate_slots",
  {
    id: text("id").primaryKey(),
    candidateId: text("candidate_id")
      .notNull()
      .references(() => candidates.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id),
    roleSlug: text("role_slug")
      .notNull()
      .references(() => roles.slug),
    mandatory: boolean("mandatory").notNull(),
    status: text("status").$type<SlotStatus>().notNull(),
    acceptanceEstimate: doublePrecision("acceptance_estimate").notNull(),
    reciprocalScore: doublePrecision("reciprocal_score").notNull(),
    responseSource: text("response_source").$type<ResponseSource>(),
    respondedAt: ts("responded_at"),
    commitmentHash: text("commitment_hash"),
    walletAddress: text("wallet_address"),
    walletPubKey: text("wallet_pub_key"),
    walletSignature: text("wallet_signature"),
    simulatedResponseAt: ts("simulated_response_at"),
    attended: boolean("attended"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("candidate_slots_member_uq").on(t.candidateId, t.userId),
    index("candidate_slots_user_idx").on(t.userId, t.status),
    index("candidate_slots_sim_idx").on(t.status, t.simulatedResponseAt),
  ],
);

export const generationLogs = pgTable(
  "generation_logs",
  {
    id: text("id").primaryKey(),
    territoryId: text("territory_id")
      .notNull()
      .references(() => territories.id),
    triggeredBy: text("triggered_by").references(() => user.id),
    origin: text("origin").notNull(),
    considered: integer("considered").notNull(),
    feasible: integer("feasible").notNull(),
    generated: integer("generated").notNull(),
    rejections: jsonb("rejections").$type<Record<string, number>>().notNull(),
    candidateIds: text("candidate_ids").array().notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("generation_logs_territory_idx").on(t.territoryId, t.createdAt)],
);

export interface EligibilityCheck {
  predicate: string;
  passed: boolean;
  detail: string;
}

export const decisions = pgTable(
  "decisions",
  {
    id: text("id").primaryKey(),
    candidateId: text("candidate_id")
      .notNull()
      .unique()
      .references(() => candidates.id, { onDelete: "cascade" }),
    inferenceRecordId: text("inference_record_id"),
    policyVersion: text("policy_version").notNull(),
    eligibility: jsonb("eligibility").$type<EligibilityCheck[]>().notNull(),
    probability: doublePrecision("probability"),
    probabilityLower: doublePrecision("probability_lower"),
    ciWidth: doublePrecision("ci_width"),
    expectedGain: doublePrecision("expected_gain"),
    cvar: doublePrecision("cvar"),
    score: doublePrecision("score"),
    action: text("action").$type<DecisionAction>().notNull(),
    propensity: doublePrecision("propensity").notNull(),
    explorationDraw: doublePrecision("exploration_draw"),
    reasons: jsonb("reasons").$type<string[]>().notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [check("decisions_propensity_chk", sql`${t.propensity} > 0 and ${t.propensity} <= 1`)],
);

export const activityEvents = pgTable(
  "activity_events",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    type: text("type").$type<ActivityType>().notNull(),
    subjectType: text("subject_type").notNull(),
    subjectId: text("subject_id").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    isSimulated: boolean("is_simulated").notNull().default(false),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("activity_user_idx").on(t.userId, t.createdAt), index("activity_subject_idx").on(t.subjectType, t.subjectId)],
);

export const idempotencyKeys = pgTable(
  "idempotency_keys",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    scope: text("scope").notNull(),
    key: text("key").notNull(),
    requestHash: text("request_hash").notNull(),
    responseStatus: integer("response_status"),
    responseBody: jsonb("response_body"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.scope, t.key] })],
);
