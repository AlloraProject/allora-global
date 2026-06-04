import { clamp } from "./math";

export const MIN_LOSS = 1e-6;
const PROB_EPS = 1e-6;

/** Brier score for a binary outcome, (p − y)² (paper Eq. 4.2 / 5.2). Strictly proper. */
export function brier(probability: number, outcome: number): number {
  const p = clamp(probability, 0, 1);
  return (p - outcome) * (p - outcome);
}

/** Binary log loss, reported as a safety diagnostic alongside Brier. */
export function logLoss(probability: number, outcome: number): number {
  const p = clamp(probability, PROB_EPS, 1 - PROB_EPS);
  return -(outcome * Math.log(p) + (1 - outcome) * Math.log(1 - p));
}

/** Losses enter logarithms in the regret and score equations, so they are floored at MIN_LOSS. */
export function positiveLoss(loss: number): number {
  return Number.isFinite(loss) ? Math.max(loss, MIN_LOSS) : MIN_LOSS;
}

export interface CalibrationBin {
  lower: number;
  upper: number;
  count: number;
  meanPredicted: number;
  observedRate: number;
}

/** Equal-width reliability bins; empty bins are omitted. */
export function reliabilityBins(
  pairs: ReadonlyArray<{ probability: number; outcome: number }>,
  binCount = 10,
): CalibrationBin[] {
  const bins = Array.from({ length: binCount }, (_, idx) => ({
    lower: idx / binCount,
    upper: (idx + 1) / binCount,
    count: 0,
    sumP: 0,
    sumY: 0,
  }));
  for (const { probability, outcome } of pairs) {
    const idx = Math.min(binCount - 1, Math.max(0, Math.floor(clamp(probability, 0, 1) * binCount)));
    const bin = bins[idx]!;
    bin.count += 1;
    bin.sumP += probability;
    bin.sumY += outcome;
  }
  return bins
    .filter((b) => b.count > 0)
    .map((b) => ({
      lower: b.lower,
      upper: b.upper,
      count: b.count,
      meanPredicted: b.sumP / b.count,
      observedRate: b.sumY / b.count,
    }));
}

/** Expected calibration error over equal-width bins. */
export function expectedCalibrationError(pairs: ReadonlyArray<{ probability: number; outcome: number }>, binCount = 10): number {
  if (pairs.length === 0) return Number.NaN;
  const bins = reliabilityBins(pairs, binCount);
  return bins.reduce((acc, b) => acc + (b.count / pairs.length) * Math.abs(b.meanPredicted - b.observedRate), 0);
}
