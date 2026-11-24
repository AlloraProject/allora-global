/**
 * Guild lifecycle orchestration. Each step keeps the authority split from the research paper
 * (§6.1): the formation engine proposes, the topic predicts, the policy decides, participants
 * consent, the vault executes, and evidence settles. No step can perform another's role.
 */
import { and, desc, eq, inArray, lte, sql } from "drizzle-orm";
import type { ActivityType, AssetCode, ResponseSource, VaultState } from "@allora-global/shared/domain";
import type {
  CommitInput,
  DeclineInput,
  DisputeInput,
  EvidenceInput,
  FormationRunDto,
  ProposeGuildInput,
  ResolveDisputeInput,
} from "@allora-global/shared/contracts";
import type { Database, DbExecutor } from "../platform/db/client";
import {
  candidateSlots,
  candidates,
  decisions,
  disputes,
  generationLogs,
  inferenceRecords,
  intents,
  outcomes,
  participantRoles,
  profiles,
  roles,
  templates,
  vaults,
  type CandidateContext,
} from "../platform/db/schema";
import { contentHash } from "../platform/crypto";
import { errors } from "../platform/errors";
import { randomToken, uuidv7 } from "../platform/ids";
import { commitmentWindowMs, disputeWindowMs, submissionGraceMs, type AppDeps } from "../platform/context";
import { seededUniform } from "@allora-global/shared/synthesis";
import { recordActivity } from "./activity";
import {
  displayAmount,
  generateForIntent,
  generateForProposal,
  loadFormationContext,
  proposerAsMember,
  type CandidateDraft,
  type DraftPlace,
  type FormationContext,
} from "./formation";
import { densityBucket, type GeoPoint } from "./geo";
import { decide, POLICY_VERSION, type PolicyParticipant } from "./policy";
import { placeLabel, placeShort } from "@allora-global/shared/social";
import { resolvePlace } from "../places/resolve";
import { blockedPairs } from "../participant/profiles";
import { getOwnIntent } from "../participant/intents";
import { activeWallet, verifyCommitmentProof } from "../participant/wallets";
import { buildFeatures, loadHistory, type RoleStructure } from "../intelligence/features";
import { recordInference, verifyInferenceRecord } from "../intelligence/runtime";
import { getFormationTopic } from "../intelligence/topic";
import {
  createVault,
  deposit,
  isMaterialTerms,
  markDisputed,
  refundAll,
  settle,
  submitEvidence,
  tryActivate,
  tryFund,
  vaultForCandidate,
} from "../execution/vaults";
import { openOutcomeDispute, recordOutcome, resolveOutcomeDispute } from "../execution/outcomes";
import { guildSummaries } from "./guildViews";
import { commitmentMessage, isSteward } from "./guildRules";

type CandidateRow = typeof candidates.$inferSelect;
type SlotRow = typeof candidateSlots.$inferSelect;

const SIM_RESPONSE_MIN_MS = 15_000;
const SIM_RESPONSE_SPREAD_MS = 75_000;

export async function lockCandidate(db: DbExecutor, candidateId: string): Promise<CandidateRow> {
  const locked = await db.execute<Record<string, unknown>>(sql`select id from ${candidates} where ${candidates.id} = ${candidateId} for update`);
  if (locked.rows.length === 0) throw errors.notFound("Guild");
  const [row] = await db.select().from(candidates).where(eq(candidates.id, candidateId)).limit(1);
  return row!;
}

async function slotsOf(db: DbExecutor, candidateId: string): Promise<SlotRow[]> {
  return db.select().from(candidateSlots).where(eq(candidateSlots.candidateId, candidateId));
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
}

// ---------------------------------------------------------------------------------------------
// Formation runs

interface DraftEvaluationInputs {
  densityQuartile: number;
  medianBudgetDisplay: number | null;
}

/**
 * The pool around one place. `origin` is where the person asking wants to meet: real asks are
 * measured from it, and practice partners are placed around it.
 */
export async function formationContext(deps: AppDeps, mode: CandidateRow["mode"] | null, origin: GeoPoint, demoOnly = false) {
  const now = deps.clock.now();
  const ctx = await loadFormationContext(deps.db, { origin, mode, now, commitmentWindowMs: commitmentWindowMs(deps.config) });
  if (demoOnly) ctx.pool = ctx.pool.filter((m) => m.isDemo);
  return { ctx, now };
}

function draftInputs(ctx: FormationContext, draft: CandidateDraft): DraftEvaluationInputs {
  const cost = draft.template.assetTerms.costShare;
  const budgets = draft.slots
    .map((s) => ctx.pool.find((m) => m.userId === s.userId)?.budget)
    .filter((b): b is NonNullable<typeof b> => Boolean(b) && (!cost || b!.asset === cost.asset))
    .map((b) => displayAmount(b.asset, b.amount));
  return { densityQuartile: densityBucket(draft.localLiquidity), medianBudgetDisplay: median(budgets) };
}

/** City-level key for a place ("Brooklyn, NY"): the only place information the forecasters see. */
function areaKey(place: { city: string | null; state: string | null; label: string }): string {
  return place.city && place.state ? placeShort(place) : place.label;
}

