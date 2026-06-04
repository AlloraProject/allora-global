import { sigmoid, softplus } from "./math";

/**
 * Allora potential function φ_{p,c}(x) = ln(1 + e^{p(x−c)}), a smooth approximation of
 * max(0, p(x − c)). Kruijssen et al. (2024), Eq. 6.
 */
export function potential(x: number, p: number, c: number): number {
  return softplus(p * (x - c));
}

/**
 * Derivative φ'_{p,c}(x) = p / (e^{−p(x−c)} + 1), used to convert normalized regrets into
 * weights. Kruijssen et al. (2024), Eq. 7.
 */
export function potentialDerivative(x: number, p: number, c: number): number {
  return p * sigmoid(p * (x - c));
}
