/**
 * Simulation support for local development. Seeded demo participants answer invitations through a
 * deterministic behavioural model, and the simulation lab runs whole synthetic formation epochs
 * (the analogue of the concept whitepaper's Monte Carlo study). Every response, commitment,
 * outcome and score produced here is flagged as simulated and never presented as participant data.
 */
import { and, eq, gt, inArray, lte } from "drizzle-orm";
import type { SimulationLabResultDto } from "@allora-global/shared/contracts";
import { createRng, seededUniform, sigmoid } from "@allora-global/shared/synthesis";
import type { DbExecutor } from "../platform/db/client";
import { candidateSlots, candidates, intents, outcomes, profiles, topicScores, type DemoTraits } from "../platform/db/schema";
import { errors } from "../platform/errors";
import type { AppDeps } from "../platform/context";
import { generateForIntent, memberPoint } from "./formation";
import { coarseCell, type GeoPoint } from "./geo";
import { acceptSlot, checkFormation, failOpenCandidate, formationContext, lockCandidate, persistRun } from "./guilds";
import { deposit, participantObligations, vaultForCandidate } from "../execution/vaults";
import { finalizeOutcome } from "../execution/outcomes";

type CandidateRow = typeof candidates.$inferSelect;
type SlotRow = typeof candidateSlots.$inferSelect;

const MODE_EFFECT: Record<CandidateRow["mode"], number> = { work: -0.1, play: 0.2, learn: 0, social: 0.2, build: -0.05 };

/**
 * Lab epochs involve no real person and no real place: partners are laid out around a bare
 * coordinate origin so that distances between them are meaningful and nothing else is implied.
 */
const LAB_ORIGIN: GeoPoint = { lat: 0, lon: 0 };
const LAB_PLACE = "Practice run";

/**
 * Probability that a demo participant accepts. Its structure deliberately differs from every worker
 * model: cost sensitivity varies by person, hours matter per person, and each person has a hidden
 * affinity for each neighbourhood. Workers therefore face genuine, context-dependent prediction error.
 */
export function simulatedAcceptanceProbability(traits: DemoTraits, candidate: CandidateRow, slot: Pick<SlotRow, "reciprocalScore" | "userId">): number {
  const costPerHead = Number(candidate.context.costPerHead ?? 0);
  const medianBudget = Number(candidate.context.medianBudget ?? -1);
  const costRatio = costPerHead <= 0 ? 0 : costPerHead / (medianBudget > 0 ? medianBudget : 10);
  const hour = candidate.scheduledStart.getUTCHours();
  const [from, to] = traits.preferredHours;
  const inHours = from <= to ? hour >= from && hour <= to : hour >= from || hour <= to;
  const cell = candidate.lat !== null && candidate.lon !== null ? coarseCell({ lat: candidate.lat, lon: candidate.lon }) : candidate.placeLabel;
  const placeAffinity = (seededUniform(`affinity:${slot.userId}:${cell}`) - 0.5) * 0.6;
  const logit =
    traits.acceptanceBias +
    2.2 * (slot.reciprocalScore - 0.5) -
    traits.costSensitivity * costRatio +
    (inHours ? 0.5 : -0.6) +
    MODE_EFFECT[candidate.mode] +
    placeAffinity;
  return sigmoid(logit);
}

async function respondAsDemo(deps: AppDeps, tx: DbExecutor, candidate: CandidateRow, slot: SlotRow, traits: DemoTraits, now: Date): Promise<"accepted" | "declined"> {
  const p = simulatedAcceptanceProbability(traits, candidate, slot);
  const accept = seededUniform(`response:${candidate.id}:${slot.userId}`) < p;
  if (!accept) {
    await tx
      .update(candidateSlots)
      .set({ status: "declined", respondedAt: now, responseSource: "simulated_participant" })
      .where(and(eq(candidateSlots.id, slot.id), eq(candidateSlots.status, "invited")));
    return "declined";
  }
  await acceptSlot(deps, tx, { candidate, slot, source: "simulated_participant", wallet: null, now });
  if (candidate.isMaterial) {
    const vault = await vaultForCandidate(tx, candidate.id);
    if (vault && vault.state === "created") {
      const assets = new Set(participantObligations(candidate.assetTerms).map((o) => o.asset));
      if (candidate.proposerUserId === slot.userId && candidate.assetTerms.sponsorPool) assets.add(candidate.assetTerms.sponsorPool.asset);
      for (const asset of assets) {
        try {
          await deposit(tx, { vault, candidate, userId: slot.userId, asset, source: "simulated_participant", now });
        } catch (error) {
          deps.log.debug({ err: error, slot: slot.id }, "demo participant could not deposit");
        }
      }
    }
  }
  await checkFormation(deps, tx, candidate.id, now);
  return "accepted";
}

