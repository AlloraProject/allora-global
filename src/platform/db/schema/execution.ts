/**
 * Execution plane: Guild Vaults (state, per-asset totals, ledger entries, transitions), simulated
 * custody accounts, network operations (ALLO transactions), outcomes, and disputes.
 */
import { sql } from "drizzle-orm";
import {
  bigint,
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
import type {
  AssetCode,
  DisputeStatus,
  ExecutionMode,
  OperationKind,
  OperationStatus,
  OutcomeStatus,
  VaultEntryKind,
  VaultState,
} from "@allora-global/shared/domain";
import { user } from "./auth";
import { candidates } from "./application";
import { topics } from "./intelligence";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const amount = (name: string) => numeric(name, { precision: 78, scale: 0 });

export const vaults = pgTable(
  "vaults",
  {
    id: text("id").primaryKey(),
    candidateId: text("candidate_id")
      .notNull()
      .unique()
      .references(() => candidates.id, { onDelete: "cascade" }),
    state: text("state").$type<VaultState>().notNull(),
    executionMode: text("execution_mode").$type<ExecutionMode>().notNull(),
    custody: text("custody").$type<"ledger_simulation">().notNull(),
    activationThreshold: doublePrecision("activation_threshold").notNull(),
    inferenceRecordId: text("inference_record_id"),
    fundingDeadline: ts("funding_deadline").notNull(),
    submissionDeadline: ts("submission_deadline").notNull(),
    disputeEndsAt: ts("dispute_ends_at"),
    version: integer("version").notNull().default(1),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("vaults_state_idx").on(t.state),
    check("vaults_state_chk", sql`${t.state} in ('created','funded','active','submitted','settled','refunded','disputed')`),
  ],
);

export const vaultBalances = pgTable(
  "vault_balances",
  {
    vaultId: text("vault_id")
      .notNull()
      .references(() => vaults.id, { onDelete: "cascade" }),
    asset: text("asset").$type<AssetCode>().notNull(),
    deposits: amount("deposits").notNull().default("0"),
    payouts: amount("payouts").notNull().default("0"),
    refunds: amount("refunds").notNull().default("0"),
    fees: amount("fees").notNull().default("0"),
    balance: amount("balance").notNull().default("0"),
  },
  (t) => [
    primaryKey({ columns: [t.vaultId, t.asset] }),
    check("vault_balances_conservation_chk", sql`${t.deposits} = ${t.payouts} + ${t.refunds} + ${t.fees} + ${t.balance}`),
    check("vault_balances_nonnegative_chk", sql`${t.balance} >= 0`),
  ],
);

export const vaultEntries = pgTable(
  "vault_entries",
  {
    id: text("id").primaryKey(),
    vaultId: text("vault_id")
      .notNull()
      .references(() => vaults.id, { onDelete: "cascade" }),
    asset: text("asset").$type<AssetCode>().notNull(),
    kind: text("kind").$type<VaultEntryKind>().notNull(),
    amount: amount("amount").notNull(),
    partyUserId: text("party_user_id").references(() => user.id),
    counterparty: text("counterparty").notNull(),
    operationId: text("operation_id"),
    idempotencyKey: text("idempotency_key").notNull(),
    note: text("note").notNull().default(""),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("vault_entries_idempotency_uq").on(t.vaultId, t.idempotencyKey),
    index("vault_entries_vault_idx").on(t.vaultId, t.createdAt),
    check("vault_entries_positive_chk", sql`${t.amount} > 0`),
  ],
);

export const vaultTransitions = pgTable(
  "vault_transitions",
  {
    id: text("id").primaryKey(),
    vaultId: text("vault_id")
      .notNull()
      .references(() => vaults.id, { onDelete: "cascade" }),
    fromState: text("from_state").$type<VaultState>().notNull(),
    toState: text("to_state").$type<VaultState>().notNull(),
    predicates: jsonb("predicates").$type<Array<{ predicate: string; passed: boolean; detail: string }>>().notNull(),
    actor: text("actor").$type<"system" | "user">().notNull(),
    actorUserId: text("actor_user_id").references(() => user.id),
    reason: text("reason").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("vault_transitions_vault_idx").on(t.vaultId, t.createdAt)],
);

/** Simulated custody balances per user. Credited only by the simulation faucet, never presented as on-chain funds. */
export const simulatedAccounts = pgTable(
  "simulated_accounts",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    asset: text("asset").$type<AssetCode>().notNull(),
    balance: amount("balance").notNull().default("0"),
    lastFaucetAt: ts("last_faucet_at"),
  },
  (t) => [primaryKey({ columns: [t.userId, t.asset] }), check("simulated_accounts_nonnegative_chk", sql`${t.balance} >= 0`)],
);

