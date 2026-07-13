import { eq } from "drizzle-orm";
import { ASSETS, formatUnits, type AssetCode } from "@allora-global/shared/domain";
import type { candidateSlots, candidates } from "../platform/db/schema";
import { user } from "../platform/db/schema";
import type { AppDeps } from "../platform/context";

type CandidateRow = typeof candidates.$inferSelect;
type SlotRow = typeof candidateSlots.$inferSelect;

/** Signed text a participant's wallet signs to commit to a material guild (ADR-036 payload). */
export function commitmentMessage(candidate: CandidateRow, slot: Pick<SlotRow, "id" | "roleSlug">): string {
  const terms = candidate.assetTerms;
  const amount = (t: { asset: AssetCode; amount: string } | null) => (t ? `${formatUnits(t.amount, ASSETS[t.asset].decimals)} ${ASSETS[t.asset].symbol}` : "none");
  return [
    "Allora Global guild commitment",
    `Guild: ${candidate.title}`,
    `Candidate: ${candidate.id}`,
    `Content hash: ${candidate.contentHash}`,
    `Slot: ${slot.id}`,
    `Role: ${slot.roleSlug}`,
    `Cost share: ${amount(terms.costShare)}`,
    `Bond: ${amount(terms.bond)}`,
    `Starts: ${candidate.scheduledStart.toISOString()}`,
    `Commitment deadline: ${candidate.commitmentDeadline.toISOString()}`,
    `Nonce: ${candidate.nonce}`,
  ].join("\n");
}

export async function isSteward(deps: AppDeps, userId: string): Promise<boolean> {
  const [u] = await deps.db.select({ email: user.email }).from(user).where(eq(user.id, userId)).limit(1);
  return Boolean(u && deps.config.stewardEmails.has(u.email.toLowerCase()));
}
