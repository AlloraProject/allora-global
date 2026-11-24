/**
 * Permitted predictive context X_g for the formation topic (research paper Table 10).
 * Allowed: template, time, city-level place, role coverage, allowed history, asset terms.
 * Prohibited: raw messages and notes, exact pre-acceptance location, inferred protected traits.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import type { GuildMode, RiskTier } from "@allora-global/shared/domain";
import { betaPosterior } from "@allora-global/shared/synthesis";
import type { DbExecutor } from "../platform/db/client";
import { candidateSlots, candidates, outcomes, templates } from "../platform/db/schema";

export interface RoleStructure {
  role: string;
  min: number;
  mandatory: boolean;
  /** Directional acceptance estimates p_{i→g} for the slots holding this role. */
  acceptance: number[];
  /** Reciprocal scores R_ig for the same slots (paper Eq. 2.1). */
  reciprocal: number[];
}

export interface FormationFeatures {
  mode: GuildMode;
  templateSlug: string;
  riskTier: RiskTier;
  /** The kind of setting this plan suits ("cafe", "park"); never a named venue. */
  setting: string;
  /** City-level area ("Brooklyn, NY"); never a street or coordinates. */
  area: string;
  densityQuartile: number;
  weekdayUtc: number;
  startHourUtc: number;
  isWeekend: boolean;
  leadTimeHours: number;
  hoursUntilStart: number;
  groupSize: number;
  minRequired: number;
  coverageRatio: number;
  slackPerRole: number;
  meanReciprocal: number;
  minReciprocal: number;
  meanAcceptance: number;
  costToBudget: number;
  bondRequired: boolean;
  sponsorPerHead: number;
  isMaterial: boolean;
  backupLiquidity: number;
  templateHistoryN: number;
  templateHistoryRate: number;
  hostHistoryN: number;
  hostHistoryRate: number;
  participantCommitRate: number;
  modeHistoryN: number;
  areaHistoryN: number;
  globalFormationRate: number;
}

export interface WorkerInput {
  features: FormationFeatures;
  structure: RoleStructure[];
}

export interface FeatureBuildInput {
  mode: GuildMode;
  templateSlug: string;
  riskTier: RiskTier;
  setting: string;
  area: string;
  densityQuartile: number;
  scheduledStart: Date;
  commitmentDeadline: Date;
  isMaterial: boolean;
  costPerHeadDisplay: number;
  bondRequired: boolean;
  sponsorPerHeadDisplay: number;
  medianBudgetDisplay: number | null;
  backupLiquidity: number;
  proposerUserId: string | null;
  participantIds: string[];
  structure: RoleStructure[];
  now: Date;
}

export interface HistoryStats {
  templateN: number;
  templateSuccesses: number;
  hostN: number;
  hostSuccesses: number;
  modeN: number;
  areaN: number;
  globalN: number;
  globalSuccesses: number;
  participantRates: Map<string, number>;
}

/** Aggregates from final, non-void outcomes and past commitment responses. */
export async function loadHistory(
  db: DbExecutor,
  args: { templateSlug: string; proposerUserId: string | null; mode: GuildMode; area: { city: string | null; state: string | null } | null; participantIds: string[] },
): Promise<HistoryStats> {
  const finalOutcomes = await db
    .select({
      value: outcomes.value,
      templateSlug: templates.slug,
      proposer: candidates.proposerUserId,
      mode: candidates.mode,
      city: candidates.city,
      state: candidates.state,
    })
    .from(outcomes)
    .innerJoin(candidates, eq(candidates.id, outcomes.candidateId))
    .innerJoin(templates, eq(templates.id, candidates.templateId))
    .where(eq(outcomes.status, "final"));

  const stats: HistoryStats = {
    templateN: 0,
    templateSuccesses: 0,
    hostN: 0,
    hostSuccesses: 0,
    modeN: 0,
    areaN: 0,
    globalN: finalOutcomes.length,
    globalSuccesses: 0,
    participantRates: new Map(),
  };
  for (const o of finalOutcomes) {
    stats.globalSuccesses += o.value;
    if (o.templateSlug === args.templateSlug) {
      stats.templateN += 1;
      stats.templateSuccesses += o.value;
    }
    if (args.proposerUserId && o.proposer === args.proposerUserId) {
      stats.hostN += 1;
      stats.hostSuccesses += o.value;
    }
    if (o.mode === args.mode) stats.modeN += 1;
    if (args.area && o.city === args.area.city && o.state === args.area.state) stats.areaN += 1;
  }

  if (args.participantIds.length > 0) {
    const responses = await db
      .select({
        userId: candidateSlots.userId,
        accepted: sql<number>`count(*) filter (where ${candidateSlots.status} = 'accepted')`,
        refused: sql<number>`count(*) filter (where ${candidateSlots.status} in ('declined','expired'))`,
      })
      .from(candidateSlots)
      .where(and(inArray(candidateSlots.userId, args.participantIds), inArray(candidateSlots.status, ["accepted", "declined", "expired"])))
      .groupBy(candidateSlots.userId);
    for (const r of responses) {
      stats.participantRates.set(r.userId, betaPosterior(Number(r.accepted), Number(r.refused), 2, 2).mean);
    }
  }
  return stats;
}