async function persistDraft(
  db: DbExecutor,
  draft: CandidateDraft,
  args: { origin: CandidateRow["origin"]; originIntentId: string | null; proposerUserId: string; isSimulated: boolean; inputs: DraftEvaluationInputs; disputeWindowMinutes: number; now: Date },
): Promise<CandidateRow> {
  const { template, place } = draft;
  const terms = template.assetTerms;
  const groupSize = draft.slots.length;
  const costPerHead = terms.costShare ? displayAmount(terms.costShare.asset, BigInt(terms.costShare.amount)) : 0;
  const sponsorPerHead = terms.sponsorPool ? displayAmount(terms.sponsorPool.asset, BigInt(terms.sponsorPool.amount)) / Math.max(1, groupSize) : 0;
  const context: CandidateContext = {
    area: areaKey(place),
    setting: template.venueKinds[0] ?? "any",
    densityQuartile: args.inputs.densityQuartile,
    backupLiquidity: Math.round(draft.backupLiquidity * 1000) / 1000,
    costPerHead,
    sponsorPerHead: Math.round(sponsorPerHead * 1e6) / 1e6,
    medianBudget: args.inputs.medianBudgetDisplay ?? -1,
    bondRequired: Boolean(terms.bond && BigInt(terms.bond.amount) > 0n),
  };
  const id = uuidv7(args.now.getTime());
  const nonce = randomToken(16);
  const tuple = {
    template: { slug: template.slug, version: template.version, contentHash: template.contentHash },
    P: [...draft.slots].sort((a, b) => a.userId.localeCompare(b.userId)).map((s) => ({ userId: s.userId, role: s.roleSlug })),
    R: template.roles,
    T: { place: place.label, lat: place.point.lat, lon: place.point.lon, start: draft.scheduledStart, end: draft.scheduledEnd, deadline: draft.commitmentDeadline },
    A: terms,
    X: context,
    O: template.outcomeSpec,
    nonce,
  };
  const [row] = await db
    .insert(candidates)
    .values({
      id,
      templateId: template.id,
      templateVersion: template.version,
      title: draft.title,
      mode: template.mode,
      status: "evaluating",
      origin: args.origin,
      originIntentId: args.originIntentId,
      proposerUserId: args.proposerUserId,
      placeLabel: place.label,
      city: place.city,
      state: place.state,
      lat: place.point.lat,
      lon: place.point.lon,
      meetingPoint: place.meetingPoint,
      scheduledStart: draft.scheduledStart,
      scheduledEnd: draft.scheduledEnd,
      commitmentDeadline: draft.commitmentDeadline,
      disputeWindowMinutes: args.disputeWindowMinutes,
      capacity: draft.capacity,
      roles: template.roles,
      assetTerms: terms,
      context,
      outcomeSpec: template.outcomeSpec,
      contentHash: contentHash(tuple),
      nonce,
      isMaterial: isMaterialTerms(terms),
      isSimulated: args.isSimulated,
    })
    .returning();
  await db.insert(candidateSlots).values(
    draft.slots.map((s) => ({
      id: uuidv7(args.now.getTime()),
      candidateId: id,
      userId: s.userId,
      roleSlug: s.roleSlug,
      mandatory: s.mandatory,
      status: "proposed" as const,
      acceptanceEstimate: s.acceptanceEstimate,
      reciprocalScore: s.reciprocalScore,
    })),
  );
  return row!;
}

function roleStructure(candidate: CandidateRow, slots: SlotRow[]): RoleStructure[] {
  return candidate.roles.map((r) => {
    const holders = slots.filter((s) => s.roleSlug === r.slug && !["declined", "withdrawn", "expired"].includes(s.status));
    return {
      role: r.slug,
      min: r.min,
      mandatory: r.mandatory,
      acceptance: holders.map((s) => s.acceptanceEstimate),
      reciprocal: holders.map((s) => s.reciprocalScore),
    };
  });
}