/** Answer invitations for demo participants whose scheduled response time has arrived. */
export async function processSimulatedResponses(deps: AppDeps, limit = 20): Promise<number> {
  if (!deps.config.DEMO_PARTICIPANT_SIMULATION) return 0;
  const now = deps.clock.now();
  const due = await deps.db
    .select({ slot: candidateSlots, traits: profiles.demoTraits })
    .from(candidateSlots)
    .innerJoin(profiles, eq(profiles.userId, candidateSlots.userId))
    .innerJoin(candidates, eq(candidates.id, candidateSlots.candidateId))
    .where(
      and(
        eq(candidateSlots.status, "invited"),
        lte(candidateSlots.simulatedResponseAt, now),
        eq(profiles.isDemo, true),
        inArray(candidates.status, ["open", "formed"]),
        gt(candidates.commitmentDeadline, now),
      ),
    )
    .limit(limit);
  let handled = 0;
  for (const { slot, traits } of due) {
    if (!traits) continue;
    await deps.db.transaction(async (tx) => {
      const candidate = await lockCandidate(tx, slot.candidateId);
      const [fresh] = await tx.select().from(candidateSlots).where(eq(candidateSlots.id, slot.id)).limit(1);
      if (!fresh || fresh.status !== "invited") return;
      await respondAsDemo(deps, tx, candidate, fresh, traits, now);
      handled += 1;
    });
  }
  return handled;
}

/**
 * Run synthetic formation epochs among demo participants only. Candidates the policy holds or
 * rejects produce no outcome, reproducing the selective-label problem the paper describes.
 * Synthetic outcomes are finalized immediately and scored with isSimulated = true.
 */
export async function runSimulationLab(deps: AppDeps, epochs: number): Promise<SimulationLabResultDto> {
  if (!deps.config.SIMULATION_LAB_ENABLED) throw errors.featureDisabled("The simulation lab");
  const run = await formationContext(deps, null, LAB_ORIGIN, true);
  const now = run.now;
  const rng = createRng(`lab:${now.toISOString()}`);
  const demoIntents = await deps.db
    .select({ id: intents.id, userId: intents.userId, mode: intents.mode, maxGroupSize: intents.maxGroupSize })
    .from(intents)
    .innerJoin(profiles, eq(profiles.userId, intents.userId))
    .where(and(eq(intents.status, "active"), eq(profiles.isDemo, true), gt(intents.windowEnd, now)));
  if (demoIntents.length === 0) throw errors.unprocessable("NO_DEMO_INTENTS", "No active demo intents; run `npm run db:seed:refresh-demo`");
  const traitsByUser = new Map(
    (await deps.db.select({ userId: profiles.userId, traits: profiles.demoTraits }).from(profiles).where(eq(profiles.isDemo, true))).map((p) => [p.userId, p.traits]),
  );

  const result: SimulationLabResultDto = { epochs: 0, formed: 0, failed: 0, networkBrier: 0, naiveBrier: 0, equalBrier: 0, contextPoolBrier: 0 };
  let scored = 0;
  for (let epoch = 0; epoch < epochs; epoch += 1) {
    const intent = demoIntents[Math.floor(rng() * demoIntents.length)]!;
    const anchor = run.ctx.pool.find((m) => m.intentId === intent.id);
    if (!anchor) continue;
    const place = { label: LAB_PLACE, city: null, state: null, point: memberPoint(run.ctx, anchor), meetingPoint: null };
    const generated = generateForIntent(run.ctx, anchor, { mode: intent.mode, maxGroupSize: intent.maxGroupSize, place }, 1);
    const ids = await persistRun(deps, run, generated, {
      origin: "simulation_lab",
      originIntentId: intent.id,
      proposerUserId: anchor.userId,
      isSimulated: true,
      triggeredBy: null,
    });
    result.epochs += 1;
    for (const candidateId of ids) {
      await deps.db.transaction(async (tx) => {
        const candidate = await lockCandidate(tx, candidateId);
        if (candidate.status !== "open") return;
        const slots = await tx.select().from(candidateSlots).where(eq(candidateSlots.candidateId, candidateId));
        for (const slot of slots.filter((s) => s.status === "invited")) {
          const traits = traitsByUser.get(slot.userId);
          if (!traits) continue;
          const current = await lockCandidate(tx, candidateId);
          if (current.status !== "open" && current.status !== "formed") break;
          await respondAsDemo(deps, tx, current, slot, traits, now);
        }
        await failOpenCandidate(deps, tx, candidateId, now);
        const [outcome] = await tx.select().from(outcomes).where(eq(outcomes.candidateId, candidateId)).limit(1);
        if (!outcome) return;
        if (outcome.value === 1) result.formed += 1;
        else result.failed += 1;
        await finalizeOutcome(tx, outcome.id, now);
        const [score] = await tx.select().from(topicScores).where(eq(topicScores.candidateId, candidateId)).limit(1);
        if (score) {
          scored += 1;
          result.networkBrier += score.losses.network;
          result.naiveBrier += score.losses.naive;
          result.equalBrier += score.losses.equal;
          result.contextPoolBrier += score.losses.contextPool;
        }
      });
    }
  }
  if (scored > 0) {
    result.networkBrier /= scored;
    result.naiveBrier /= scored;
    result.equalBrier /= scored;
    result.contextPoolBrier /= scored;
  }
  return result;
}
