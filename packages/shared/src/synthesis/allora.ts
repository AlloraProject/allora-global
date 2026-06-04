/**
 * Allora inference synthesis, implemented from Kruijssen et al. (2024),
 * "Allora: a Self-Improving, Decentralized Machine Intelligence Network", §3–§4.
 *
 * Equation references in this file point to that whitepaper. Where the whitepaper leaves a
 * choice to the topic or reputer (e.g. the previous network loss at cold start), the choice is
 * documented on the parameter that controls it.
 */
import { effectiveCount, entropy, geometricMean, std, weightedMean } from "./math";
import { potential, potentialDerivative } from "./potential";

export interface AlloraSynthesisParams {
  /** p in φ_{p,c}; controls how strongly better regrets are favoured (topic `p_norm`, 2.5–4.5). */
  pNorm: number;
  /** c in φ_{p,c}; transition point of the potential (topic `c_norm`). */
  cNorm: number;
  /** ε added to σ when normalizing regrets (topic `epsilon`). */
  epsilon: number;
  /** α of the regret exponential moving average, Eq. 15 (topic `alpha_regret`). */
  alphaRegret: number;
}

/** Fiducial values stated in the whitepaper (§3.1, §3.1 Eq. 15). */
export const FIDUCIAL_ALLORA_PARAMS: AlloraSynthesisParams = Object.freeze({
  pNorm: 3,
  cNorm: 0.75,
  epsilon: 0.01,
  alphaRegret: 0.1,
});

/** Percentiles of the network confidence interval (§3.2): ±1σ and ±2σ Gaussian equivalents. */
export const CONFIDENCE_PERCENTILES = Object.freeze([2.28, 15.87, 84.13, 97.72]);

export interface InfererInput {
  id: string;
  /** I_ij: the worker's inference of the topic target. */
  value: number;
  /** R_{i−1,j}: regret against the full network inference (Eq. 15). */
  regret: number;
  /** Regret against the naive network inference, used for the naive aggregate I⁻_i. */
  naiveRegret: number;
}

export interface ForecasterInput {
  id: string;
  /** R_{i−1,k}: regret of this worker's forecast-implied inference (Eq. 15). */
  regret: number;
  /** L_ijk: forecasted loss of each inferer's inference, keyed by inferer id. Must be > 0. */
  forecastedLosses: Readonly<Record<string, number>>;
}

export interface SynthesisInput {
  inferers: readonly InfererInput[];
  forecasters: readonly ForecasterInput[];
  /**
   * L_{i−1}: the network loss reported at the previous step (Eq. 4). When no loss has been
   * reported yet (cold start), each forecaster's regrets are centred on the geometric mean of
   * its own forecasted losses, so that forecasted regrets are relative rather than undefined.
   */
  previousNetworkLoss: number | null;
  params: AlloraSynthesisParams;
}

export interface ForecastImplied {
  id: string;
  value: number;
  /** Normalized w_ijk over the inferers this forecaster covered (Eq. 5). */
  infererWeights: Record<string, number>;
  /** R_ijk: forecasted regrets before normalization (Eq. 4). */
  forecastedRegrets: Record<string, number>;
}

export interface SynthesisResult {
  /** I_i: network inference (Eq. 9). */
  combined: number;
  /** I⁻_i: naive network inference without forecast-implied inferences. */
  naive: number;
  inferers: Array<{ id: string; value: number; weight: number; naiveWeight: number }>;
  forecasters: Array<ForecastImplied & { weight: number }>;
  /** I⁻_li for each inferer: network inference with inferer l withheld (forecast-implied inferences recomputed). */
  oneOutInferers: Array<{ id: string; value: number }>;
  /** I⁻_li for each forecaster: network inference with its forecast-implied inference withheld. */
  oneOutForecasters: Array<{ id: string; value: number }>;
  /** I⁺_ki: naive inference plus a single forecast-implied inference. */
  oneInForecasters: Array<{ id: string; value: number }>;
  confidenceInterval: Array<{ percentile: number; value: number }>;
  diagnostics: {
    effectiveContributors: number;
    weightEntropy: number;
    previousNetworkLossUsed: number | null;
  };
}

/** Eqs. 8/11 then 5/10: normalize regrets by their dispersion and map through φ'. */
export function regretWeights(regrets: readonly number[], params: AlloraSynthesisParams): number[] {
  const sigma = regrets.length > 1 ? std(regrets) : 0;
  return regrets.map((r) => potentialDerivative(r / (sigma + params.epsilon), params.pNorm, params.cNorm));
}

