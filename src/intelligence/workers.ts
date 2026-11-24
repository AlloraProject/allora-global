/**
 * Worker analogues for the simulated formation topic. Like the research paper's offline workers
 * (Table 2), each inferer receives a distinct feature view or inductive bias; forecasters predict
 * each inferer's Brier loss under the current context (Allora whitepaper §2, the forecasting task).
 */
import { GUILD_MODES } from "@allora-global/shared/domain";
import { clamp, median, poissonQuorumProbability, sigmoid } from "@allora-global/shared/synthesis";
import type { FormationFeatures, RoleStructure, WorkerInput } from "./features";

export type Params = Record<string, number>;

export interface InfererModel {
  key: string;
  name: string;
  specialization: string;
  description: string;
  modelVersion: string;
  initialParams: Params;
  predict(input: WorkerInput, params: Params): number;
  /** Online update after a resolved outcome; returns new parameters (structural models return them unchanged). */
  learn(input: WorkerInput, outcome: number, params: Params): Params;
}

export interface ForecastContext {
  input: WorkerInput;
  inferences: Record<string, number>;
  /** Mean realized loss per inferer (null when the inferer has never been scored). */
  meanLoss: Record<string, number | null>;
  /** Per-inferer loss statistics for this forecaster's context key. */
  contextStats: Record<string, { n: number; lossEma: number } | undefined>;
}

export interface ForecasterModel {
  key: string;
  name: string;
  specialization: string;
  description: string;
  modelVersion: string;
  initialParams: Params;
  /** Context key whose loss statistics this forecaster conditions on, or null. */
  contextKey(features: FormationFeatures): string | null;
  forecast(ctx: ForecastContext, params: Params): Record<string, number>;
  learn(ctx: ForecastContext, realizedLosses: Record<string, number>, params: Params): Params;
}

const P_MIN = 0.02;
const P_MAX = 0.98;
const PRIOR_LOSS = 0.25;
const LOSS_FLOOR = 1e-4;
const bound = (p: number) => clamp(p, P_MIN, P_MAX);

/** Exact P(at least k successes) for independent Bernoulli trials (Poisson-binomial tail). */
export function atLeastK(probabilities: number[], k: number): number {
  if (k <= 0) return 1;
  if (probabilities.length < k) return 0;
  let dist = [1];
  for (const p of probabilities) {
    const next = new Array<number>(dist.length + 1).fill(0);
    for (let i = 0; i < dist.length; i += 1) {
      next[i] = (next[i] as number) + (dist[i] as number) * (1 - p);
      next[i + 1] = (next[i + 1] as number) + (dist[i] as number) * p;
    }
    dist = next;
  }
  return dist.slice(k).reduce((a, b) => a + b, 0);
}

function quorumProduct(structure: RoleStructure[], perRole: (role: RoleStructure) => number): number {
  return structure.filter((r) => r.mandatory).reduce((acc, role) => acc * perRole(role), 1);
}

// ---------------------------------------------------------------------------------------------
// Online logistic regression shared by the learned workers.

type FeatureVector = Record<string, number>;

function dot(weights: Params, x: FeatureVector): number {
  let z = 0;
  for (const [name, value] of Object.entries(x)) z += (weights[name] ?? 0) * value;
  return z;
}

function sgd(weights: Params, x: FeatureVector, outcome: number, learningRate: number, l2: number): Params {
  const p = sigmoid(dot(weights, x));
  const next: Params = { ...weights };
  for (const [name, value] of Object.entries(x)) {
    const w = next[name] ?? 0;
    next[name] = w + learningRate * ((outcome - p) * value - l2 * w);
  }
  next.__updates = (weights.__updates ?? 0) + 1;
  return next;
}

function modeOneHot(f: FormationFeatures): FeatureVector {
  return Object.fromEntries(GUILD_MODES.map((m) => [`mode_${m}`, f.mode === m ? 1 : 0]));
}

function calendarVector(f: FormationFeatures): FeatureVector {
  return {
    bias: 1,
    weekend: f.isWeekend ? 1 : 0,
    evening: f.startHourUtc >= 17 && f.startHourUtc <= 21 ? 1 : 0,
    morning: f.startHourUtc < 10 ? 1 : 0,
    leadLog: Math.log1p(f.leadTimeHours) / 3,
    untilLog: Math.log1p(f.hoursUntilStart) / 4,
    ...modeOneHot(f),
  };
}

