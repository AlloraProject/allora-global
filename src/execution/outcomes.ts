/**
 * Outcomes for the formation topic. Evidence is the set of signed commitments plus the vault state
 * (research paper Table 10). An outcome is provisional until the truth lag (deadline + dispute
 * window) passes without an open dispute; only final outcomes are scored (paper §6.2).
 */
import { and, eq, inArray, lte } from "drizzle-orm";
import type { Database, DbExecutor } from "../platform/db/client";
import { candidateSlots, candidates, disputes, inferenceRecords, outcomes, vaults, type OutcomeEvidence } from "../platform/db/schema";
import { contentHash } from "../platform/crypto";
import { uuidv7 } from "../platform/ids";
import { recordActivity } from "../application/activity";
import { scoreInference } from "../intelligence/scoring";
import { getFormationTopic } from "../intelligence/topic";

type CandidateRow = typeof candidates.$inferSelect;
type SlotRow = typeof candidateSlots.$inferSelect;

export const FORMATION_EVIDENCE_RULE =
  "Formed when every mandatory role reaches its minimum signed commitments before the deadline; material guilds additionally require an active Guild Vault.";

export function buildEvidence(candidate: CandidateRow, slots: SlotRow[], vaultState: OutcomeEvidence["vaultState"]): OutcomeEvidence {
  const accepted = slots.filter((s) => s.status === "accepted");
  return {
    rule: FORMATION_EVIDENCE_RULE,
    roleCoverage: candidate.roles
      .filter((r) => r.mandatory)
      .map((r) => ({ role: r.slug, required: r.min, committed: accepted.filter((s) => s.roleSlug === r.slug).length })),
    committedSlots: accepted.length,
    simulatedCommitments: accepted.filter((s) => s.responseSource === "simulated_participant").length,
    vaultState,
    deadline: candidate.commitmentDeadline.toISOString(),
  };
}

/** Insert the formation outcome once per candidate (later calls are no-ops). */
export async function recordOutcome(
  db: DbExecutor,
  args: { candidate: CandidateRow; slots: SlotRow[]; value: 0 | 1; vaultState: OutcomeEvidence["vaultState"]; disputeWindowMs: number; now: Date },
): Promise<void> {
  const topic = await getFormationTopic(db);
  const evidence = buildEvidence(args.candidate, args.slots, args.vaultState);
  const truthAt = Math.max(args.candidate.commitmentDeadline.getTime(), args.now.getTime());
  const containsSimulated = args.candidate.isSimulated || evidence.simulatedCommitments > 0;
  const inserted = await db
    .insert(outcomes)
    .values({
      id: uuidv7(args.now.getTime()),
      candidateId: args.candidate.id,
      topicId: topic.id,
      value: args.value,
      evidence,
      evidenceHash: contentHash(evidence),
      containsSimulatedEvidence: containsSimulated,
      status: "provisional",
      disputeEndsAt: new Date(truthAt + args.disputeWindowMs),
    })
    .onConflictDoNothing({ target: outcomes.candidateId })
    .returning({ id: outcomes.id });
  if (inserted.length > 0 && !args.candidate.isSimulated) {
    const participants = args.slots.filter((s) => s.status !== "proposed").map((s) => s.userId);
    await recordActivity(
      db,
      [...new Set([...participants, args.candidate.proposerUserId].filter((u): u is string => Boolean(u)))].map((userId) => ({
        userId,
        type: "outcome.recorded" as const,
        subjectType: "candidate",
        subjectId: args.candidate.id,
        payload: { value: args.value },
        isSimulated: containsSimulated,
      })),
    );
  }
}

/** Finalize provisional outcomes whose truth lag has passed and run the reputer step for each. */
export async function finalizeDueOutcomes(db: Database, now: Date, limit = 25): Promise<number> {
  const due = await db
    .select()
    .from(outcomes)
    .where(and(eq(outcomes.status, "provisional"), lte(outcomes.disputeEndsAt, now)))
    .limit(limit);
  let finalized = 0;
  for (const outcome of due) {
    const done = await db.transaction((tx) => finalizeOutcome(tx, outcome.id, now));
    if (done) finalized += 1;
  }
  return finalized;
}

/** Make one provisional outcome final (unless disputed) and score its inference records. */
export async function finalizeOutcome(db: DbExecutor, outcomeId: string, now: Date): Promise<boolean> {
  const [open] = await db
    .select({ id: disputes.id })
    .from(disputes)
    .where(and(eq(disputes.outcomeId, outcomeId), eq(disputes.status, "open")))
    .limit(1);
  if (open) return false;
  const [outcome] = await db
    .update(outcomes)
    .set({ status: "final", finalizedAt: now })
    .where(and(eq(outcomes.id, outcomeId), eq(outcomes.status, "provisional")))
    .returning();
  if (!outcome) return false;
  const topic = await getFormationTopic(db);
  const records = await db
    .select()
    .from(inferenceRecords)
    .where(and(eq(inferenceRecords.candidateId, outcome.candidateId), eq(inferenceRecords.status, "complete")));
  for (const record of records) {
    await scoreInference(db, topic, record, outcome.value, outcome.containsSimulatedEvidence);
  }
  const [candidate] = await db.select().from(candidates).where(eq(candidates.id, outcome.candidateId)).limit(1);
  if (candidate && !candidate.isSimulated) {
    const slots = await db.select().from(candidateSlots).where(eq(candidateSlots.candidateId, outcome.candidateId));
    const people = [...new Set([...slots.filter((s) => s.status !== "proposed").map((s) => s.userId), candidate.proposerUserId].filter((u): u is string => Boolean(u)))];
    await recordActivity(
      db,
      people.map((userId) => ({
        userId,
        type: "outcome.finalized" as const,
        subjectType: "candidate",
        subjectId: outcome.candidateId,
        payload: { value: outcome.value, scored: records.length > 0 },
        isSimulated: outcome.containsSimulatedEvidence,
      })),
    );
  }
  return true;
}

export async function openOutcomeDispute(db: DbExecutor, outcomeId: string): Promise<void> {
  await db.update(outcomes).set({ status: "disputed" }).where(eq(outcomes.id, outcomeId));
}

/** Upheld disputes void the outcome (never scored); rejected ones return it to provisional. */
export async function resolveOutcomeDispute(db: DbExecutor, outcomeId: string, upheld: boolean): Promise<void> {
  await db
    .update(outcomes)
    .set(upheld ? { status: "void" } : { status: "provisional" })
    .where(and(eq(outcomes.id, outcomeId), eq(outcomes.status, "disputed")));
}

export async function outcomesForCandidates(db: DbExecutor, candidateIds: string[]) {
  if (candidateIds.length === 0) return [];
  return db.select().from(outcomes).where(inArray(outcomes.candidateId, candidateIds));
}

export async function vaultStateFor(db: DbExecutor, candidateId: string) {
  const [row] = await db.select({ state: vaults.state }).from(vaults).where(eq(vaults.candidateId, candidateId)).limit(1);
  return row?.state ?? null;
}
