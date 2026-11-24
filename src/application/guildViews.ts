/**
 * Read models for guilds. Visibility follows the paper's privacy boundary: a candidate is visible to
 * its proposer and to participants who were actually invited; the exact meeting point is disclosed
 * only to committed participants after the guild forms (paper §6.3).
 */
import { and, desc, eq, inArray, ne, or } from "drizzle-orm";
import type { GuildDetailDto, GuildSummaryDto, InferenceRecordDto, TimelineEventDto } from "@allora-global/shared/contracts";
import type { DbExecutor } from "../platform/db/client";
import {
  candidateSlots,
  candidates,
  decisions,
  disputes,
  inferenceRecords,
  outcomes,
  profiles,
  roles,
  templates,
  topicScores,
  topicWorkers,
  vaults,
} from "../platform/db/schema";
import { errors } from "../platform/errors";
import type { AppDeps } from "../platform/context";
import { verifyInferenceRecord } from "../intelligence/runtime";
import { getFormationTopic } from "../intelligence/topic";
import { participantObligations, vaultDto } from "../execution/vaults";
import { commitmentMessage, isSteward } from "./guildRules";

type CandidateRow = typeof candidates.$inferSelect;
type SlotRow = typeof candidateSlots.$inferSelect;

export type GuildView = "invitations" | "forming" | "active" | "past" | "all";

function requiredCount(c: CandidateRow): number {
  return c.roles.filter((r) => r.mandatory).reduce((a, r) => a + r.min, 0);
}

export async function guildSummaries(db: DbExecutor, ids: string[], viewerUserId: string): Promise<GuildSummaryDto[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .select({ c: candidates, templateTitle: templates.title })
    .from(candidates)
    .innerJoin(templates, eq(templates.id, candidates.templateId))
    .where(inArray(candidates.id, ids));
  const slots = await db.select().from(candidateSlots).where(inArray(candidateSlots.candidateId, ids));
  const records = await db
    .select({ candidateId: inferenceRecords.candidateId, value: inferenceRecords.value, ci: inferenceRecords.confidenceInterval, createdAt: inferenceRecords.createdAt })
    .from(inferenceRecords)
    .where(and(inArray(inferenceRecords.candidateId, ids), eq(inferenceRecords.status, "complete")));
  const decisionRows = await db.select({ candidateId: decisions.candidateId, action: decisions.action }).from(decisions).where(inArray(decisions.candidateId, ids));
  const vaultRows = await db.select({ candidateId: vaults.candidateId, state: vaults.state }).from(vaults).where(inArray(vaults.candidateId, ids));

  const order = new Map(ids.map((id, idx) => [id, idx]));
  return rows
    .sort((a, b) => (order.get(a.c.id) ?? 0) - (order.get(b.c.id) ?? 0))
    .map(({ c, templateTitle }) => {
      const mine = slots.find((s) => s.candidateId === c.id && s.userId === viewerUserId);
      const record = records.filter((r) => r.candidateId === c.id).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
      const committed = slots.filter((s) => s.candidateId === c.id && s.status === "accepted").length;
      return {
        id: c.id,
        title: c.title,
        mode: c.mode,
        status: c.status,
        templateTitle,
        scheduledStart: c.scheduledStart.toISOString(),
        scheduledEnd: c.scheduledEnd.toISOString(),
        commitmentDeadline: c.commitmentDeadline.toISOString(),
        placeLabel: c.placeLabel,
        probability: record?.value ?? null,
        ciLow: record?.ci.find((x) => x.percentile === 2.28)?.value ?? null,
        ciHigh: record?.ci.find((x) => x.percentile === 97.72)?.value ?? null,
        decisionAction: decisionRows.find((d) => d.candidateId === c.id)?.action ?? null,
        myRole: mine?.roleSlug ?? null,
        mySlotStatus: mine?.status ?? null,
        isProposer: c.proposerUserId === viewerUserId,
        committed,
        required: requiredCount(c),
        isMaterial: c.isMaterial,
        isSimulated: c.isSimulated,
        vaultState: vaultRows.find((v) => v.candidateId === c.id)?.state ?? null,
        createdAt: c.createdAt.toISOString(),
      };
    });
}