/** Evaluate a candidate on the formation topic, record the signed inference, decide, and apply the decision. */
export async function evaluateCandidate(deps: AppDeps, candidateId: string): Promise<void> {
  const db = deps.db;
  const now = deps.clock.now();
  const [candidate] = await db.select().from(candidates).where(eq(candidates.id, candidateId)).limit(1);
  if (!candidate || candidate.status !== "evaluating") return;
  const [template] = await db.select().from(templates).where(eq(templates.id, candidate.templateId)).limit(1);
  const slots = await slotsOf(db, candidateId);
  const topic = await getFormationTopic(db);
  const participantIds = slots.map((s) => s.userId);
  const history = await loadHistory(db, {
    templateSlug: template!.slug,
    proposerUserId: candidate.proposerUserId,
    mode: candidate.mode,
    area: { city: candidate.city, state: candidate.state },
    participantIds,
  });
  const ctx = candidate.context;
  const input = buildFeatures(
    {
      mode: candidate.mode,
      templateSlug: template!.slug,
      riskTier: template!.riskTier,
      setting: String(ctx.setting ?? "any"),
      area: String(ctx.area ?? candidate.placeLabel),
      densityQuartile: Number(ctx.densityQuartile),
      scheduledStart: candidate.scheduledStart,
      commitmentDeadline: candidate.commitmentDeadline,
      isMaterial: candidate.isMaterial,
      costPerHeadDisplay: Number(ctx.costPerHead),
      bondRequired: Boolean(ctx.bondRequired),
      sponsorPerHeadDisplay: Number(ctx.sponsorPerHead),
      medianBudgetDisplay: Number(ctx.medianBudget) >= 0 ? Number(ctx.medianBudget) : null,
      backupLiquidity: Number(ctx.backupLiquidity),
      proposerUserId: candidate.proposerUserId,
      participantIds,
      structure: roleStructure(candidate, slots),
      now,
    },
    history,
  );
  const ref = { id: candidate.id, contentHash: candidate.contentHash, nonce: candidate.nonce, isSimulated: candidate.isSimulated, label: candidate.title };

  let output;
  try {
    output = await deps.inference.evaluate(db, topic, ref, input);
  } catch (error) {
    deps.log.warn({ err: error, candidateId }, "formation inference unavailable");
    return;
  }
  if (output.status === "pending_network") {
    const [existing] = await db
      .select({ id: inferenceRecords.id })
      .from(inferenceRecords)
      .where(and(eq(inferenceRecords.candidateId, candidate.id), eq(inferenceRecords.status, "pending_network")))
      .limit(1);
    if (!existing) await db.transaction((tx) => recordInference(tx, deps.signer, topic, ref, output, input, now));
    return;
  }

  await db.transaction(async (tx) => {
    const locked = await lockCandidate(tx, candidate.id);
    if (locked.status !== "evaluating") return;
    const record = await recordInference(tx, deps.signer, topic, ref, output, input, now);
    const verification = verifyInferenceRecord(deps.signer, record, topic, candidate);
    const people = await tx
      .select({
        userId: profiles.userId,
        handle: profiles.handle,
        ageConfirmedAt: profiles.ageConfirmedAt,
        onboardedAt: profiles.onboardedAt,
        maxRiskTier: profiles.maxRiskTier,
      })
      .from(profiles)
      .where(inArray(profiles.userId, participantIds));
    const roleRows = await tx.select().from(roles).where(inArray(roles.slug, [...new Set(slots.map((s) => s.roleSlug))]));
    const attestations = await tx.select().from(participantRoles).where(inArray(participantRoles.userId, participantIds));
    const intentBudgets = await tx
      .select({ userId: intents.userId, asset: intents.budgetAsset, amount: intents.budgetAmount })
      .from(intents)
      .where(and(inArray(intents.userId, participantIds), eq(intents.status, "active"), eq(intents.mode, candidate.mode)));
    const cost = candidate.assetTerms.costShare;
    const participants: PolicyParticipant[] = slots.map((s) => {
      const p = people.find((x) => x.userId === s.userId);
      const budget = intentBudgets.find((b) => b.userId === s.userId && b.asset && b.amount !== null);
      return {
        userId: s.userId,
        handle: p?.handle ?? "unknown",
        ageConfirmed: Boolean(p?.ageConfirmedAt),
        onboarded: Boolean(p?.onboardedAt),
        maxRiskTier: p?.maxRiskTier ?? "low",
        roleSlug: s.roleSlug,
        credentialRequired: roleRows.find((r) => r.slug === s.roleSlug)?.credentialRequired ?? false,
        hasVerifiedAttestation: attestations.some((a) => a.userId === s.userId && a.roleSlug === s.roleSlug && a.attestation === "verified"),
        budget: budget ? { asset: budget.asset as string, amount: BigInt(budget.amount as string) } : null,
      };
    });
    const decision = decide({
      candidate: {
        contentHash: candidate.contentHash,
        scheduledStart: candidate.scheduledStart,
        commitmentDeadline: candidate.commitmentDeadline,
        riskTier: template!.riskTier,
        groupSize: slots.length,
        costShare: cost ? { asset: cost.asset, amount: BigInt(cost.amount) } : null,
      },
      capacity: candidate.capacity,
      participants,
      blockedPairs: await blockedPairs(tx, participantIds),
      inference: {
        status: record.status,
        value: record.value,
        confidenceInterval: record.confidenceInterval,
        hashValid: verification.hashValid,
        signatureValid: verification.signatureValid,
      },
      policy: template!.policy,
      now,
    });
    await tx.insert(decisions).values({
      id: uuidv7(now.getTime()),
      candidateId: candidate.id,
      inferenceRecordId: record.id,
      policyVersion: POLICY_VERSION,
      eligibility: decision.eligibility,
      probability: decision.probability,
      probabilityLower: decision.probabilityLower,
      ciWidth: decision.ciWidth,
      expectedGain: decision.expectedGain,
      cvar: decision.cvar,
      score: decision.score,
      action: decision.action,
      propensity: decision.propensity,
      explorationDraw: decision.explorationDraw,
      reasons: decision.reasons,
    });

    const notify = (type: ActivityType, userIds: string[], payload: Record<string, unknown> = {}) =>
      candidate.isSimulated
        ? Promise.resolve()
        : recordActivity(
            tx,
            [...new Set(userIds)].map((userId) => ({ userId, type, subjectType: "candidate", subjectId: candidate.id, payload: { title: candidate.title, ...payload } })),
          );

    if (decision.action === "expose" || decision.action === "explore") {
      await tx.update(candidates).set({ status: "open", updatedAt: now }).where(eq(candidates.id, candidate.id));
      const demoIds = new Set(
        (await tx.select({ userId: profiles.userId }).from(profiles).where(and(inArray(profiles.userId, participantIds), eq(profiles.isDemo, true)))).map((d) => d.userId),
      );
      for (const slot of slots) {
        const simulated = deps.config.DEMO_PARTICIPANT_SIMULATION && demoIds.has(slot.userId) && !candidate.isSimulated;
        const delay = SIM_RESPONSE_MIN_MS + seededUniform(`${candidate.id}:${slot.userId}:delay`) * SIM_RESPONSE_SPREAD_MS;
        const respondAt = Math.min(now.getTime() + delay, candidate.commitmentDeadline.getTime() - 5_000);
        await tx
          .update(candidateSlots)
          .set({ status: "invited", simulatedResponseAt: simulated ? new Date(respondAt) : null })
          .where(eq(candidateSlots.id, slot.id));
      }
      if (candidate.isMaterial) {
        await createVault(tx, {
          candidate,
          inferenceRecordId: record.id,
          activationThreshold: template!.policy.activationThreshold,
          submissionGraceMs: submissionGraceMs(deps.config),
          now,
        });
      }
      await notify("candidate.exposed", [...participantIds, candidate.proposerUserId ?? ""].filter(Boolean), { action: decision.action });
    } else {
      await tx
        .update(candidates)
        .set({ status: decision.action === "hold" ? "held" : "rejected", updatedAt: now })
        .where(eq(candidates.id, candidate.id));
      await notify(decision.action === "hold" ? "candidate.held" : "candidate.rejected", [candidate.proposerUserId ?? ""].filter(Boolean), { reasons: decision.reasons });
    }
  });
}

