/**
 * Guild Vault (research paper §7.2). A versioned state machine over a per-asset ledger:
 * every movement is an idempotent entry, per-asset totals are updated in the same transaction, and
 * the database enforces Σ deposits = Σ payouts + Σ refunds + fees + balance (Eq. 7.3) with balance ≥ 0.
 *
 * Custody is a simulated ledger. The Allora chain does not host general-purpose contracts, so a
 * production vault needs a contract or escrow on a chain that does; that adapter is not built yet
 * and every vault is labelled `custody: ledger_simulation`.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { canTransition, isConserved, type AssetCode, type VaultState } from "@allora-global/shared/domain";
import type { VaultDto } from "@allora-global/shared/contracts";
import type { DbExecutor } from "../platform/db/client";
import {
  candidateSlots,
  type candidates,
  operations,
  profiles,
  simulatedAccounts,
  topicFunding,
  vaultBalances,
  vaultEntries,
  vaultTransitions,
  vaults,
  type AssetTerms,
} from "../platform/db/schema";
import { errors } from "../platform/errors";
import { uuidv7 } from "../platform/ids";
import { recordActivity } from "../application/activity";

type VaultRow = typeof vaults.$inferSelect;
type CandidateRow = typeof candidates.$inferSelect;
type SlotRow = typeof candidateSlots.$inferSelect;
export type Predicate = { predicate: string; passed: boolean; detail: string };

export function isMaterialTerms(terms: AssetTerms): boolean {
  return Boolean(
    (terms.costShare && BigInt(terms.costShare.amount) > 0n) ||
      (terms.bond && BigInt(terms.bond.amount) > 0n) ||
      (terms.sponsorPool && BigInt(terms.sponsorPool.amount) > 0n),
  );
}

/** What an accepted participant must deposit, per asset. */
export function participantObligations(terms: AssetTerms): Array<{ asset: AssetCode; kind: "costShare" | "bond"; amount: bigint }> {
  const list: Array<{ asset: AssetCode; kind: "costShare" | "bond"; amount: bigint }> = [];
  if (terms.costShare && BigInt(terms.costShare.amount) > 0n) list.push({ asset: terms.costShare.asset, kind: "costShare", amount: BigInt(terms.costShare.amount) });
  if (terms.bond && BigInt(terms.bond.amount) > 0n) list.push({ asset: terms.bond.asset, kind: "bond", amount: BigInt(terms.bond.amount) });
  return list;
}

export async function lockVault(db: DbExecutor, vaultId: string): Promise<VaultRow> {
  const result = await db.execute<Record<string, unknown>>(sql`select id from ${vaults} where ${vaults.id} = ${vaultId} for update`);
  if (result.rows.length === 0) throw errors.notFound("Guild Vault");
  const [row] = await db.select().from(vaults).where(eq(vaults.id, vaultId)).limit(1);
  return row!;
}

export async function vaultForCandidate(db: DbExecutor, candidateId: string): Promise<VaultRow | null> {
  const [row] = await db.select().from(vaults).where(eq(vaults.candidateId, candidateId)).limit(1);
  return row ?? null;
}

export async function createVault(
  db: DbExecutor,
  args: { candidate: CandidateRow; inferenceRecordId: string | null; activationThreshold: number; submissionGraceMs: number; now: Date },
): Promise<VaultRow> {
  const { candidate } = args;
  const [vault] = await db
    .insert(vaults)
    .values({
      id: uuidv7(args.now.getTime()),
      candidateId: candidate.id,
      state: "created",
      executionMode: "simulation",
      custody: "ledger_simulation",
      activationThreshold: args.activationThreshold,
      inferenceRecordId: args.inferenceRecordId,
      fundingDeadline: candidate.commitmentDeadline,
      submissionDeadline: new Date(candidate.scheduledEnd.getTime() + args.submissionGraceMs),
    })
    .returning();
  const assets = new Set<AssetCode>(["ALLO"]);
  const t = candidate.assetTerms;
  if (t.costShare) assets.add(t.costShare.asset);
  if (t.bond) assets.add(t.bond.asset);
  if (t.sponsorPool) assets.add(t.sponsorPool.asset);
  await db.insert(vaultBalances).values([...assets].map((asset) => ({ vaultId: vault!.id, asset })));
  await db.insert(vaultTransitions).values({
    id: uuidv7(),
    vaultId: vault!.id,
    fromState: "created",
    toState: "created",
    predicates: [{ predicate: "candidate_exposed", passed: true, detail: "Candidate exposed for commitments with material asset terms" }],
    actor: "system",
    reason: "Vault instantiated from template terms",
  });
  return vault!;
}