function frictionVector(f: FormationFeatures): FeatureVector {
  return {
    bias: 1,
    costToBudget: f.costToBudget,
    bond: f.bondRequired ? 1 : 0,
    sponsorLog: Math.log1p(f.sponsorPerHead) / 3,
    moderateRisk: f.riskTier === "moderate" ? 1 : 0,
    sizeLog: Math.log(Math.max(1, f.groupSize)) / 3,
    material: f.isMaterial ? 1 : 0,
  };
}

function fullVector(f: FormationFeatures): FeatureVector {
  return {
    ...calendarVector(f),
    ...frictionVector(f),
    coverage: clamp(f.coverageRatio - 1, -1, 2),
    slack: clamp(f.slackPerRole, -1, 2),
    reciprocal: f.meanReciprocal - 0.5,
    minReciprocal: f.minReciprocal - 0.5,
    acceptance: f.meanAcceptance - 0.5,
    liquidity: Math.log1p(f.backupLiquidity) / 2,
    density: (f.densityQuartile - 2.5) / 1.5,
    templateRate: f.templateHistoryRate - 0.5,
    hostRate: f.hostHistoryRate - 0.5,
    commitRate: f.participantCommitRate - 0.5,
  };
}

function logisticWorker(
  meta: Omit<InfererModel, "predict" | "learn" | "initialParams">,
  vector: (f: FormationFeatures) => FeatureVector,
  initialParams: Params,
  learningRate: number,
): InfererModel {
  return {
    ...meta,
    initialParams,
    predict: (input, params) => bound(sigmoid(dot(params, vector(input.features)))),
    learn: (input, outcome, params) => sgd(params, vector(input.features), outcome, learningRate, 1e-3),
  };
}

// ---------------------------------------------------------------------------------------------
// Inference workers

export const INFERERS: InfererModel[] = [
  {
    key: "liquidity-poisson",
    name: "Local-liquidity Poisson",
    specialization: "Role coverage and expected commitments",
    description:
      "Treats commitments to each mandatory role as Poisson arrivals with mean equal to the summed acceptance estimates of the invited participants, then multiplies the per-role quorum probabilities (whitepaper v0.1 Eq. 10).",
    modelVersion: "poisson-quorum-1",
    initialParams: {},
    predict: ({ structure }) =>
      bound(
        quorumProduct(structure, (role) =>
          poissonQuorumProbability(
            role.acceptance.reduce((a, b) => a + b, 0),
            role.min,
          ),
        ),
      ),
    learn: (_input, _outcome, params) => params,
  },
  {
    key: "host-template-history",
    name: "Host & template history",
    specialization: "Organizer and template formation rates",
    description:
      "Beta-smoothed formation rates of the guild template and of the proposing host, shrunk towards the topic-wide rate. The Allora Global analogue of the paper's sequential organizer-rate baseline.",
    modelVersion: "beta-history-1",
    initialParams: {},
    predict: ({ features: f }) => {
      const wt = f.templateHistoryN + 1;
      const wh = f.hostHistoryN + 1;
      return bound((f.templateHistoryRate * wt + f.hostHistoryRate * wh) / (wt + wh));
    },
    learn: (_input, _outcome, params) => params,
  },
  {
    key: "reciprocity",
    name: "Reciprocal acceptance",
    specialization: "Two-sided acceptance between participants and group",
    description:
      "Uses reciprocal scores R = 2p_ij p_ji/(p_ij + p_ji) as per-slot acceptance probabilities and computes the exact probability that every mandatory role reaches its minimum (Poisson-binomial).",
    modelVersion: "reciprocal-exact-1",
    initialParams: {},
    predict: ({ structure }) => bound(quorumProduct(structure, (role) => atLeastK(role.reciprocal, role.min))),
    learn: (_input, _outcome, params) => params,
  },
  logisticWorker(
    {
      key: "calendar-context",
      name: "Calendar context",
      specialization: "Weekday, hour, lead time and mode",
      description: "Online-regularized logistic regression on calendar and lead-time features, learned from resolved outcomes in this deployment.",
      modelVersion: "logit-calendar-1",
    },
    calendarVector,
    { bias: 0.3 },
    0.08,
  ),
  logisticWorker(
    {
      key: "commitment-friction",
      name: "Commitment friction",
      specialization: "Cost, bonds, sponsorship and group size",
      description: "Online logistic regression on asset terms relative to participants' stated budgets, bond requirements, sponsorship and group size.",
      modelVersion: "logit-friction-1",
    },
    frictionVector,
    { bias: 0.6, costToBudget: -1.2, bond: -0.4, sponsorLog: 0.4, sizeLog: -0.6 },
    0.08,
  ),
  logisticWorker(
    {
      key: "full-logistic",
      name: "Full logistic",
      specialization: "Combined sparse feature view",
      description: "Online logistic regression on the combined permitted context: calendar, friction, coverage, reciprocity, liquidity and history.",
      modelVersion: "logit-full-1",
    },
    fullVector,
    { bias: 0.2, coverage: 1, slack: 0.8, reciprocal: 1.5, acceptance: 1.5, commitRate: 1 },
    0.05,
  ),
];