export interface PreparedMessage {
  typeUrl: string;
  value: Record<string, string>;
  memo: string;
  chainId: string;
  gasPrice: string;
}

export const operations = pgTable(
  "operations",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").$type<OperationKind>().notNull(),
    executionMode: text("execution_mode").$type<ExecutionMode>().notNull(),
    status: text("status").$type<OperationStatus>().notNull(),
    chainId: text("chain_id"),
    fromAddress: text("from_address"),
    target: jsonb("target").$type<Record<string, string | number>>().notNull(),
    asset: text("asset").$type<AssetCode>().notNull(),
    amount: amount("amount").notNull(),
    memo: text("memo").notNull().default(""),
    preparedMessage: jsonb("prepared_message").$type<PreparedMessage | null>(),
    txHash: text("tx_hash"),
    blockHeight: bigint("block_height", { mode: "number" }),
    feeAmount: amount("fee_amount"),
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    idempotencyKey: text("idempotency_key").notNull(),
    verificationAttempts: integer("verification_attempts").notNull().default(0),
    submittedAt: ts("submitted_at"),
    confirmedAt: ts("confirmed_at"),
    expiresAt: ts("expires_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("operations_idempotency_uq").on(t.userId, t.idempotencyKey),
    uniqueIndex("operations_tx_hash_uq").on(t.txHash),
    index("operations_user_idx").on(t.userId, t.createdAt),
    index("operations_status_idx").on(t.status),
    check("operations_amount_chk", sql`${t.amount} > 0`),
  ],
);

export interface OutcomeEvidence {
  rule: string;
  roleCoverage: Array<{ role: string; required: number; committed: number }>;
  committedSlots: number;
  simulatedCommitments: number;
  vaultState: VaultState | null;
  deadline: string;
}

export const outcomes = pgTable(
  "outcomes",
  {
    id: text("id").primaryKey(),
    candidateId: text("candidate_id")
      .notNull()
      .unique()
      .references(() => candidates.id, { onDelete: "cascade" }),
    topicId: text("topic_id")
      .notNull()
      .references(() => topics.id),
    value: doublePrecision("value").notNull(),
    evidence: jsonb("evidence").$type<OutcomeEvidence>().notNull(),
    evidenceHash: text("evidence_hash").notNull(),
    containsSimulatedEvidence: boolean("contains_simulated_evidence").notNull(),
    status: text("status").$type<OutcomeStatus>().notNull(),
    disputeEndsAt: ts("dispute_ends_at").notNull(),
    finalizedAt: ts("finalized_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("outcomes_status_idx").on(t.status, t.disputeEndsAt)],
);

export const disputes = pgTable(
  "disputes",
  {
    id: text("id").primaryKey(),
    candidateId: text("candidate_id")
      .notNull()
      .references(() => candidates.id, { onDelete: "cascade" }),
    outcomeId: text("outcome_id").references(() => outcomes.id),
    vaultId: text("vault_id").references(() => vaults.id),
    raisedBy: text("raised_by")
      .notNull()
      .references(() => user.id),
    reason: text("reason").notNull(),
    status: text("status").$type<DisputeStatus>().notNull().default("open"),
    resolutionNote: text("resolution_note"),
    resolvedBy: text("resolved_by").references(() => user.id),
    createdAt: ts("created_at").notNull().defaultNow(),
    resolvedAt: ts("resolved_at"),
  },
  (t) => [
    index("disputes_candidate_idx").on(t.candidateId),
    uniqueIndex("disputes_one_open_per_candidate_uq").on(t.candidateId).where(sql`${t.status} = 'open'`),
  ],
);

export const topicFunding = pgTable(
  "topic_funding",
  {
    id: text("id").primaryKey(),
    topicId: text("topic_id")
      .notNull()
      .references(() => topics.id),
    operationId: text("operation_id"),
    source: text("source").$type<"operation" | "vault_fee" | "application">().notNull(),
    executionMode: text("execution_mode").$type<ExecutionMode>().notNull(),
    amount: amount("amount").notNull(),
    candidateId: text("candidate_id"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("topic_funding_topic_idx").on(t.topicId, t.createdAt)],
);