function mean(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;
}

export function buildFeatures(input: FeatureBuildInput, history: HistoryStats): WorkerInput {
  const mandatory = input.structure.filter((r) => r.mandatory);
  const minRequired = mandatory.reduce((acc, r) => acc + r.min, 0);
  const mandatorySlots = mandatory.reduce((acc, r) => acc + r.acceptance.length, 0);
  const slack = mandatory.length === 0 ? 0 : mean(mandatory.map((r) => (r.acceptance.length - r.min) / Math.max(1, r.min)));
  const allReciprocal = input.structure.flatMap((r) => r.reciprocal);
  const allAcceptance = input.structure.flatMap((r) => r.acceptance);
  const globalRate = betaPosterior(history.globalSuccesses, history.globalN - history.globalSuccesses, 2, 2).mean;
  const templateRate = betaPosterior(history.templateSuccesses, history.templateN - history.templateSuccesses, 4 * globalRate, 4 * (1 - globalRate)).mean;
  const hostRate = betaPosterior(history.hostSuccesses, history.hostN - history.hostSuccesses, 4 * globalRate, 4 * (1 - globalRate)).mean;
  const participantRates = input.participantIds.map((id) => history.participantRates.get(id) ?? 0.5);
  const day = input.scheduledStart.getUTCDay();
  const costToBudget =
    input.costPerHeadDisplay <= 0
      ? 0
      : input.medianBudgetDisplay && input.medianBudgetDisplay > 0
        ? input.costPerHeadDisplay / input.medianBudgetDisplay
        : 1.5;

  const features: FormationFeatures = {
    mode: input.mode,
    templateSlug: input.templateSlug,
    riskTier: input.riskTier,
    setting: input.setting,
    area: input.area,
    densityQuartile: input.densityQuartile,
    weekdayUtc: day,
    startHourUtc: input.scheduledStart.getUTCHours(),
    isWeekend: day === 0 || day === 6,
    leadTimeHours: Math.max(0, (input.commitmentDeadline.getTime() - input.now.getTime()) / 3_600_000),
    hoursUntilStart: Math.max(0, (input.scheduledStart.getTime() - input.now.getTime()) / 3_600_000),
    groupSize: allAcceptance.length,
    minRequired,
    coverageRatio: minRequired === 0 ? 1 : mandatorySlots / minRequired,
    slackPerRole: slack,
    meanReciprocal: mean(allReciprocal),
    minReciprocal: allReciprocal.length === 0 ? 0 : Math.min(...allReciprocal),
    meanAcceptance: mean(allAcceptance),
    costToBudget: Math.min(5, costToBudget),
    bondRequired: input.bondRequired,
    sponsorPerHead: input.sponsorPerHeadDisplay,
    isMaterial: input.isMaterial,
    backupLiquidity: input.backupLiquidity,
    templateHistoryN: history.templateN,
    templateHistoryRate: templateRate,
    hostHistoryN: history.hostN,
    hostHistoryRate: hostRate,
    participantCommitRate: mean(participantRates),
    modeHistoryN: history.modeN,
    areaHistoryN: history.areaN,
    globalFormationRate: globalRate,
  };
  return { features, structure: input.structure };
}

/** Flatten features into the JSON snapshot stored with each inference record. */
export function featureSnapshot(input: WorkerInput): Record<string, number | string | boolean> {
  const snapshot: Record<string, number | string | boolean> = {};
  for (const [key, value] of Object.entries(input.features)) {
    snapshot[key] = typeof value === "number" ? Math.round(value * 10_000) / 10_000 : value;
  }
  snapshot.roleStructure = input.structure.map((r) => `${r.role}:${r.acceptance.length}/${r.min}${r.mandatory ? "*" : ""}`).join(" ");
  return snapshot;
}