export async function persistRun(
  deps: AppDeps,
  run: { ctx: FormationContext; now: Date },
  result: ReturnType<typeof generateForIntent>,
  args: { origin: CandidateRow["origin"]; originIntentId: string | null; proposerUserId: string; isSimulated: boolean; triggeredBy: string | null },
): Promise<string[]> {
  const ids: string[] = [];
  for (const draft of result.drafts) {
    const row = await deps.db.transaction((tx) =>
      persistDraft(tx, draft, {
        origin: args.origin,
        originIntentId: args.originIntentId,
        proposerUserId: args.proposerUserId,
        isSimulated: args.isSimulated,
        inputs: draftInputs(run.ctx, draft),
        disputeWindowMinutes: draft.template.disputeWindowMinutes,
        now: run.now,
      }),
    );
    ids.push(row.id);
    await evaluateCandidate(deps, row.id);
  }
  await deps.db.insert(generationLogs).values({
    id: uuidv7(run.now.getTime()),
    triggeredBy: args.triggeredBy,
    origin: args.origin,
    considered: result.considered,
    feasible: result.feasible,
    generated: ids.length,
    rejections: result.rejections,
    candidateIds: ids,
  });
  if (!args.isSimulated && args.triggeredBy) {
    await recordActivity(
      deps.db,
      ids.map((id) => ({ userId: args.triggeredBy, type: "candidate.generated" as const, subjectType: "candidate", subjectId: id })),
    );
  }
  return ids;
}

export async function formFromIntent(deps: AppDeps, userId: string, intentId: string, maxCandidates = 3): Promise<FormationRunDto> {
  const intent = await getOwnIntent(deps.db, userId, intentId);
  if (intent.status !== "active") throw errors.conflict("INTENT_NOT_ACTIVE", "This intent is no longer active");
  if (intent.lat === null || intent.lon === null) throw errors.unprocessable("INTENT_NOT_ELIGIBLE", "This ask has no place. Make a new one and choose where you want to meet.");
  const point = { lat: intent.lat, lon: intent.lon };
  const run = await formationContext(deps, intent.mode, point);
  const anchor = run.ctx.pool.find((m) => m.userId === userId && m.intentId === intentId);
  if (!anchor) throw errors.unprocessable("INTENT_NOT_ELIGIBLE", "Complete your profile and keep the intent window in the future to search for guilds");
  anchor.windowStart = intent.windowStart > run.now ? intent.windowStart : run.now;
  anchor.windowEnd = intent.windowEnd;
  anchor.roles = anchor.roles.length > 0 ? anchor.roles : intent.rolesOffered;
  const place: DraftPlace = {
    label: intent.city && intent.state ? placeLabel({ city: intent.city, state: intent.state }, "city") : intent.placeLabel,
    city: intent.city,
    state: intent.state,
    point,
    meetingPoint: intent.street ? intent.placeLabel : null,
  };
  const result = generateForIntent(run.ctx, anchor, { mode: intent.mode, maxGroupSize: intent.maxGroupSize, place }, maxCandidates);
  const ids = await persistRun(deps, run, result, {
    origin: "intent",
    originIntentId: intent.id,
    proposerUserId: userId,
    isSimulated: false,
    triggeredBy: userId,
  });
  return { generated: await guildSummaries(deps.db, ids, userId), considered: result.considered, feasible: result.feasible, rejections: result.rejections };
}

export async function formFromProposal(deps: AppDeps, userId: string, input: ProposeGuildInput): Promise<FormationRunDto> {
  const [template] = await deps.db
    .select()
    .from(templates)
    .where(and(eq(templates.slug, input.templateSlug), eq(templates.status, "active")))
    .orderBy(desc(templates.version))
    .limit(1);
  if (!template) throw errors.validation("Unknown template", { field: "templateSlug" });
  const chosen = resolvePlace(input.place);
  const point = { lat: chosen.lat, lon: chosen.lon };
  const run = await formationContext(deps, template.mode, point);
  const start = new Date(input.startAt);
  if (start.getTime() <= run.now.getTime()) throw errors.validation("The start time must be in the future", { field: "startAt" });
  const end = new Date(start.getTime() + template.durationMinutes * 60_000);
  const anchor = await proposerAsMember(deps.db, run.ctx, userId, { start, end }, point);
  const result = generateForProposal(run.ctx, anchor, {
    template,
    start,
    place: { label: placeLabel(chosen, "city"), city: chosen.city, state: chosen.state, point, meetingPoint: chosen.street ? placeLabel(chosen) : null },
    commitmentDeadline: new Date(input.commitmentDeadline),
    proposerRole: input.proposerRole,
    title: input.title,
  });
  const ids = await persistRun(deps, run, result, {
    origin: "proposal",
    originIntentId: null,
    proposerUserId: userId,
    isSimulated: false,
    triggeredBy: userId,
  });
  return { generated: await guildSummaries(deps.db, ids, userId), considered: result.considered, feasible: result.feasible, rejections: result.rejections };
}

// ---------------------------------------------------------------------------------------------
// Consent and formation