interface EntryInput {
  asset: AssetCode;
  kind: "deposit" | "payout" | "refund" | "fee";
  amount: bigint;
  partyUserId: string | null;
  counterparty: string;
  idempotencyKey: string;
  note: string;
  operationId?: string | null;
}

/** Append a ledger entry and update running totals atomically; replays with the same key are no-ops. */
async function applyEntry(db: DbExecutor, vaultId: string, entry: EntryInput): Promise<boolean> {
  if (entry.amount <= 0n) return false;
  const inserted = await db
    .insert(vaultEntries)
    .values({
      id: uuidv7(),
      vaultId,
      asset: entry.asset,
      kind: entry.kind,
      amount: entry.amount.toString(),
      partyUserId: entry.partyUserId,
      counterparty: entry.counterparty,
      operationId: entry.operationId ?? null,
      idempotencyKey: entry.idempotencyKey,
      note: entry.note,
    })
    .onConflictDoNothing({ target: [vaultEntries.vaultId, vaultEntries.idempotencyKey] })
    .returning({ id: vaultEntries.id });
  if (inserted.length === 0) return false;
  const amount = sql`${entry.amount.toString()}::numeric`;
  const credit = sql`${vaultBalances.balance} + ${amount}`;
  const debit = sql`${vaultBalances.balance} - ${amount}`;
  const updates =
    entry.kind === "deposit"
      ? { deposits: sql`${vaultBalances.deposits} + ${amount}`, balance: credit }
      : entry.kind === "payout"
        ? { payouts: sql`${vaultBalances.payouts} + ${amount}`, balance: debit }
        : entry.kind === "refund"
          ? { refunds: sql`${vaultBalances.refunds} + ${amount}`, balance: debit }
          : { fees: sql`${vaultBalances.fees} + ${amount}`, balance: debit };
  await db
    .update(vaultBalances)
    .set(updates)
    .where(and(eq(vaultBalances.vaultId, vaultId), eq(vaultBalances.asset, entry.asset)));
  return true;
}

export async function assertConserved(db: DbExecutor, vaultId: string): Promise<void> {
  const rows = await db.select().from(vaultBalances).where(eq(vaultBalances.vaultId, vaultId));
  for (const r of rows) {
    const ok = isConserved({
      deposits: BigInt(r.deposits),
      payouts: BigInt(r.payouts),
      refunds: BigInt(r.refunds),
      fees: BigInt(r.fees),
      balance: BigInt(r.balance),
    });
    if (!ok) throw new Error(`Vault ${vaultId} violates conservation for ${r.asset}`);
  }
}

async function transition(
  db: DbExecutor,
  vault: VaultRow,
  to: VaultState,
  predicates: Predicate[],
  actor: { kind: "system" | "user"; userId: string | null },
  reason: string,
  extra: Partial<Pick<VaultRow, "disputeEndsAt">> = {},
): Promise<VaultRow> {
  if (!canTransition(vault.state, to)) throw errors.conflict("INVALID_VAULT_TRANSITION", `A vault cannot move from ${vault.state} to ${to}`);
  const failing = predicates.filter((p) => !p.passed);
  if (failing.length > 0) throw errors.conflict("VAULT_PREDICATE_FAILED", failing.map((f) => f.detail).join("; "), { predicates });
  const [updated] = await db
    .update(vaults)
    .set({ state: to, version: vault.version + 1, updatedAt: new Date(), ...extra })
    .where(and(eq(vaults.id, vault.id), eq(vaults.version, vault.version)))
    .returning();
  if (!updated) throw errors.conflict("VAULT_CONCURRENT_UPDATE", "The vault changed concurrently; retry");
  await db.insert(vaultTransitions).values({
    id: uuidv7(),
    vaultId: vault.id,
    fromState: vault.state,
    toState: to,
    predicates,
    actor: actor.kind,
    actorUserId: actor.userId,
    reason,
  });
  await assertConserved(db, vault.id);
  return updated;
}