export async function listGuilds(db: DbExecutor, viewerUserId: string, view: GuildView): Promise<GuildSummaryDto[]> {
  const memberIds = await db
    .select({ id: candidateSlots.candidateId })
    .from(candidateSlots)
    .where(and(eq(candidateSlots.userId, viewerUserId), ne(candidateSlots.status, "proposed")));
  const ids = await db
    .select({ id: candidates.id })
    .from(candidates)
    .where(
      and(
        eq(candidates.isSimulated, false),
        or(eq(candidates.proposerUserId, viewerUserId), memberIds.length ? inArray(candidates.id, memberIds.map((m) => m.id)) : undefined),
      ),
    )
    .orderBy(desc(candidates.createdAt))
    .limit(100);
  const all = await guildSummaries(db, ids.map((r) => r.id), viewerUserId);
  const filter: Record<GuildView, (g: GuildSummaryDto) => boolean> = {
    invitations: (g) => g.mySlotStatus === "invited" && (g.status === "open" || g.status === "formed"),
    forming: (g) => ["evaluating", "open"].includes(g.status) && g.mySlotStatus !== "invited",
    active: (g) => g.status === "formed",
    past: (g) => ["failed", "cancelled", "completed", "held", "rejected"].includes(g.status),
    all: () => true,
  };
  return all.filter(filter[view]);
}

function assertVisible(candidate: CandidateRow, slots: SlotRow[], viewerUserId: string): void {
  const visible = candidate.proposerUserId === viewerUserId || slots.some((s) => s.userId === viewerUserId && s.status !== "proposed");
  if (!visible || candidate.isSimulated) throw errors.notFound("Guild");
}

export async function inferenceDto(
  deps: AppDeps,
  db: DbExecutor,
  record: typeof inferenceRecords.$inferSelect,
  candidate: CandidateRow,
): Promise<InferenceRecordDto> {
  const topic = await getFormationTopic(db);
  const names = new Map(
    (await db.select({ key: topicWorkers.key, name: topicWorkers.name }).from(topicWorkers).where(eq(topicWorkers.topicId, topic.id))).map((w) => [w.key, w.name]),
  );
  const verification = verifyInferenceRecord(deps.signer, record, topic, candidate);
  return {
    id: record.id,
    epoch: record.epoch,
    provider: record.provider,
    network: record.network,
    alloraTopicId: record.alloraTopicId,
    alloraBlockHeight: record.alloraBlockHeight,
    status: record.status,
    value: record.value,
    naiveValue: record.naiveValue,
    contextPoolValue: record.contextPoolValue,
    equalValue: record.equalValue,
    confidenceInterval: record.confidenceInterval,
    inferers: record.inferers.map((i) => ({ ...i, name: names.get(i.key) ?? i.key })),
    forecasters: record.forecasters.map((f) => ({ ...f, name: names.get(f.key) ?? f.key })),
    diagnostics: record.diagnostics,
    featureSnapshot: record.featureSnapshot,
    recordHash: record.recordHash,
    signature: record.signature,
    signerKeyId: record.signerKeyId,
    signatureValid: verification.hashValid ? verification.signatureValid : false,
    isSimulated: record.isSimulated,
    createdAt: record.createdAt.toISOString(),
  };
}