function quorumReached(candidate: CandidateRow, slots: SlotRow[]): boolean {
  const accepted = slots.filter((s) => s.status === "accepted");
  return candidate.roles.filter((r) => r.mandatory).every((r) => accepted.filter((s) => s.roleSlug === r.slug).length >= r.min);
}

/** After any commitment or deposit: fund, activate and mark formed when every predicate holds. */
export async function checkFormation(deps: AppDeps, tx: DbExecutor, candidateId: string, now: Date): Promise<boolean> {
  const candidate = await lockCandidate(tx, candidateId);
  if (candidate.status !== "open") return false;
  const slots = await slotsOf(tx, candidateId);
  if (!quorumReached(candidate, slots)) return false;
  let vaultState: VaultState | null = null;
  if (candidate.isMaterial) {
    let vault = await vaultForCandidate(tx, candidateId);
    if (!vault) return false;
    vault = await tryFund(tx, vault, candidate, slots, now);
    if (vault.state === "funded") {
      const topic = await getFormationTopic(tx);
      const [record] = await tx
        .select()
        .from(inferenceRecords)
        .where(and(eq(inferenceRecords.candidateId, candidateId), eq(inferenceRecords.status, "complete")))
        .orderBy(desc(inferenceRecords.createdAt))
        .limit(1);
      const verification = record ? verifyInferenceRecord(deps.signer, record, topic, candidate) : { hashValid: false, signatureValid: false };
      vault = await tryActivate(
        tx,
        vault,
        candidate,
        { value: record?.value ?? null, integrity: verification.hashValid && verification.signatureValid !== false },
        topic.id,
        now,
      );
    }
    if (vault.state !== "active") return false;
    vaultState = vault.state;
  }
  await tx.update(candidates).set({ status: "formed", formedAt: now, updatedAt: now }).where(eq(candidates.id, candidateId));
  await recordOutcome(tx, {
    candidate,
    slots,
    value: 1,
    vaultState,
    disputeWindowMs: disputeWindowMs(deps.config, candidate.disputeWindowMinutes),
    now,
  });
  if (!candidate.isSimulated) {
    const people = [...new Set([...slots.filter((s) => s.status === "accepted").map((s) => s.userId), candidate.proposerUserId ?? ""].filter(Boolean))];
    await recordActivity(
      tx,
      people.map((userId) => ({ userId, type: "guild.formed" as const, subjectType: "candidate", subjectId: candidateId, payload: { title: candidate.title } })),
    );
  }
  return true;
}

/** Shared acceptance path for participants and the demo-participant simulator. */
export async function acceptSlot(
  deps: AppDeps,
  tx: DbExecutor,
  args: { candidate: CandidateRow; slot: SlotRow; source: ResponseSource; wallet: { address: string; pubKey: string; signature: string } | null; now: Date },
): Promise<void> {
  const { candidate, slot, now } = args;
  const slots = await slotsOf(tx, candidate.id);
  const roleSpec = candidate.roles.find((r) => r.slug === slot.roleSlug);
  const acceptedInRole = slots.filter((s) => s.roleSlug === slot.roleSlug && s.status === "accepted").length;
  if (roleSpec && acceptedInRole >= roleSpec.max) throw errors.conflict("ROLE_FULL", "This role is already filled");
  const commitmentHash = contentHash({
    candidate: candidate.contentHash,
    nonce: candidate.nonce,
    slot: slot.id,
    userId: slot.userId,
    role: slot.roleSlug,
    signature: args.wallet?.signature ?? null,
  });
  await tx
    .update(candidateSlots)
    .set({
      status: "accepted",
      respondedAt: now,
      responseSource: args.source,
      commitmentHash,
      walletAddress: args.wallet?.address ?? null,
      walletPubKey: args.wallet?.pubKey ?? null,
      walletSignature: args.wallet?.signature ?? null,
    })
    .where(and(eq(candidateSlots.id, slot.id), eq(candidateSlots.status, "invited")));
  if (!candidate.isSimulated) {
    await recordActivity(tx, [
      {
        userId: slot.userId,
        type: "commitment.accepted",
        subjectType: "candidate",
        subjectId: candidate.id,
        payload: { title: candidate.title, role: slot.roleSlug },
        isSimulated: args.source === "simulated_participant",
      },
      ...(candidate.proposerUserId && candidate.proposerUserId !== slot.userId
        ? [
            {
              userId: candidate.proposerUserId,
              type: "commitment.accepted" as const,
              subjectType: "candidate",
              subjectId: candidate.id,
              payload: { title: candidate.title, role: slot.roleSlug, participant: slot.userId },
              isSimulated: args.source === "simulated_participant",
            },
          ]
        : []),
    ]);
  }
}

export async function commitToGuild(deps: AppDeps, userId: string, candidateId: string, input: CommitInput): Promise<void> {
  const now = deps.clock.now();
  await deps.db.transaction(async (tx) => {
    const candidate = await lockCandidate(tx, candidateId);
    const [slot] = await tx
      .select()
      .from(candidateSlots)
      .where(and(eq(candidateSlots.id, input.slotId), eq(candidateSlots.candidateId, candidateId), eq(candidateSlots.userId, userId)))
      .limit(1);
    if (!slot) throw errors.notFound("Your slot in this guild");
    if (slot.status === "accepted") return;
    if (candidate.status !== "open" && candidate.status !== "formed") throw errors.conflict("GUILD_NOT_OPEN", "This guild is not accepting commitments");
    if (now.getTime() >= candidate.commitmentDeadline.getTime()) throw errors.conflict("DEADLINE_PASSED", "The commitment deadline has passed");
    if (slot.status !== "invited") throw errors.conflict("SLOT_NOT_INVITED", `This invitation is ${slot.status}`);
    const wallet = candidate.isMaterial ? await verifyCommitmentProof(tx, userId, input.walletProof, commitmentMessage(candidate, slot)) : null;
    await acceptSlot(deps, tx, { candidate, slot, source: "participant", wallet, now });
    await checkFormation(deps, tx, candidateId, now);
  });
}

