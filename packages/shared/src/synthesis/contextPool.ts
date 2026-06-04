/**
 * Context-aware expected-loss linear pool from the Allora Global research paper (v1.0), §5.1–§5.2,
 * Eqs. 5.3–5.8. This is the application-level operationalization that the paper benchmarked
 * retrospectively; inside a live Allora topic the network's own synthesis replaces it.
 */
import { clamp, effectiveCount, entropy, mean, std } from "./math";

export interface ContextPoolParams {
  /** κ in ρ = n/(n+κ), Eq. 5.3. The paper uses 100. */
  kappa: number;
  /** ω diversity floor, Eq. 5.7. The paper uses 0.10. */
  omega: number;
  /** ε in the z-score denominator, Eq. 5.5. The paper uses 1e-6. */
  epsilon: number;
  /** z-scores are clipped to [−zClip, zClip]. The paper uses 3. */
  zClip: number;
}

export const PAPER_CONTEXT_POOL_PARAMS: ContextPoolParams = Object.freeze({
  kappa: 100,
  omega: 0.1,
  epsilon: 1e-6,
  zClip: 3,
});

export interface ContextPoolWorker {
  id: string;
  /** p_ej: worker probability (Eq. 5.1). */
  probability: number;
  /** h_j(c_e): context-specific forecast loss for this worker. */
  forecastLoss: number;
  /** L̄_j: worker mean loss used as the shrinkage target (Eq. 5.4). */
  meanLoss: number;
}

export interface ContextPoolResult {
  probability: number;
  workers: Array<{ id: string; shrunkLoss: number; z: number; weight: number }>;
  rho: number;
  effectiveWorkers: number;
  weightEntropy: number;
}

/** ρ_e = n_e / (n_e + κ), Eq. 5.3. */
export function shrinkageFactor(support: number, kappa: number): number {
  if (support <= 0) return 0;
  return support / (support + kappa);
}

/**
 * Support n_e = n_org + 0.20 n_type + 0.10 n_geo from the paper; Allora Global maps
 * organizer → host/template, type → mode, geography → zone.
 */
export function contextSupport(nHostOrTemplate: number, nMode: number, nZone: number): number {
  return nHostOrTemplate + 0.2 * nMode + 0.1 * nZone;
}

export function contextPool(
  workers: readonly ContextPoolWorker[],
  support: number,
  params: ContextPoolParams = PAPER_CONTEXT_POOL_PARAMS,
): ContextPoolResult {
  if (workers.length === 0) throw new Error("Context pool requires at least one worker");
  const rho = shrinkageFactor(support, params.kappa);
  const shrunk = workers.map((w) => rho * w.forecastLoss + (1 - rho) * w.meanLoss);
  const m = mean(shrunk);
  const s = std(shrunk);
  const z = shrunk.map((l) => clamp((l - m) / (s + params.epsilon), -params.zClip, params.zClip));
  const logits = z.map((v) => -v);
  const maxLogit = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(v - maxLogit));
  const total = exps.reduce((a, b) => a + b, 0);
  const j = workers.length;
  const weights = exps.map((e) => (1 - params.omega) * (e / total) + params.omega / j);
  const probability = workers.reduce((acc, w, idx) => acc + (weights[idx] as number) * w.probability, 0);
  return {
    probability,
    workers: workers.map((w, idx) => ({
      id: w.id,
      shrunkLoss: shrunk[idx] as number,
      z: z[idx] as number,
      weight: weights[idx] as number,
    })),
    rho,
    effectiveWorkers: effectiveCount(weights),
    weightEntropy: entropy(weights),
  };
}