async function partyDeposits(db: DbExecutor, vaultId: string) {
  return db
    .select({
      partyUserId: vaultEntries.partyUserId,
      asset: vaultEntries.asset,
      kind: vaultEntries.kind,
      amount: vaultEntries.amount,
      idempotencyKey: vaultEntries.idempotencyKey,
    })
    .from(vaultEntries)
    .where(eq(vaultEntries.vaultId, vaultId));
}

/** Debit a participant's simulated account and deposit into the vault, at most once per obligation. */
export async function deposit(
  db: DbExecutor,
  args: { vault: VaultRow; candidate: CandidateRow; userId: string; asset: AssetCode; source: "participant" | "simulated_participant"; now: Date },
): Promise<{ deposited: string; replay: boolean; operationId: string | null }> {
  const vault = await lockVault(db, args.vault.id);
  if (vault.state !== "created") throw errors.conflict("VAULT_NOT_FUNDING", `Deposits are only accepted while the vault is collecting funds (state: ${vault.state})`);
  if (args.now.getTime() > vault.fundingDeadline.getTime()) throw errors.conflict("FUNDING_CLOSED", "The funding deadline has passed");

  const isSponsor = args.candidate.proposerUserId === args.userId && args.candidate.assetTerms.sponsorPool?.asset === args.asset;
  const [slot] = await db
    .select()
    .from(candidateSlots)
    .where(and(eq(candidateSlots.candidateId, args.candidate.id), eq(candidateSlots.userId, args.userId)))
    .limit(1);
  const obligations = slot?.status === "accepted" ? participantObligations(args.candidate.assetTerms).filter((o) => o.asset === args.asset) : [];
  const sponsorAmount = isSponsor ? BigInt(args.candidate.assetTerms.sponsorPool!.amount) : 0n;
  if (obligations.length === 0 && sponsorAmount === 0n) {
    throw errors.conflict("NO_OBLIGATION", slot?.status === "accepted" ? "Nothing is owed in this asset" : "Commit to your role before depositing");
  }

  const entries: EntryInput[] = [
    ...obligations.map((o) => ({
      asset: o.asset,
      kind: "deposit" as const,
      amount: o.amount,
      partyUserId: args.userId,
      counterparty: `user:${args.userId}`,
      idempotencyKey: `${o.kind}:${args.userId}:${o.asset}`,
      note: o.kind === "costShare" ? "Cost share" : "Commitment bond",
    })),
    ...(sponsorAmount > 0n
      ? [{
          asset: args.asset,
          kind: "deposit" as const,
          amount: sponsorAmount,
          partyUserId: args.userId,
          counterparty: `user:${args.userId}`,
          idempotencyKey: `sponsor:${args.userId}:${args.asset}`,
          note: "Sponsor pool",
        }]
      : []),
  ];
  const existing = new Set((await partyDeposits(db, vault.id)).map((e) => e.idempotencyKey));
  const pending = entries.filter((e) => !existing.has(e.idempotencyKey));
  if (pending.length === 0) return { deposited: "0", replay: true, operationId: null };
  const total = pending.reduce((acc, e) => acc + e.amount, 0n);

  const debited = await db
    .update(simulatedAccounts)
    .set({ balance: sql`${simulatedAccounts.balance} - ${total.toString()}::numeric` })
    .where(and(eq(simulatedAccounts.userId, args.userId), eq(simulatedAccounts.asset, args.asset), sql`${simulatedAccounts.balance} >= ${total.toString()}::numeric`))
    .returning({ balance: simulatedAccounts.balance });
  if (debited.length === 0) {
    throw errors.unprocessable("INSUFFICIENT_SIMULATED_BALANCE", "Your simulated balance is too low; use the simulation faucet on the wallet page");
  }
  const operationId = uuidv7(args.now.getTime());
  await db.insert(operations).values({
    id: operationId,
    userId: args.userId,
    kind: "vault_deposit",
    executionMode: "simulation",
    status: "confirmed",
    target: { vaultId: vault.id, candidateId: args.candidate.id },
    asset: args.asset,
    amount: total.toString(),
    memo: `Simulated custody deposit (${pending.map((p) => p.note.toLowerCase()).join(", ")})`,
    idempotencyKey: `vault:${vault.id}:${args.asset}`,
    confirmedAt: args.now,
  });
  for (const entry of pending) await applyEntry(db, vault.id, { ...entry, operationId });
  await assertConserved(db, vault.id);
  await recordActivity(db, {
    userId: args.userId,
    type: "vault.deposit",
    subjectType: "candidate",
    subjectId: args.candidate.id,
    payload: { asset: args.asset, amount: total.toString(), custody: "ledger_simulation" },
    isSimulated: true,
  });
  return { deposited: total.toString(), replay: false, operationId };
}