export async function guildDetail(deps: AppDeps, candidateId: string, viewerUserId: string): Promise<GuildDetailDto> {
  const db = deps.db;
  const now = deps.clock.now();
  const [candidate] = await db.select().from(candidates).where(eq(candidates.id, candidateId)).limit(1);
  if (!candidate) throw errors.notFound("Guild");
  const slots = await db.select().from(candidateSlots).where(eq(candidateSlots.candidateId, candidateId));
  assertVisible(candidate, slots, viewerUserId);

  const [summary] = await guildSummaries(db, [candidateId], viewerUserId);
  const [template] = await db.select().from(templates).where(eq(templates.id, candidate.templateId)).limit(1);
  const roleRows = await db.select().from(roles);
  const roleName = (slug: string) => roleRows.find((r) => r.slug === slug)?.name ?? slug;
  const people = await db
    .select({ userId: profiles.userId, handle: profiles.handle, displayName: profiles.displayName, isDemo: profiles.isDemo })
    .from(profiles)
    .where(inArray(profiles.userId, slots.map((s) => s.userId)));
  const [record] = await db
    .select()
    .from(inferenceRecords)
    .where(eq(inferenceRecords.candidateId, candidateId))
    .orderBy(desc(inferenceRecords.createdAt))
    .limit(1);
  const [decision] = await db.select().from(decisions).where(eq(decisions.candidateId, candidateId)).limit(1);
  const [vault] = await db.select().from(vaults).where(eq(vaults.candidateId, candidateId)).limit(1);
  const [outcome] = await db.select().from(outcomes).where(eq(outcomes.candidateId, candidateId)).limit(1);
  const [score] = record ? await db.select().from(topicScores).where(eq(topicScores.inferenceRecordId, record.id)).limit(1) : [];
  const disputeRows = await db
    .select({ d: disputes, handle: profiles.handle })
    .from(disputes)
    .innerJoin(profiles, eq(profiles.userId, disputes.raisedBy))
    .where(eq(disputes.candidateId, candidateId))
    .orderBy(desc(disputes.createdAt));

  const mine = slots.find((s) => s.userId === viewerUserId);
  const isProposer = candidate.proposerUserId === viewerUserId;
  const accepted = slots.filter((s) => s.status === "accepted");
  const isParty = isProposer || mine?.status === "accepted";
  const formedLike = candidate.status === "formed" || candidate.status === "completed";
  const openDispute = disputeRows.some((d) => d.d.status === "open");
  const beforeDeadline = now.getTime() < candidate.commitmentDeadline.getTime();
  const canRespond = mine?.status === "invited" && (candidate.status === "open" || candidate.status === "formed") && beforeDeadline;
  const myObligationsOutstanding =
    vault?.state === "created" &&
    ((mine?.status === "accepted" && participantObligations(candidate.assetTerms).length > 0) ||
      (isProposer && Boolean(candidate.assetTerms.sponsorPool)));
  const steward = await isSteward(deps, viewerUserId);

  const timeline: TimelineEventDto[] = [
    { at: candidate.createdAt.toISOString(), label: "Candidate generated by the formation engine", kind: "lifecycle", simulated: candidate.isSimulated },
  ];
  if (record) timeline.push({ at: record.createdAt.toISOString(), label: `Evaluated on the formation topic (epoch ${record.epoch})`, kind: "decision", simulated: record.isSimulated });
  if (decision) timeline.push({ at: decision.createdAt.toISOString(), label: `Decision policy: ${decision.action}`, kind: "decision", simulated: false });
  for (const s of slots) {
    if (!s.respondedAt || s.status === "proposed") continue;
    const who = people.find((p) => p.userId === s.userId)?.handle ?? "participant";
    timeline.push({
      at: s.respondedAt.toISOString(),
      label: `@${who} ${s.status === "accepted" ? "committed" : s.status} as ${roleName(s.roleSlug)}`,
      kind: "commitment",
      simulated: s.responseSource === "simulated_participant",
    });
  }
  if (candidate.formedAt) timeline.push({ at: candidate.formedAt.toISOString(), label: "Guild formed: quorum reached", kind: "lifecycle", simulated: false });
  if (candidate.failedAt) timeline.push({ at: candidate.failedAt.toISOString(), label: "Deadline passed without quorum", kind: "lifecycle", simulated: false });
  if (candidate.cancelledAt) timeline.push({ at: candidate.cancelledAt.toISOString(), label: "Cancelled by the proposer", kind: "lifecycle", simulated: false });
  if (candidate.completedAt) timeline.push({ at: candidate.completedAt.toISOString(), label: "Completed", kind: "lifecycle", simulated: false });
  if (outcome) {
    timeline.push({ at: outcome.createdAt.toISOString(), label: `Outcome recorded: F = ${outcome.value}`, kind: "outcome", simulated: outcome.containsSimulatedEvidence });
    if (outcome.finalizedAt) timeline.push({ at: outcome.finalizedAt.toISOString(), label: "Outcome final; scored by the reputer step", kind: "score", simulated: outcome.containsSimulatedEvidence });
  }

  const vaultView = vault ? await vaultDto(db, vault, candidate, viewerUserId, slots) : null;
  if (vaultView) {
    for (const t of vaultView.transitions) timeline.push({ at: t.createdAt, label: `Vault ${t.fromState} → ${t.toState}`, kind: "vault", simulated: true });
  }
  timeline.sort((a, b) => a.at.localeCompare(b.at));

  return {
    ...summary!,
    templateSlug: template!.slug,
    templateVersion: candidate.templateVersion,
    origin: candidate.origin,
    roles: candidate.roles.map((r) => ({ ...r, name: roleName(r.slug), committed: accepted.filter((s) => s.roleSlug === r.slug).length })),
    slots: slots
      .filter((s) => s.status !== "proposed" || isProposer)
      .map((s) => {
        const p = people.find((x) => x.userId === s.userId);
        return {
          id: s.id,
          handle: p?.handle ?? "unknown",
          displayName: p?.displayName ?? "Unknown",
          roleSlug: s.roleSlug,
          roleName: roleName(s.roleSlug),
          mandatory: s.mandatory,
          status: s.status,
          responseSource: s.responseSource,
          respondedAt: s.respondedAt?.toISOString() ?? null,
          isMe: s.userId === viewerUserId,
          isDemo: p?.isDemo ?? false,
          signedWithWallet: Boolean(s.walletSignature),
          attended: s.attended,
        };
      }),
    place: {
      label: candidate.placeLabel,
      capacity: candidate.capacity,
      meetingPoint: (formedLike && isParty) || isProposer ? candidate.meetingPoint : null,
      meetingPointSet: Boolean(candidate.meetingPoint),
      canSetMeetingPoint: isProposer && (candidate.status === "open" || candidate.status === "formed") && now.getTime() < candidate.scheduledEnd.getTime(),
      disclosureRule: "Everyone sees the city. The exact spot is shared only with people who have said yes, once the group is confirmed.",
    },
    assetTerms: {
      costShare: candidate.assetTerms.costShare,
      bond: candidate.assetTerms.bond,
      sponsorPool: candidate.assetTerms.sponsorPool,
      inferenceFee: candidate.assetTerms.inferenceFee,
    },
    context: candidate.context,
    inference: record ? await inferenceDto(deps, db, record, candidate) : null,
    decision: decision
      ? {
          policyVersion: decision.policyVersion,
          action: decision.action,
          eligibility: decision.eligibility,
          probability: decision.probability,
          probabilityLower: decision.probabilityLower,
          ciWidth: decision.ciWidth,
          expectedGain: decision.expectedGain,
          cvar: decision.cvar,
          score: decision.score,
          propensity: decision.propensity,
          explorationDraw: decision.explorationDraw,
          reasons: decision.reasons,
          createdAt: decision.createdAt.toISOString(),
        }
      : null,
    vault: vaultView,
    outcome: outcome
      ? {
          value: outcome.value,
          status: outcome.status,
          evidence: outcome.evidence,
          evidenceHash: outcome.evidenceHash,
          containsSimulatedEvidence: outcome.containsSimulatedEvidence,
          disputeEndsAt: outcome.disputeEndsAt.toISOString(),
          finalizedAt: outcome.finalizedAt?.toISOString() ?? null,
          score: score
            ? {
                losses: {
                  network: score.losses.network,
                  naive: score.losses.naive,
                  equal: score.losses.equal,
                  contextPool: score.losses.contextPool,
                  inferers: score.losses.inferers,
                },
                performanceScores: score.performanceScores,
              }
            : null,
        }
      : null,
    disputes: disputeRows.map(({ d, handle }) => ({
      id: d.id,
      reason: d.reason,
      status: d.status,
      raisedByHandle: handle,
      resolutionNote: d.resolutionNote,
      createdAt: d.createdAt.toISOString(),
      resolvedAt: d.resolvedAt?.toISOString() ?? null,
    })),
    timeline,
    contentHash: candidate.contentHash,
    nonce: candidate.nonce,
    outcomeSpec: candidate.outcomeSpec,
    disputeWindowMinutes: candidate.disputeWindowMinutes,
    permissions: {
      canCommit: canRespond,
      canDecline: canRespond,
      canCancel: isProposer && candidate.status === "open",
      canSubmitEvidence:
        isProposer &&
        candidate.status === "formed" &&
        now.getTime() >= candidate.scheduledStart.getTime() &&
        (!candidate.isMaterial || vault?.state === "active") &&
        accepted.some((s) => s.attended === null),
      canDispute:
        isParty &&
        !openDispute &&
        ((vault?.state === "submitted" && vault.disputeEndsAt !== null && now < vault.disputeEndsAt) ||
          (outcome?.status === "provisional" && now < outcome.disputeEndsAt)),
      canResolveDispute: steward && !isParty && mine === undefined && openDispute,
      canDeposit: Boolean(myObligationsOutstanding) && beforeDeadline,
      requiresWalletSignature: candidate.isMaterial,
    },
    commitmentMessage: canRespond && candidate.isMaterial && mine ? commitmentMessage(candidate, mine) : null,
  };
}
