import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PAPER_CONTEXT_POOL_PARAMS, contextPool, contextSupport, shrinkageFactor } from "./contextPool";
import {
  activationScore,
  betaPosterior,
  effectiveLocalLiquidity,
  poissonQuorumProbability,
  reciprocalScore,
  twoPointCvar,
} from "./coordination";
import { brier, expectedCalibrationError, logLoss, reliabilityBins } from "./scoring";
import { createRng, seededUniform } from "./rng";

const close = (actual: number, expected: number, tol = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tol, `expected ${expected}, got ${actual}`);

describe("context-aware pool (paper Eqs. 5.3–5.8)", () => {
  const workers = [
    { id: "a", probability: 0.9, forecastLoss: 0.05, meanLoss: 0.2 },
    { id: "b", probability: 0.4, forecastLoss: 0.25, meanLoss: 0.2 },
    { id: "c", probability: 0.6, forecastLoss: 0.2, meanLoss: 0.2 },
  ];

  it("weights sum to one and respect the diversity floor ω/J", () => {
    const r = contextPool(workers, 400);
    close(r.workers.reduce((a, w) => a + w.weight, 0), 1);
    for (const w of r.workers) assert.ok(w.weight >= PAPER_CONTEXT_POOL_PARAMS.omega / workers.length - 1e-12);
  });

  it("gives the largest weight to the lowest shrunk forecast loss", () => {
    const r = contextPool(workers, 400);
    const top = [...r.workers].sort((x, y) => y.weight - x.weight)[0]!;
    assert.equal(top.id, "a");
  });

  it("falls back to uniform weights with zero contextual support and equal mean losses", () => {
    const r = contextPool(workers, 0);
    for (const w of r.workers) close(w.weight, 1 / 3, 1e-9);
    close(r.probability, (0.9 + 0.4 + 0.6) / 3, 1e-9);
  });

  it("uses ρ = n/(n+κ) and the paper's support definition", () => {
    close(shrinkageFactor(100, 100), 0.5);
    close(contextSupport(10, 20, 30), 10 + 4 + 3);
  });
});

describe("coordination formulas", () => {
  it("reciprocal score is the harmonic mean, zero when both sides are zero (Eq. 2.1)", () => {
    close(reciprocalScore(0.5, 0.5), 0.5);
    close(reciprocalScore(0.9, 0.1), (2 * 0.9 * 0.1) / 1.0);
    assert.equal(reciprocalScore(0, 0), 0);
    assert.ok(reciprocalScore(0.9, 0.1) < (0.9 + 0.1) / 2);
  });

  it("effective local liquidity discounts distance and excludes unavailable people (Eq. 2.2)", () => {
    const n = effectiveLocalLiquidity(
      [
        { distanceKm: 0, available: true, roleQuality: 1, compatibility: 1 },
        { distanceKm: 1.5, available: true, roleQuality: 1, compatibility: 0.5 },
        { distanceKm: 0, available: false, roleQuality: 1, compatibility: 1 },
      ],
      1.5,
    );
    close(n, 1 + Math.exp(-1) * 0.5);
  });

  it("Poisson quorum probability matches closed-form values", () => {
    assert.equal(poissonQuorumProbability(3, 0), 1);
    assert.equal(poissonQuorumProbability(0, 2), 0);
    close(poissonQuorumProbability(2, 1), 1 - Math.exp(-2));
    // P(X ≥ 5 | λ = 5) = 1 − Σ_{r<5} e^-5 5^r / r!
    close(poissonQuorumProbability(5, 5), 0.5595067149347875, 1e-12);
  });

  it("Beta posterior shrinks sparse histories towards the prior (whitepaper Eq. 13)", () => {
    close(betaPosterior(0, 0).mean, 0.5);
    close(betaPosterior(9, 1).mean, 10 / 12);
    assert.ok(betaPosterior(90, 10).sd < betaPosterior(9, 1).sd);
  });

  it("two-point CVaR covers the worst (1 − α) tail", () => {
    close(twoPointCvar(0, 10, 4, 0.9), 4);
    close(twoPointCvar(1, 10, 4, 0.9), -10);
    // failure mass 0.05 < tail 0.1 → half the tail is the failure, half is success.
    close(twoPointCvar(0.95, 10, 4, 0.9), (0.05 * 4 + 0.05 * -10) / 0.1);
  });

  it("activation score penalizes downside risk (Eq. 5.10)", () => {
    const neutral = activationScore({ probability: 0.6, gain: 10, loss: 4, riskAversion: 0, cvarAlpha: 0.9 });
    const averse = activationScore({ probability: 0.6, gain: 10, loss: 4, riskAversion: 0.5, cvarAlpha: 0.9 });
    close(neutral.expectedGain, 0.6 * 10 - 0.4 * 4);
    close(neutral.score, neutral.expectedGain);
    close(averse.score, neutral.expectedGain - 0.5 * 4);
  });
});

describe("proper scoring", () => {
  it("computes Brier and log loss", () => {
    close(brier(0.7, 1), 0.09);
    close(logLoss(0.5, 1), Math.log(2));
  });

  it("builds reliability bins and ECE", () => {
    const pairs = [
      { probability: 0.15, outcome: 0 },
      { probability: 0.15, outcome: 0 },
      { probability: 0.85, outcome: 1 },
      { probability: 0.85, outcome: 0 },
    ];
    const bins = reliabilityBins(pairs, 10);
    assert.equal(bins.length, 2);
    close(expectedCalibrationError(pairs, 10), 0.5 * 0.15 + 0.5 * Math.abs(0.85 - 0.5));
  });
});

describe("deterministic rng", () => {
  it("reproduces identical streams for identical seeds", () => {
    const a = createRng("seed");
    const b = createRng("seed");
    for (let i = 0; i < 10; i += 1) assert.equal(a(), b());
    assert.equal(seededUniform("x"), seededUniform("x"));
    assert.notEqual(seededUniform("x"), seededUniform("y"));
  });
});