/** Funding predicates: role quorum reached and every accepted participant's obligations deposited. */
export async function fundingPredicates(db: DbExecutor, vault: VaultRow, candidate: CandidateRow, slots: SlotRow[], now: Date): Promise<Predicate[]> {
  const accepted = slots.filter((s) => s.status === "accepted");
  const predicates: Predicate[] = [];
  const shortRoles = candidate.roles
    .filter((r) => r.mandatory)
    .filter((r) => accepted.filter((s) => s.roleSlug === r.slug).length < r.min);
  predicates.push({
    predicate: "role_quorum",
    passed: shortRoles.length === 0,
    detail: shortRoles.length === 0 ? "Every mandatory role has its minimum commitments" : `Waiting on: ${shortRoles.map((r) => r.slug).join(", ")}`,
  });
  const deposits = await partyDeposits(db, vault.id);
  const keys = new Set(deposits.map((d) => d.idempotencyKey));
  const missing = accepted.flatMap((s) =>
    participantObligations(candidate.assetTerms)
      .filter((o) => !keys.has(`${o.kind}:${s.userId}:${o.asset}`))
      .map(() => s.userId),
  );
  predicates.push({
    predicate: "obligations_deposited",
    passed: missing.length === 0,
    detail: missing.length === 0 ? "All committed participants have deposited" : `${new Set(missing).size} participant(s) still need to deposit`,
  });
  const pool = candidate.assetTerms.sponsorPool;
  if (pool && BigInt(pool.amount) > 0n) {
    const funded = candidate.proposerUserId !== null && keys.has(`sponsor:${candidate.proposerUserId}:${pool.asset}`);
    predicates.push({ predicate: "sponsor_pool_funded", passed: funded, detail: funded ? "Sponsor pool deposited" : "Sponsor pool not yet deposited by the proposer" });
  }
  predicates.push({
    predicate: "before_funding_deadline",
    passed: now.getTime() <= vault.fundingDeadline.getTime(),
    detail: `Funding deadline ${vault.fundingDeadline.toISOString()}`,
  });
  return predicates;
}

export async function tryFund(db: DbExecutor, vault: VaultRow, candidate: CandidateRow, slots: SlotRow[], now: Date): Promise<VaultRow> {
  const locked = await lockVault(db, vault.id);
  if (locked.state !== "created") return locked;
  const predicates = await fundingPredicates(db, locked, candidate, slots, now);
  if (predicates.some((p) => !p.passed)) return locked;
  return transition(db, locked, "funded", predicates, { kind: "system", userId: null }, "Role quorum and funding met");
}