function forecastImplied(
  inferers: readonly InfererInput[],
  forecaster: ForecasterInput,
  previousNetworkLoss: number | null,
  params: AlloraSynthesisParams,
): ForecastImplied | null {
  const covered = inferers.filter((inf) => {
    const loss = forecaster.forecastedLosses[inf.id];
    return typeof loss === "number" && Number.isFinite(loss) && loss > 0;
  });
  if (covered.length === 0) return null;
  const losses = covered.map((inf) => forecaster.forecastedLosses[inf.id] as number);
  const reference = previousNetworkLoss ?? geometricMean(losses);
  const regrets = losses.map((loss) => Math.log(reference) - Math.log(loss));
  const weights = regretWeights(regrets, params);
  const total = weights.reduce((a, b) => a + b, 0);
  const infererWeights: Record<string, number> = {};
  const forecastedRegrets: Record<string, number> = {};
  covered.forEach((inf, idx) => {
    infererWeights[inf.id] = (weights[idx] as number) / total;
    forecastedRegrets[inf.id] = regrets[idx] as number;
  });
  return {
    id: forecaster.id,
    value: weightedMean(
      covered.map((inf) => inf.value),
      weights,
    ),
    infererWeights,
    forecastedRegrets,
  };
}

function combine(
  values: readonly number[],
  regrets: readonly number[],
  params: AlloraSynthesisParams,
): { value: number; weights: number[] } {
  const weights = regretWeights(regrets, params);
  return { value: weightedMean(values, weights), weights };
}

/**
 * Weighted-quantile confidence interval on the network inference (§3.2, Eqs. 16–19).
 * Deviations from the network value are shrunk by 1/√N before building the weighted CDF.
 */
export function confidenceInterval(
  values: readonly number[],
  weights: readonly number[],
  networkValue: number,
  percentiles: readonly number[] = CONFIDENCE_PERCENTILES,
): Array<{ percentile: number; value: number }> {
  const n = values.length;
  if (n === 0) return [];
  if (n === 1) return percentiles.map((percentile) => ({ percentile, value: values[0] as number }));
  const adjusted = values.map((v, idx) => ({
    value: networkValue + (v - networkValue) / Math.sqrt(n),
    weight: weights[idx] as number,
  }));
  adjusted.sort((a, b) => a.value - b.value);
  let running = 0;
  const cumulative = adjusted.map((entry) => {
    running += entry.weight;
    return running;
  });
  const total = running;
  const cdf = adjusted.map((entry, idx) => ((cumulative[idx] as number) - 0.5 * entry.weight) / total);

  return percentiles.map((percentile) => {
    const q = percentile / 100;
    if (q <= (cdf[0] as number)) return { percentile, value: adjusted[0]!.value };
    let lower = 0;
    for (let idx = 0; idx < cdf.length; idx += 1) {
      if ((cdf[idx] as number) <= q) lower = idx;
    }
    if (lower >= adjusted.length - 1) return { percentile, value: adjusted[adjusted.length - 1]!.value };
    const c0 = cdf[lower] as number;
    const c1 = cdf[lower + 1] as number;
    const v0 = adjusted[lower]!.value;
    const v1 = adjusted[lower + 1]!.value;
    const value = c1 === c0 ? v0 : v0 + ((q - c0) / (c1 - c0)) * (v1 - v0);
    return { percentile, value };
  });
}

/** Run the complete inference synthesis for one epoch (Eqs. 3–11 and the secondary inferences of §3.1). */
export function synthesize(input: SynthesisInput): SynthesisResult {
  const { inferers, forecasters, previousNetworkLoss, params } = input;
  if (inferers.length === 0) throw new Error("Inference synthesis requires at least one inferer");

  const implied = forecasters
    .map((f) => ({ forecaster: f, implied: forecastImplied(inferers, f, previousNetworkLoss, params) }))
    .filter((entry): entry is { forecaster: ForecasterInput; implied: ForecastImplied } => entry.implied !== null);

  const values = [...inferers.map((i) => i.value), ...implied.map((e) => e.implied.value)];
  const regrets = [...inferers.map((i) => i.regret), ...implied.map((e) => e.forecaster.regret)];
  const network = combine(values, regrets, params);
  const totalWeight = network.weights.reduce((a, b) => a + b, 0);

  const naive = combine(
    inferers.map((i) => i.value),
    inferers.map((i) => i.naiveRegret),
    params,
  );
  const naiveTotal = naive.weights.reduce((a, b) => a + b, 0);

  const oneOutInferers = inferers.map((withheld) => {
    if (inferers.length === 1) return { id: withheld.id, value: Number.NaN };
    const remaining = inferers.filter((i) => i.id !== withheld.id);
    const recomputed = forecasters
      .map((f) => ({ f, implied: forecastImplied(remaining, f, previousNetworkLoss, params) }))
      .filter((e): e is { f: ForecasterInput; implied: ForecastImplied } => e.implied !== null);
    const out = combine(
      [...remaining.map((i) => i.value), ...recomputed.map((e) => e.implied.value)],
      [...remaining.map((i) => i.regret), ...recomputed.map((e) => e.f.regret)],
      params,
    );
    return { id: withheld.id, value: out.value };
  });

  const oneOutForecasters = implied.map((withheld) => {
    const rest = implied.filter((e) => e.forecaster.id !== withheld.forecaster.id);
    const out = combine(
      [...inferers.map((i) => i.value), ...rest.map((e) => e.implied.value)],
      [...inferers.map((i) => i.regret), ...rest.map((e) => e.forecaster.regret)],
      params,
    );
    return { id: withheld.forecaster.id, value: out.value };
  });

  const oneInForecasters = implied.map((added) => {
    const out = combine(
      [...inferers.map((i) => i.value), added.implied.value],
      [...inferers.map((i) => i.naiveRegret), added.forecaster.regret],
      params,
    );
    return { id: added.forecaster.id, value: out.value };
  });

  return {
    combined: network.value,
    naive: naive.value,
    inferers: inferers.map((inf, idx) => ({
      id: inf.id,
      value: inf.value,
      weight: (network.weights[idx] as number) / totalWeight,
      naiveWeight: (naive.weights[idx] as number) / naiveTotal,
    })),
    forecasters: implied.map((entry, idx) => ({
      ...entry.implied,
      weight: (network.weights[inferers.length + idx] as number) / totalWeight,
    })),
    oneOutInferers,
    oneOutForecasters,
    oneInForecasters,
    confidenceInterval: confidenceInterval(values, network.weights, network.value),
    diagnostics: {
      effectiveContributors: effectiveCount(network.weights),
      weightEntropy: entropy(network.weights),
      previousNetworkLossUsed: previousNetworkLoss,
    },
  };
}

