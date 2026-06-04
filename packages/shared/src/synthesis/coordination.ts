/**
 * Coordination quantities from the Allora Global research paper (v1.0) and concept whitepaper (v0.1).
 */
import { clamp } from "./math";

/** Conservative reciprocal pair score R_ij = 2 p_ij p_ji / (p_ij + p_ji); 0 when both are 0. Paper Eq. 2.1. */
export function reciprocalScore(pij: number, pji: number): number {
  const a = clamp(pij, 0, 1);
  const b = clamp(pji, 0, 1);
  return a + b === 0 ? 0 : (2 * a * b) / (a + b);
}

/** Exponential distance-decay kernel K(d) = exp(−d / ℓ). */
export function distanceKernel(distanceKm: number, bandwidthKm: number): number {
  if (distanceKm <= 0) return 1;
  return Math.exp(-distanceKm / bandwidthKm);
}

export interface LiquidityContributor {
  distanceKm: number;
  available: boolean;
  /** q_j: role quality in [0, 1]. */
  roleQuality: number;
  /** c_ij(x): contextual compatibility in [0, 1]. */
  compatibility: number;
}

/** Effective local liquidity n_eff(i, x) = Σ_j K(d_ij) 𝕀(a_j = 1) q_j c_ij(x). Paper Eq. 2.2. */
export function effectiveLocalLiquidity(contributors: readonly LiquidityContributor[], bandwidthKm: number): number {
  let total = 0;
  for (const c of contributors) {
    if (!c.available) continue;
    total += distanceKernel(c.distanceKm, bandwidthKm) * clamp(c.roleQuality, 0, 1) * clamp(c.compatibility, 0, 1);
  }
  return total;
}

/**
 * P(quorum) = 1 − Σ_{r=0}^{q−1} e^{−λ} λ^r / r!: probability that at least q compatible
 * participants arrive when arrivals are Poisson with mean λ (whitepaper v0.1, Eq. 10).
 */
export function poissonQuorumProbability(lambda: number, quorum: number): number {
  if (quorum <= 0) return 1;
  if (lambda <= 0) return 0;
  let term = Math.exp(-lambda);
  let cdf = term;
  for (let r = 1; r < quorum; r += 1) {
    term *= lambda / r;
    cdf += term;
  }
  return clamp(1 - cdf, 0, 1);
}

/** Beta-posterior mean (s + α) / (s + f + α + β), whitepaper v0.1 Eq. 13, with its posterior standard deviation. */
export function betaPosterior(successes: number, failures: number, alpha = 1, beta = 1): { mean: number; sd: number; n: number } {
  const a = successes + alpha;
  const b = failures + beta;
  const total = a + b;
  return {
    mean: a / total,
    sd: Math.sqrt((a * b) / (total * total * (total + 1))),
    n: successes + failures,
  };
}

/**
 * CVaR_α of the loss X = −ΔU for a two-point outcome: ΔU = +gain with probability p, −loss otherwise.
 * CVaR is the expected loss over the worst (1 − α) probability mass (paper Eq. 5.10 convention).
 */
export function twoPointCvar(probability: number, gain: number, loss: number, alpha: number): number {
  const p = clamp(probability, 0, 1);
  const tail = 1 - alpha;
  if (tail <= 0) return loss;
  const failureMass = 1 - p;
  if (failureMass >= tail) return loss;
  return (failureMass * loss + (tail - failureMass) * -gain) / tail;
}

export interface ActivationScoreInput {
  probability: number;
  /** Utility gained relative to the outside option when the guild forms. */
  gain: number;
  /** Coordination cost borne by participants when it does not form. */
  loss: number;
  /** λ_R ≥ 0, domain-governed risk aversion. */
  riskAversion: number;
  /** α of the CVaR tail convention. */
  cvarAlpha: number;
}

/** S_g = E[ΔU] − λ_R CVaR_α(−ΔU), paper Eq. 5.10, for a formation-gated guild. */
export function activationScore(input: ActivationScoreInput): { expectedGain: number; cvar: number; score: number } {
  const p = clamp(input.probability, 0, 1);
  const expectedGain = p * input.gain - (1 - p) * input.loss;
  const cvar = twoPointCvar(p, input.gain, input.loss, input.cvarAlpha);
  return { expectedGain, cvar, score: expectedGain - input.riskAversion * cvar };
}