/** Activation predicates: funded, signed inference at or above the activation threshold, not yet started. */
export async function tryActivate(
  db: DbExecutor,
  vault: VaultRow,
  candidate: CandidateRow,
  inference: { value: number | null; integrity: boolean },
  topicId: string,
  now: Date,
): Promise<VaultRow> {
  const locked = await lockVault(db, vault.id);
  if (locked.state !== "funded") return locked;
  const predicates: Predicate[] = [
    {
      predicate: "prediction_threshold",
      passed: inference.value !== null && inference.value >= locked.activationThreshold,
      detail: `Network inference ${inference.value === null ? "unavailable" : inference.value.toFixed(3)} vs activation threshold ${locked.activationThreshold.toFixed(2)}`,
    },
    { predicate: "inference_integrity", passed: inference.integrity, detail: inference.integrity ? "Inference record verified" : "Inference record failed verification" },
    { predicate: "before_start", passed: now.getTime() < candidate.scheduledStart.getTime(), detail: `Starts ${candidate.scheduledStart.toISOString()}` },
  ];
  if (predicates.some((p) => !p.passed)) return locked;
  const activated = await transition(db, locked, "active", predicates, { kind: "system", userId: null }, "Activation predicates satisfied");

  const fee = BigInt(candidate.assetTerms.inferenceFee.amount);
  const pool = candidate.assetTerms.sponsorPool;
  const sponsorPaysFee = pool?.asset === "ALLO" && BigInt(pool.amount) >= fee && fee > 0n;
  if (sponsorPaysFee) {
    await applyEntry(db, vault.id, {
      asset: "ALLO",
      kind: "fee",
      amount: fee,
      partyUserId: null,
      counterparty: "allora:formation-topic",
      idempotencyKey: "inference-fee",
      note: "Formation-topic inference fee (simulated)",
    });
    await assertConserved(db, vault.id);
  }
  await db.insert(topicFunding).values({
    id: uuidv7(),
    topicId,
    source: sponsorPaysFee ? "vault_fee" : "application",
    executionMode: "simulation",
    amount: fee.toString(),
    candidateId: candidate.id,
  });
  return activated;
}

export async function submitEvidence(db: DbExecutor, vault: VaultRow, actorUserId: string, disputeWindowMs: number, now: Date): Promise<VaultRow> {
  const locked = await lockVault(db, vault.id);
  return transition(
    db,
    locked,
    "submitted",
    [{ predicate: "authorized_submitter", passed: true, detail: "Submitted by the guild proposer" }],
    { kind: "user", userId: actorUserId },
    "Completion evidence submitted",
    { disputeEndsAt: new Date(now.getTime() + disputeWindowMs) },
  );
}

export async function markDisputed(db: DbExecutor, vault: VaultRow, actorUserId: string, reason: string): Promise<VaultRow> {
  const locked = await lockVault(db, vault.id);
  return transition(db, locked, "disputed", [{ predicate: "within_dispute_window", passed: true, detail: "Raised before the dispute window closed" }], { kind: "user", userId: actorUserId }, reason);
}

/**
 * Settle a vault per the template split: cost shares to the payee, bonds back to attendees (no-show
 * bonds to the shared treasury), sponsor pool split by role among attendees, any remainder back to the sponsor.
 */