export async function declineGuild(deps: AppDeps, userId: string, candidateId: string, input: DeclineInput, source: ResponseSource = "participant"): Promise<void> {
  const now = deps.clock.now();
  await deps.db.transaction(async (tx) => {
    const candidate = await lockCandidate(tx, candidateId);
    const [slot] = await tx
      .select()
      .from(candidateSlots)
      .where(and(eq(candidateSlots.id, input.slotId), eq(candidateSlots.candidateId, candidateId), eq(candidateSlots.userId, userId)))
      .limit(1);
    if (!slot) throw errors.notFound("Your slot in this guild");
    if (slot.status === "declined") return;
    if (slot.status !== "invited") throw errors.conflict("SLOT_NOT_INVITED", `This invitation is ${slot.status}`);
    await tx.update(candidateSlots).set({ status: "declined", respondedAt: now, responseSource: source }).where(eq(candidateSlots.id, slot.id));
    if (!candidate.isSimulated) {
      await recordActivity(tx, {
        userId,
        type: "commitment.declined",
        subjectType: "candidate",
        subjectId: candidateId,
        payload: { title: candidate.title, role: slot.roleSlug },
        isSimulated: source === "simulated_participant",
      });
    }
  });
}

export async function depositToVault(deps: AppDeps, userId: string, candidateId: string, asset: AssetCode) {
  const now = deps.clock.now();
  return deps.db.transaction(async (tx) => {
    if (!(await activeWallet(tx, userId))) throw errors.walletRequired();
    const candidate = await lockCandidate(tx, candidateId);
    if (!candidate.isMaterial) throw errors.conflict("NO_VAULT", "This guild has no vault");
    const vault = await vaultForCandidate(tx, candidateId);
    if (!vault) throw errors.conflict("NO_VAULT", "This guild has no vault yet");
    const result = await deposit(tx, { vault, candidate, userId, asset, source: "participant", now });
    await checkFormation(deps, tx, candidateId, now);
    return result;
  });
}

export async function cancelGuild(deps: AppDeps, userId: string, candidateId: string): Promise<void> {
  const now = deps.clock.now();
  await deps.db.transaction(async (tx) => {
    const candidate = await lockCandidate(tx, candidateId);
    if (candidate.proposerUserId !== userId) throw errors.forbidden("Only the proposer can cancel this guild");
    if (candidate.status !== "open") throw errors.conflict("NOT_CANCELLABLE", "Only guilds that have not formed can be cancelled");
    await tx.update(candidates).set({ status: "cancelled", cancelledAt: now, updatedAt: now }).where(eq(candidates.id, candidateId));
    await tx
      .update(candidateSlots)
      .set({ status: "withdrawn", respondedAt: now })
      .where(and(eq(candidateSlots.candidateId, candidateId), eq(candidateSlots.status, "invited")));
    const vault = await vaultForCandidate(tx, candidateId);
    if (vault && (vault.state === "created" || vault.state === "funded")) {
      await refundAll(tx, vault, candidate, { kind: "user", userId }, "Cancelled by the proposer before formation");
    }
    const slots = await slotsOf(tx, candidateId);
    // Cancellations count as non-formation in the production estimand (paper §9.2).
    await recordOutcome(tx, { candidate, slots, value: 0, vaultState: vault ? "refunded" : null, disputeWindowMs: disputeWindowMs(deps.config, candidate.disputeWindowMinutes), now });
    const people = [...new Set(slots.filter((s) => s.status !== "proposed").map((s) => s.userId))];
    await recordActivity(
      tx,
      people.map((p) => ({ userId: p, type: "guild.cancelled" as const, subjectType: "candidate", subjectId: candidateId, payload: { title: candidate.title } })),
    );
  });
}

/** Proposer records attendance once the guild has started; reputation updates by role (whitepaper v0.1 §9.3). */
export async function submitGuildEvidence(deps: AppDeps, userId: string, candidateId: string, input: EvidenceInput): Promise<void> {
  const now = deps.clock.now();
  await deps.db.transaction(async (tx) => {
    const candidate = await lockCandidate(tx, candidateId);
    if (candidate.proposerUserId !== userId) throw errors.forbidden("Only the proposer can submit completion evidence");
    if (candidate.status !== "formed") throw errors.conflict("NOT_FORMED", "Evidence can only be submitted for formed guilds");
    if (now.getTime() < candidate.scheduledStart.getTime()) throw errors.conflict("NOT_STARTED", "Attendance can be recorded once the guild has started");
    const slots = await slotsOf(tx, candidateId);
    const accepted = new Map(slots.filter((s) => s.status === "accepted").map((s) => [s.id, s]));
    for (const entry of input.attendance) {
      const slot = accepted.get(entry.slotId);
      if (!slot) throw errors.validation("Attendance can only be recorded for committed participants", { slotId: entry.slotId });
      if (slot.attended !== null) continue;
      await tx.update(candidateSlots).set({ attended: entry.attended }).where(eq(candidateSlots.id, slot.id));
      await tx
        .update(participantRoles)
        .set(
          entry.attended
            ? { successes: sql`${participantRoles.successes} + 1`, lastOutcomeAt: now }
            : { failures: sql`${participantRoles.failures} + 1`, lastOutcomeAt: now },
        )
        .where(and(eq(participantRoles.userId, slot.userId), eq(participantRoles.roleSlug, slot.roleSlug)));
    }
    if (candidate.isMaterial) {
      const vault = await vaultForCandidate(tx, candidateId);
      if (!vault || vault.state !== "active") throw errors.conflict("VAULT_NOT_ACTIVE", "The vault is not active");
      await submitEvidence(tx, vault, userId, disputeWindowMs(deps.config, candidate.disputeWindowMinutes), now);
    } else {
      await tx.update(candidates).set({ status: "completed", completedAt: now, updatedAt: now }).where(eq(candidates.id, candidateId));
    }
    const people = [...new Set([...accepted.values()].map((s) => s.userId))];
    await recordActivity(
      tx,
      people.map((p) => ({ userId: p, type: "guild.completed" as const, subjectType: "candidate", subjectId: candidateId, payload: { title: candidate.title, settlementPending: candidate.isMaterial } })),
    );
  });
}