// ---------------------------------------------------------------------------------------------
// Forecasting workers

/** Shrink a context-specific loss towards the worker's mean loss: ρ = n / (n + κ). */
function shrinkLoss(stat: { n: number; lossEma: number } | undefined, base: number, kappa: number): number {
  if (!stat || stat.n <= 0) return base;
  const rho = stat.n / (stat.n + kappa);
  return rho * stat.lossEma + (1 - rho) * base;
}

function contextForecaster(
  meta: Omit<ForecasterModel, "forecast" | "learn" | "initialParams" | "contextKey">,
  contextKey: (f: FormationFeatures) => string,
  kappa: number,
): ForecasterModel {
  return {
    ...meta,
    initialParams: { kappa },
    contextKey,
    forecast: (ctx, params) => {
      const result: Record<string, number> = {};
      for (const key of Object.keys(ctx.inferences)) {
        const base = ctx.meanLoss[key] ?? PRIOR_LOSS;
        result[key] = Math.max(LOSS_FLOOR, shrinkLoss(ctx.contextStats[key], base, params.kappa ?? kappa));
      }
      return result;
    },
    learn: (_ctx, _losses, params) => params,
  };
}

export const FORECASTERS: ForecasterModel[] = [
  contextForecaster(
    {
      key: "fc-mode-tier",
      name: "Mode × risk-tier forecaster",
      specialization: "Which workers are accurate for this kind of guild",
      description: "Forecasts each worker's Brier loss from its realized loss in the same mode and risk tier, shrunk towards its overall mean loss.",
      modelVersion: "ctx-mode-tier-1",
    },
    (f) => `mode:${f.mode}|tier:${f.riskTier}`,
    8,
  ),
  contextForecaster(
    {
      key: "fc-density-venue",
      name: "Density × setting forecaster",
      specialization: "Which workers are accurate in this kind of place",
      description: "Forecasts each worker's loss from its realized loss in areas of the same local density and plans of the same kind of setting.",
      modelVersion: "ctx-density-setting-1",
    },
    (f) => `density:${f.densityQuartile}|setting:${f.setting}`,
    8,
  ),
  {
    key: "fc-disagreement",
    name: "Disagreement forecaster",
    specialization: "Cross-worker disagreement and confidence",
    description:
      "Scales each worker's mean loss by its distance from the cross-worker median, with the sensitivity θ learned online from realized losses (the paper's loss forecasters also use confidence and disagreement).",
    modelVersion: "disagreement-1",
    initialParams: { theta: 2 },
    contextKey: () => null,
    forecast: (ctx, params) => {
      const values = Object.values(ctx.inferences);
      const med = median(values);
      const theta = params.theta ?? 2;
      const result: Record<string, number> = {};
      for (const [key, p] of Object.entries(ctx.inferences)) {
        const base = ctx.meanLoss[key] ?? PRIOR_LOSS;
        result[key] = Math.max(LOSS_FLOOR, base * Math.exp(theta * (Math.abs(p - med) - 0.1)));
      }
      return result;
    },
    learn: (ctx, losses, params) => {
      const values = Object.values(ctx.inferences);
      const med = median(values);
      let theta = params.theta ?? 2;
      for (const [key, p] of Object.entries(ctx.inferences)) {
        const loss = losses[key];
        if (loss === undefined) continue;
        const base = ctx.meanLoss[key] ?? PRIOR_LOSS;
        const d = Math.abs(p - med) - 0.1;
        const target = Math.log(Math.max(loss, LOSS_FLOOR) / base);
        theta += 0.05 * (target - theta * d) * d;
      }
      return { ...params, theta: clamp(theta, -5, 10), __updates: (params.__updates ?? 0) + 1 };
    },
  },
];

export const WORKER_KEYS = {
  inferers: INFERERS.map((w) => w.key),
  forecasters: FORECASTERS.map((w) => w.key),
};