export async function settle(
  db: DbExecutor,
  vault: VaultRow,
  candidate: CandidateRow,
  slots: SlotRow[],
  actor: { kind: "system" | "user"; userId: string | null },
  reason: string,
): Promise<VaultRow> {
  const locked = await lockVault(db, vault.id);
  const deposits = (await partyDeposits(db, vault.id)).filter((d) => d.kind === "deposit");
  const terms = candidate.assetTerms;
  const attendees = slots.filter((s) => s.status === "accepted" && s.attended !== false);

  if (terms.costShare) {
    const total = deposits.filter((d) => d.idempotencyKey.startsWith("costShare:")).reduce((a, d) => a + BigInt(d.amount), 0n);
    const payeeSlot = terms.costShare.payee === "mentor" ? slots.find((s) => s.status === "accepted" && s.roleSlug === "mentor") : undefined;
    const counterparty =
      terms.costShare.payee === "venue" ? `venue:${candidate.venueId}` : payeeSlot ? `user:${payeeSlot.userId}` : `user:${candidate.proposerUserId}`;
    await applyEntry(db, vault.id, {
      asset: terms.costShare.asset,
      kind: "payout",
      amount: total,
      partyUserId: payeeSlot?.userId ?? null,
      counterparty,
      idempotencyKey: "settle:cost-share",
      note: `Cost shares to ${terms.costShare.payee}`,
    });
  }
  for (const d of deposits.filter((d) => d.idempotencyKey.startsWith("bond:"))) {
    const slot = slots.find((s) => s.userId === d.partyUserId);
    const attended = slot?.attended !== false;
    await applyEntry(db, vault.id, {
      asset: d.asset,
      kind: attended ? "refund" : "payout",
      amount: BigInt(d.amount),
      partyUserId: d.partyUserId,
      counterparty: attended ? `user:${d.partyUserId}` : "treasury:shared",
      idempotencyKey: `settle:bond:${d.partyUserId}`,
      note: attended ? "Bond returned" : "No-show bond forfeited to shared treasury",
    });
  }
  if (terms.sponsorPool) {
    const [balanceRow] = await db
      .select()
      .from(vaultBalances)
      .where(and(eq(vaultBalances.vaultId, vault.id), eq(vaultBalances.asset, terms.sponsorPool.asset)));
    let remaining = BigInt(balanceRow?.balance ?? "0");
    const poolAfterFee = remaining;
    for (const [role, fraction] of Object.entries(terms.sponsorPool.split)) {
      const holders = attendees.filter((s) => s.roleSlug === role);
      if (holders.length === 0) continue;
      const roleShare = (poolAfterFee * BigInt(Math.round(fraction * 10_000))) / 10_000n;
      const each = roleShare / BigInt(holders.length);
      for (const h of holders) {
        if (each <= 0n || each > remaining) continue;
        await applyEntry(db, vault.id, {
          asset: terms.sponsorPool.asset,
          kind: "payout",
          amount: each,
          partyUserId: h.userId,
          counterparty: `user:${h.userId}`,
          idempotencyKey: `settle:pool:${h.userId}`,
          note: `Sponsor pool share (${role})`,
        });
        remaining -= each;
      }
    }
    if (remaining > 0n && candidate.proposerUserId) {
      await applyEntry(db, vault.id, {
        asset: terms.sponsorPool.asset,
        kind: "refund",
        amount: remaining,
        partyUserId: candidate.proposerUserId,
        counterparty: `user:${candidate.proposerUserId}`,
        idempotencyKey: "settle:pool-remainder",
        note: "Unallocated sponsor pool returned",
      });
    }
  }
  const settled = await transition(db, locked, "settled", [{ predicate: "dispute_window_closed", passed: true, detail: "No open dispute" }], actor, reason);
  await creditRefunds(db, vault.id);
  return settled;
}

/** Refund every party's remaining deposits (fees already paid for an inference are not refundable). */
export async function refundAll(
  db: DbExecutor,
  vault: VaultRow,
  candidate: CandidateRow,
  actor: { kind: "system" | "user"; userId: string | null },
  reason: string,
): Promise<VaultRow> {
  const locked = await lockVault(db, vault.id);
  const entries = await partyDeposits(db, vault.id);
  const balances = await db.select().from(vaultBalances).where(eq(vaultBalances.vaultId, vault.id));
  const fees = new Map(balances.map((b) => [b.asset, BigInt(b.fees)]));
  for (const d of entries.filter((e) => e.kind === "deposit" && e.partyUserId)) {
    let amount = BigInt(d.amount);
    if (d.idempotencyKey.startsWith("sponsor:")) {
      const fee = fees.get(d.asset) ?? 0n;
      amount -= fee;
      fees.set(d.asset, 0n);
    }
    await applyEntry(db, vault.id, {
      asset: d.asset,
      kind: "refund",
      amount,
      partyUserId: d.partyUserId,
      counterparty: `user:${d.partyUserId}`,
      idempotencyKey: `refund:${d.idempotencyKey}`,
      note: "Refund",
    });
  }
  const updated = await transition(db, locked, "refunded", [{ predicate: "refund_condition", passed: true, detail: reason }], actor, reason);
  await creditRefunds(db, vault.id);
  return updated;
}