export async function raiseDispute(deps: AppDeps, userId: string, candidateId: string, input: DisputeInput): Promise<void> {
  const now = deps.clock.now();
  await deps.db.transaction(async (tx) => {
    const candidate = await lockCandidate(tx, candidateId);
    const slots = await slotsOf(tx, candidateId);
    const isParty = candidate.proposerUserId === userId || slots.some((s) => s.userId === userId && s.status === "accepted");
    if (!isParty) throw errors.forbidden("Only committed participants or the proposer can raise a dispute");
    const vault = await vaultForCandidate(tx, candidateId);
    if (vault && vault.state === "submitted" && vault.disputeEndsAt && now < vault.disputeEndsAt) {
      await markDisputed(tx, vault, userId, `Settlement disputed: ${input.reason}`);
      await tx.insert(disputes).values({ id: uuidv7(now.getTime()), candidateId, vaultId: vault.id, raisedBy: userId, reason: input.reason });
    } else {
      const [outcome] = await tx.select().from(outcomes).where(eq(outcomes.candidateId, candidateId)).limit(1);
      if (!outcome || outcome.status !== "provisional" || now >= outcome.disputeEndsAt) {
        throw errors.conflict("NOT_DISPUTABLE", "There is nothing open to dispute for this guild right now");
      }
      await openOutcomeDispute(tx, outcome.id);
      await tx.insert(disputes).values({ id: uuidv7(now.getTime()), candidateId, outcomeId: outcome.id, raisedBy: userId, reason: input.reason });
    }
    const people = [...new Set([...slots.filter((s) => s.status === "accepted").map((s) => s.userId), candidate.proposerUserId ?? ""].filter(Boolean))];
    await recordActivity(
      tx,
      people.map((p) => ({ userId: p, type: "outcome.disputed" as const, subjectType: "candidate", subjectId: candidateId, payload: { title: candidate.title } })),
    );
  });
}

export async function resolveDispute(deps: AppDeps, stewardUserId: string, disputeId: string, input: ResolveDisputeInput): Promise<void> {
  if (!(await isSteward(deps, stewardUserId))) throw errors.forbidden("Only stewards can resolve disputes");
  const now = deps.clock.now();
  await deps.db.transaction(async (tx) => {
    const [dispute] = await tx.select().from(disputes).where(eq(disputes.id, disputeId)).limit(1);
    if (!dispute) throw errors.notFound("Dispute");
    if (dispute.status !== "open") throw errors.conflict("DISPUTE_CLOSED", "This dispute is already resolved");
    const candidate = await lockCandidate(tx, dispute.candidateId);
    const slots = await slotsOf(tx, candidate.id);
    if (candidate.proposerUserId === stewardUserId || slots.some((s) => s.userId === stewardUserId && s.status !== "proposed")) {
      throw errors.forbidden("Stewards cannot resolve disputes for guilds they belong to");
    }
    const upheld = input.resolution === "upheld";
    if (dispute.vaultId) {
      const vault = await vaultForCandidate(tx, candidate.id);
      if (!vault || vault.state !== "disputed") throw errors.conflict("VAULT_NOT_DISPUTED", "The vault is not in dispute");
      if (upheld) await refundAll(tx, vault, candidate, { kind: "user", userId: stewardUserId }, `Dispute upheld: ${input.note}`);
      else await settle(tx, vault, candidate, slots, { kind: "user", userId: stewardUserId }, `Dispute rejected: ${input.note}`);
      await tx.update(candidates).set({ status: "completed", completedAt: now, updatedAt: now }).where(eq(candidates.id, candidate.id));
    } else if (dispute.outcomeId) {
      await resolveOutcomeDispute(tx, dispute.outcomeId, upheld);
    }
    await tx
      .update(disputes)
      .set({ status: input.resolution, resolutionNote: input.note, resolvedBy: stewardUserId, resolvedAt: now })
      .where(eq(disputes.id, dispute.id));
  });
}

// ---------------------------------------------------------------------------------------------
// Scheduled lifecycle work