/** Eq. 15: R_il = α (log L_i − log L_il) + (1 − α) R_{i−1,l}. */
export function updateRegret(previousRegret: number, networkLoss: number, workerLoss: number, alpha: number): number {
  return alpha * (Math.log(networkLoss) - Math.log(workerLoss)) + (1 - alpha) * previousRegret;
}

/** Share of permutations in which a forecaster appears solo, f⁺ (Eq. 26). */
export function soloFraction(forecasterCount: number): number {
  return forecasterCount > 0 ? 2 ** -forecasterCount : 0;
}

export interface ContributionLosses {
  networkLoss: number;
  naiveLoss: number;
  oneOutInfererLosses: Readonly<Record<string, number>>;
  oneOutForecasterLosses: Readonly<Record<string, number>>;
  oneInForecasterLosses: Readonly<Record<string, number>>;
}

/**
 * Worker performance scores: one-out score for inferers (Eq. 22) and the blended one-out/one-in
 * score for forecasters (Eqs. 23–25). Positive scores mean the worker improved the network.
 */
export function performanceScores(losses: ContributionLosses): {
  inferers: Record<string, number>;
  forecasters: Record<string, number>;
} {
  const logL = Math.log(losses.networkLoss);
  const inferers: Record<string, number> = {};
  for (const [id, loss] of Object.entries(losses.oneOutInfererLosses)) {
    if (Number.isFinite(loss)) inferers[id] = Math.log(loss) - logL;
  }
  const forecasterIds = Object.keys(losses.oneOutForecasterLosses);
  const fPlus = soloFraction(forecasterIds.length);
  const forecasters: Record<string, number> = {};
  for (const id of forecasterIds) {
    const oneOut = Math.log(losses.oneOutForecasterLosses[id] as number) - logL;
    const oneInLoss = losses.oneInForecasterLosses[id];
    const oneIn = typeof oneInLoss === "number" ? Math.log(losses.naiveLoss) - Math.log(oneInLoss) : 0;
    forecasters[id] = (1 - fPlus) * oneOut + fPlus * oneIn;
  }
  return { inferers, forecasters };
}

/**
 * Reward fractions from performance scores (Eqs. 27–29): M(T) = φ_{p,c}(T / (σ(T) + ε)), normalized.
 * `scoreHistory` supplies the ΔN most recent scores used for σ(T); it should include the current scores.
 */
export function rewardFractions(
  scores: Readonly<Record<string, number>>,
  scoreHistory: readonly number[],
  params: AlloraSynthesisParams,
): Record<string, number> {
  const ids = Object.keys(scores);
  if (ids.length === 0) return {};
  const sigma = scoreHistory.length > 1 ? std(scoreHistory) : 0;
  const mapped = ids.map((id) => potential((scores[id] as number) / (sigma + params.epsilon), params.pNorm, params.cNorm));
  const total = mapped.reduce((a, b) => a + b, 0);
  const result: Record<string, number> = {};
  ids.forEach((id, idx) => {
    result[id] = total > 0 ? (mapped[idx] as number) / total : 1 / ids.length;
  });
  return result;
}