/** Mirror refunds and payouts to users back into their simulated accounts exactly once. */
export async function creditRefunds(db: DbExecutor, vaultId: string): Promise<void> {
  const credits = await db
    .select()
    .from(vaultEntries)
    .where(and(eq(vaultEntries.vaultId, vaultId), inArray(vaultEntries.kind, ["refund", "payout"])));
  for (const c of credits) {
    if (!c.partyUserId || !c.counterparty.startsWith("user:") || c.note.includes("[credited]")) continue;
    await db
      .insert(simulatedAccounts)
      .values({ userId: c.partyUserId, asset: c.asset, balance: c.amount })
      .onConflictDoUpdate({
        target: [simulatedAccounts.userId, simulatedAccounts.asset],
        set: { balance: sql`${simulatedAccounts.balance} + ${c.amount}::numeric` },
      });
    await db.update(vaultEntries).set({ note: `${c.note} [credited]` }).where(eq(vaultEntries.id, c.id));
  }
}

export async function vaultDto(db: DbExecutor, vault: VaultRow, candidate: CandidateRow, viewerUserId: string, slots: SlotRow[]): Promise<VaultDto> {
  const balances = await db.select().from(vaultBalances).where(eq(vaultBalances.vaultId, vault.id));
  const entries = await db
    .select({ entry: vaultEntries, handle: profiles.handle })
    .from(vaultEntries)
    .leftJoin(profiles, eq(profiles.userId, vaultEntries.partyUserId))
    .where(eq(vaultEntries.vaultId, vault.id))
    .orderBy(desc(vaultEntries.createdAt));
  const transitions = await db.select().from(vaultTransitions).where(eq(vaultTransitions.vaultId, vault.id)).orderBy(vaultTransitions.createdAt);
  const mySlot = slots.find((s) => s.userId === viewerUserId);
  const myKeys = new Map(entries.filter((e) => e.entry.partyUserId === viewerUserId && e.entry.kind === "deposit").map((e) => [e.entry.idempotencyKey, e.entry.amount]));
  const myObligations =
    mySlot && mySlot.status === "accepted"
      ? participantObligations(candidate.assetTerms).map((o) => {
          const deposited = myKeys.get(`${o.kind}:${viewerUserId}:${o.asset}`) ?? "0";
          return { asset: o.asset, kind: o.kind, required: o.amount.toString(), deposited, satisfied: BigInt(deposited) >= o.amount };
        })
      : [];
  return {
    id: vault.id,
    state: vault.state,
    executionMode: vault.executionMode,
    custody: vault.custody,
    activationThreshold: vault.activationThreshold,
    fundingDeadline: vault.fundingDeadline.toISOString(),
    submissionDeadline: vault.submissionDeadline.toISOString(),
    disputeEndsAt: vault.disputeEndsAt?.toISOString() ?? null,
    balances: balances.map((b) => ({
      asset: b.asset,
      deposits: b.deposits,
      payouts: b.payouts,
      refunds: b.refunds,
      fees: b.fees,
      balance: b.balance,
      conserved: isConserved({ deposits: BigInt(b.deposits), payouts: BigInt(b.payouts), refunds: BigInt(b.refunds), fees: BigInt(b.fees), balance: BigInt(b.balance) }),
    })),
    myObligations,
    entries: entries.map((e) => ({
      id: e.entry.id,
      asset: e.entry.asset,
      kind: e.entry.kind,
      amount: e.entry.amount,
      counterparty: e.entry.counterparty,
      partyHandle: e.handle ?? null,
      note: e.entry.note.replace(" [credited]", ""),
      createdAt: e.entry.createdAt.toISOString(),
    })),
    transitions: transitions
      .filter((t) => !(t.fromState === "created" && t.toState === "created"))
      .map((t) => ({
        id: t.id,
        fromState: t.fromState,
        toState: t.toState,
        reason: t.reason,
        actor: t.actor,
        predicates: t.predicates,
        createdAt: t.createdAt.toISOString(),
      })),
  };
}

export { transition as vaultTransition };