/** Close an open candidate as not formed: expire invitations, refund any vault, record F = 0. */
export async function failOpenCandidate(deps: AppDeps, tx: DbExecutor, candidateId: string, now: Date): Promise<void> {
  const candidate = await lockCandidate(tx, candidateId);
  if (candidate.status !== "open") return;
  await tx.update(candidates).set({ status: "failed", failedAt: now, updatedAt: now }).where(eq(candidates.id, candidateId));
  await tx
    .update(candidateSlots)
    .set({ status: "expired", respondedAt: now })
    .where(and(eq(candidateSlots.candidateId, candidateId), eq(candidateSlots.status, "invited")));
  const vault = await vaultForCandidate(tx, candidateId);
  let vaultState: "refunded" | null = null;
  if (vault && ["created", "funded"].includes(vault.state)) {
    await refundAll(tx, vault, candidate, { kind: "system", userId: null }, "Formation deadline passed without quorum and activation");
    vaultState = "refunded";
  }
  const slots = await slotsOf(tx, candidateId);
  await recordOutcome(tx, { candidate, slots, value: 0, vaultState, disputeWindowMs: disputeWindowMs(deps.config, candidate.disputeWindowMinutes), now });
  if (!candidate.isSimulated) {
    const people = [...new Set([...slots.filter((s) => s.status !== "proposed").map((s) => s.userId), candidate.proposerUserId ?? ""].filter(Boolean))];
    await recordActivity(
      tx,
      people.map((p) => ({ userId: p, type: "guild.failed" as const, subjectType: "candidate", subjectId: candidateId, payload: { title: candidate.title } })),
    );
  }
}

/** Open guilds past their deadline fail (refunds, F = 0); unanswered invitations expire. */
export async function processDeadlines(deps: AppDeps, limit = 25): Promise<number> {
  const now = deps.clock.now();
  const due = await deps.db
    .select({ id: candidates.id })
    .from(candidates)
    .where(and(eq(candidates.status, "open"), lte(candidates.commitmentDeadline, now)))
    .limit(limit);
  for (const { id } of due) {
    await deps.db.transaction((tx) => failOpenCandidate(deps, tx, id, now));
  }
  // Formed guilds keep accepting optional seats until the deadline; afterwards remaining invitations lapse.
  const lapsed = await deps.db
    .select({ id: candidateSlots.id })
    .from(candidateSlots)
    .innerJoin(candidates, eq(candidates.id, candidateSlots.candidateId))
    .where(and(eq(candidateSlots.status, "invited"), lte(candidates.commitmentDeadline, now)))
    .limit(200);
  if (lapsed.length > 0) {
    await deps.db
      .update(candidateSlots)
      .set({ status: "expired", respondedAt: now })
      .where(inArray(candidateSlots.id, lapsed.map((l) => l.id)));
  }
  return due.length;
}

/** Settle vaults whose dispute window closed and refund active vaults whose evidence never arrived. */
export async function processVaultTimers(deps: AppDeps, limit = 25): Promise<number> {
  const now = deps.clock.now();
  const db: Database = deps.db;
  const settleDue = await db
    .select({ candidateId: vaults.candidateId })
    .from(vaults)
    .where(and(eq(vaults.state, "submitted"), lte(vaults.disputeEndsAt, now)))
    .limit(limit);
  const refundDue = await db
    .select({ candidateId: vaults.candidateId })
    .from(vaults)
    .where(and(eq(vaults.state, "active"), lte(vaults.submissionDeadline, now)))
    .limit(limit);
  for (const { candidateId } of settleDue) {
    await db.transaction(async (tx) => {
      const candidate = await lockCandidate(tx, candidateId);
      const vault = await vaultForCandidate(tx, candidateId);
      if (!vault || vault.state !== "submitted") return;
      await settle(tx, vault, candidate, await slotsOf(tx, candidateId), { kind: "system", userId: null }, "Dispute window closed without a dispute");
      await tx.update(candidates).set({ status: "completed", completedAt: now, updatedAt: now }).where(eq(candidates.id, candidateId));
    });
  }
  for (const { candidateId } of refundDue) {
    await db.transaction(async (tx) => {
      const candidate = await lockCandidate(tx, candidateId);
      const vault = await vaultForCandidate(tx, candidateId);
      if (!vault || vault.state !== "active") return;
      await refundAll(tx, vault, candidate, { kind: "system", userId: null }, "No completion evidence before the submission deadline");
    });
  }
  return settleDue.length + refundDue.length;
}

/** Re-poll candidates whose live network inference was still pending. */
export async function processPendingEvaluations(deps: AppDeps, limit = 10): Promise<number> {
  const pending = await deps.db
    .select({ id: candidates.id })
    .from(candidates)
    .where(eq(candidates.status, "evaluating"))
    .limit(limit);
  for (const { id } of pending) await evaluateCandidate(deps, id);
  return pending.length;
}

/**
 * The organiser names the exact spot ("Blue Bottle on Dean St, by the window"). It can be set or
 * changed until the plan starts and is only ever shown to members who have committed.
 */
export async function setMeetingPoint(deps: AppDeps, userId: string, candidateId: string, meetingPoint: string): Promise<void> {
  const now = deps.clock.now();
  await deps.db.transaction(async (tx) => {
    const candidate = await lockCandidate(tx, candidateId);
    if (candidate.isSimulated) throw errors.notFound("Guild");
    if (candidate.proposerUserId !== userId) throw errors.forbidden("Only the organiser can set the meeting spot");
    if (candidate.status !== "open" && candidate.status !== "formed") throw errors.conflict("NOT_EDITABLE", "The meeting spot can only be set while the group is forming or confirmed");
    if (now.getTime() >= candidate.scheduledEnd.getTime()) throw errors.conflict("NOT_EDITABLE", "This plan has already ended");
    const changed = candidate.meetingPoint !== meetingPoint;
    await tx.update(candidates).set({ meetingPoint, updatedAt: now }).where(eq(candidates.id, candidateId));
    if (!changed || candidate.status !== "formed") return;
    const committed = (await slotsOf(tx, candidateId)).filter((s) => s.status === "accepted" && s.userId !== userId).map((s) => s.userId);
    await recordActivity(
      tx,
      [...new Set(committed)].map((member) => ({ userId: member, type: "guild.meeting_point" as const, subjectType: "candidate", subjectId: candidateId, payload: { title: candidate.title } })),
    );
  });
}
