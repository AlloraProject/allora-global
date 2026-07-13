/**
 * Intelligence plane: topic specifications, worker state (regrets, learned parameters, per-context
 * losses), immutable inference records, and reputer scoring results.
 */
import { sql } from "drizzle-orm";
import {
  bigint,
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
import type { InferenceProvider } from "@allora-global/shared/domain";
import { candidates } from "./application";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export interface TopicParams {
  pNorm: number;
  cNorm: number;
  epsilon: number;
  alphaRegret: number;
  kappa: number;
  omega: number;
}

export const topics = pgTable(
  "topics",
  {
    id: text("id").primaryKey(),
    key: text("key").notNull(),
    version: integer("version").notNull(),
    name: text("name").notNull(),
    target: text("target").notNull(),
    unit: text("unit").notNull(),
    loss: text("loss").notNull(),
    truthLagRule: text("truth_lag_rule").notNull(),
    contextSchema: jsonb("context_schema").$type<string[]>().notNull(),
    prohibitedInputs: jsonb("prohibited_inputs").$type<string[]>().notNull(),
    evidenceRule: text("evidence_rule").notNull(),
    decisionUse: text("decision_use").notNull(),
    params: jsonb("params").$type<TopicParams>().notNull(),
    contentHash: text("content_hash").notNull(),
    /** EMA of the network's log Brier loss; exp() of it is used as L_{i−1} (whitepaper Eq. 4). */
    networkLogLossEma: doublePrecision("network_log_loss_ema"),
    resolvedCount: integer("resolved_count").notNull().default(0),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("topics_key_version_uq").on(t.key, t.version)],
);

export const topicWorkers = pgTable(
  "topic_workers",
  {
    id: text("id").primaryKey(),
    topicId: text("topic_id")
      .notNull()
      .references(() => topics.id),
    key: text("key").notNull(),
    name: text("name").notNull(),
    kind: text("kind").$type<"inferer" | "forecaster">().notNull(),
    specialization: text("specialization").notNull(),
    description: text("description").notNull(),
    modelVersion: text("model_version").notNull(),
    params: jsonb("params").$type<Record<string, number>>().notNull().default({}),
    regret: doublePrecision("regret").notNull().default(0),
    naiveRegret: doublePrecision("naive_regret").notNull().default(0),
    meanLoss: doublePrecision("mean_loss"),
    scoredCount: integer("scored_count").notNull().default(0),
    lastScore: doublePrecision("last_score"),
    recentScores: jsonb("recent_scores").$type<number[]>().notNull().default([]),
    active: boolean("active").notNull().default(true),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("topic_workers_key_uq").on(t.topicId, t.key), check("topic_workers_kind_chk", sql`${t.kind} in ('inferer','forecaster')`)],
);

export const workerContextStats = pgTable(
  "worker_context_stats",
  {
    workerId: text("worker_id")
      .notNull()
      .references(() => topicWorkers.id),
    contextKey: text("context_key").notNull(),
    n: integer("n").notNull().default(0),
    lossEma: doublePrecision("loss_ema").notNull(),
  },
  (t) => [primaryKey({ columns: [t.workerId, t.contextKey] })],
);

export interface InfererRecord {
  key: string;
  value: number;
  weight: number;
  naiveWeight: number;
  regret: number;
}
export interface ForecasterRecord {
  key: string;
  value: number;
  weight: number;
  regret: number;
  forecastedLosses: Record<string, number>;
  infererWeights: Record<string, number>;
}

export const inferenceRecords = pgTable(
  "inference_records",
  {
    id: text("id").primaryKey(),
    topicId: text("topic_id")
      .notNull()
      .references(() => topics.id),
    candidateId: text("candidate_id")
      .notNull()
      .references(() => candidates.id, { onDelete: "cascade" }),
    epoch: integer("epoch").notNull(),
    provider: text("provider").$type<InferenceProvider>().notNull(),
    network: text("network").notNull(),
    alloraTopicId: integer("allora_topic_id"),
    alloraBlockHeight: bigint("allora_block_height", { mode: "number" }),
    status: text("status").$type<"complete" | "pending_network" | "failed">().notNull(),
    value: doublePrecision("value"),
    naiveValue: doublePrecision("naive_value"),
    contextPoolValue: doublePrecision("context_pool_value"),
    equalValue: doublePrecision("equal_value"),
    confidenceInterval: jsonb("confidence_interval").$type<Array<{ percentile: number; value: number }>>().notNull().default([]),
    inferers: jsonb("inferers").$type<InfererRecord[]>().notNull().default([]),
    forecasters: jsonb("forecasters").$type<ForecasterRecord[]>().notNull().default([]),
    secondary: jsonb("secondary")
      .$type<{
        oneOutInferers: Record<string, number>;
        oneOutForecasters: Record<string, number>;
        oneInForecasters: Record<string, number>;
      }>()
      .notNull()
      .default({ oneOutInferers: {}, oneOutForecasters: {}, oneInForecasters: {} }),
    diagnostics: jsonb("diagnostics").$type<Record<string, number | string | null>>().notNull().default({}),
    featureSnapshot: jsonb("feature_snapshot").$type<Record<string, number | string | boolean>>().notNull(),
    recordHash: text("record_hash").notNull(),
    signature: text("signature"),
    signerKeyId: text("signer_key_id"),
    isSimulated: boolean("is_simulated").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("inference_records_candidate_idx").on(t.candidateId), index("inference_records_topic_idx").on(t.topicId, t.createdAt)],
);

export const topicScores = pgTable(
  "topic_scores",
  {
    id: text("id").primaryKey(),
    topicId: text("topic_id")
      .notNull()
      .references(() => topics.id),
    inferenceRecordId: text("inference_record_id")
      .notNull()
      .unique()
      .references(() => inferenceRecords.id, { onDelete: "cascade" }),
    candidateId: text("candidate_id")
      .notNull()
      .references(() => candidates.id, { onDelete: "cascade" }),
    outcome: doublePrecision("outcome").notNull(),
    losses: jsonb("losses")
      .$type<{
        network: number;
        naive: number;
        equal: number;
        contextPool: number;
        inferers: Record<string, number>;
        forecasters: Record<string, number>;
      }>()
      .notNull(),
    performanceScores: jsonb("performance_scores")
      .$type<{ inferers: Record<string, number>; forecasters: Record<string, number> }>()
      .notNull(),
    rewardFractions: jsonb("reward_fractions")
      .$type<{ inferers: Record<string, number>; forecasters: Record<string, number> }>()
      .notNull(),
    regretsAfter: jsonb("regrets_after").$type<Record<string, number>>().notNull(),
    isSimulated: boolean("is_simulated").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("topic_scores_topic_idx").on(t.topicId, t.createdAt)],
);
