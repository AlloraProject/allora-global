export function sum(values: readonly number[]): number {
  let total = 0;
  for (const v of values) total += v;
  return total;
}

export function mean(values: readonly number[]): number {
  if (values.length === 0) return Number.NaN;
  return sum(values) / values.length;
}

/** Population standard deviation (the dispersion operator σ used in the Allora whitepaper). */
export function std(values: readonly number[]): number {
  if (values.length === 0) return Number.NaN;
  const m = mean(values);
  let acc = 0;
  for (const v of values) acc += (v - m) * (v - m);
  return Math.sqrt(acc / values.length);
}

export function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

export function sigmoid(x: number): number {
  if (x >= 0) {
    const z = Math.exp(-x);
    return 1 / (1 + z);
  }
  const z = Math.exp(x);
  return z / (1 + z);
}

export function logit(p: number, eps = 1e-6): number {
  const q = clamp(p, eps, 1 - eps);
  return Math.log(q / (1 - q));
}

/** Numerically stable softplus: ln(1 + e^z). */
export function softplus(z: number): number {
  return z > 0 ? z + Math.log1p(Math.exp(-z)) : Math.log1p(Math.exp(z));
}

export function softmax(values: readonly number[]): number[] {
  if (values.length === 0) return [];
  const max = Math.max(...values);
  const exps = values.map((v) => Math.exp(v - max));
  const total = sum(exps);
  return exps.map((e) => e / total);
}

export function weightedMean(values: readonly number[], weights: readonly number[]): number {
  if (values.length !== weights.length) throw new Error("values and weights must have equal length");
  let num = 0;
  let den = 0;
  for (let i = 0; i < values.length; i += 1) {
    const w = weights[i] as number;
    num += w * (values[i] as number);
    den += w;
  }
  if (den <= 0) return Number.NaN;
  return num / den;
}

export function normalize(weights: readonly number[]): number[] {
  const total = sum(weights);
  if (total <= 0) return weights.map(() => 1 / weights.length);
  return weights.map((w) => w / total);
}

/** Effective number of contributors, (Σ w²)⁻¹ for normalized weights. */
export function effectiveCount(weights: readonly number[]): number {
  const w = normalize(weights);
  const s2 = sum(w.map((x) => x * x));
  return s2 > 0 ? 1 / s2 : 0;
}

/** Shannon entropy in nats of a normalized weight vector. */
export function entropy(weights: readonly number[]): number {
  const w = normalize(weights);
  let h = 0;
  for (const x of w) if (x > 0) h -= x * Math.log(x);
  return h;
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2
    : (sorted[mid] as number);
}

export function geometricMean(values: readonly number[]): number {
  if (values.length === 0) return Number.NaN;
  return Math.exp(mean(values.map((v) => Math.log(v))));
}
