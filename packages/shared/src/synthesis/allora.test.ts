import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FIDUCIAL_ALLORA_PARAMS,
  confidenceInterval,
  performanceScores,
  regretWeights,
  rewardFractions,
  soloFraction,
  synthesize,
  updateRegret,
  type InfererInput,
} from "./allora";
import { potential, potentialDerivative } from "./potential";
import { brier, positiveLoss } from "./scoring";
import { createRng, normalDraw } from "./rng";

const P = FIDUCIAL_ALLORA_PARAMS;
const close = (actual: number, expected: number, tol = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tol, `expected ${expected}, got ${actual}`);

describe("potential function (whitepaper Eqs. 6–7)", () => {
  it("has derivative p/2 at the transition point c", () => {
    close(potentialDerivative(P.cNorm, P.pNorm, P.cNorm), P.pNorm / 2);
  });

  it("is a smooth approximation of max(0, p(x − c))", () => {
    close(potential(10, 3, 0.75), 3 * (10 - 0.75), 1e-9);
    assert.ok(potential(-10, 3, 0.75) < 1e-10);
  });

  it("derivative is increasing and bounded by p", () => {
    let prev = -Infinity;
    for (let x = -5; x <= 5; x += 0.5) {
      const d = potentialDerivative(x, 3, 0.75);
      assert.ok(d > prev);
      assert.ok(d < 3);
      prev = d;
    }
  });
});

describe("regret weights", () => {
  it("gives equal weights when all regrets are equal (cold start)", () => {
    const w = regretWeights([0, 0, 0, 0], P);
    for (const x of w) close(x, w[0] as number);
  });

  it("gives more weight to higher regret (better expected performance)", () => {
    const w = regretWeights([-0.2, 0, 0.3], P);
    assert.ok((w[2] as number) > (w[1] as number));
    assert.ok((w[1] as number) > (w[0] as number));
  });
});

function infer(id: string, value: number, regret = 0, naiveRegret = 0): InfererInput {
  return { id, value, regret, naiveRegret };
}

describe("synthesize (whitepaper Eqs. 3–11)", () => {
  it("reduces to the arithmetic mean at cold start with no forecasters", () => {
    const r = synthesize({
      inferers: [infer("a", 0.2), infer("b", 0.6), infer("c", 0.7)],
      forecasters: [],
      previousNetworkLoss: null,
      params: P,
    });
    close(r.combined, 0.5);
    close(r.naive, 0.5);
    for (const i of r.inferers) close(i.weight, 1 / 3);
  });

  it("builds forecast-implied inferences that favour the inferer with the lowest forecasted loss", () => {
    const r = synthesize({
      inferers: [infer("a", 0.1), infer("b", 0.9)],
      forecasters: [{ id: "k", regret: 0, forecastedLosses: { a: 0.3, b: 0.01 } }],
      previousNetworkLoss: 0.1,
      params: P,
    });
    const k = r.forecasters[0]!;
    assert.ok(k.value > 0.5, `forecast-implied value ${k.value} should lean towards b`);
    assert.ok((k.infererWeights.b as number) > (k.infererWeights.a as number));
    close((k.infererWeights.a as number) + (k.infererWeights.b as number), 1);
  });

  it("matches a hand computation of Eqs. 4–8 for one forecaster", () => {
    const losses = { a: 0.04, b: 0.16 };
    const prev = 0.08;
    const r = synthesize({
      inferers: [infer("a", 0.8), infer("b", 0.4)],
      forecasters: [{ id: "k", regret: 0, forecastedLosses: losses }],
      previousNetworkLoss: prev,
      params: P,
    });
    const ra = Math.log(prev) - Math.log(0.04);
    const rb = Math.log(prev) - Math.log(0.16);
    const sigma = Math.sqrt(((ra - (ra + rb) / 2) ** 2 + (rb - (ra + rb) / 2) ** 2) / 2);
    const wa = potentialDerivative(ra / (sigma + P.epsilon), P.pNorm, P.cNorm);
    const wb = potentialDerivative(rb / (sigma + P.epsilon), P.pNorm, P.cNorm);
    close(r.forecasters[0]!.value, (wa * 0.8 + wb * 0.4) / (wa + wb));
  });

  it("exposes one-out, one-in and naive secondary inferences", () => {
    const r = synthesize({
      inferers: [infer("a", 0.3), infer("b", 0.5), infer("c", 0.9)],
      forecasters: [
        { id: "k1", regret: 0.1, forecastedLosses: { a: 0.1, b: 0.1, c: 0.02 } },
        { id: "k2", regret: -0.1, forecastedLosses: { a: 0.05, b: 0.2, c: 0.2 } },
      ],
      previousNetworkLoss: 0.08,
      params: P,
    });
    assert.equal(r.oneOutInferers.length, 3);
    assert.equal(r.oneOutForecasters.length, 2);
    assert.equal(r.oneInForecasters.length, 2);
    const total = r.inferers.reduce((a, i) => a + i.weight, 0) + r.forecasters.reduce((a, f) => a + f.weight, 0);
    close(total, 1);
    assert.ok(r.diagnostics.effectiveContributors > 1 && r.diagnostics.effectiveContributors <= 5);
  });
});

describe("confidence interval (whitepaper Eqs. 16–19)", () => {
  it("is symmetric for symmetric equally weighted inferences", () => {
    const ci = confidenceInterval([0.4, 0.5, 0.6], [1, 1, 1], 0.5);
    close((ci[0]!.value + ci[3]!.value) / 2, 0.5, 1e-12);
    close((ci[1]!.value + ci[2]!.value) / 2, 0.5, 1e-12);
    assert.ok(ci[0]!.value <= ci[1]!.value && ci[1]!.value <= ci[2]!.value && ci[2]!.value <= ci[3]!.value);
  });

  it("shrinks deviations by 1/√N and interpolates the weighted CDF", () => {
    // N = 2, values 0 and 1 around network value 0.5 → adjusted 0.5 ± 0.5/√2.
    const ci = confidenceInterval([0, 1], [1, 1], 0.5, [50]);
    close(ci[0]!.value, 0.5, 1e-12);
    const edge = confidenceInterval([0, 1], [1, 1], 0.5, [25]);
    close(edge[0]!.value, 0.5 - 0.5 / Math.SQRT2, 1e-12);
  });

  it("lets low-weight outliers inflate the interval less than full-weight ones", () => {
    const lowWeight = confidenceInterval([0.5, 0.5, 0.99], [1, 1, 1e-9], 0.5);
    const fullWeight = confidenceInterval([0.5, 0.5, 0.99], [1, 1, 1], 0.5);
    close(lowWeight[0]!.value, 0.5, 1e-9);
    close(lowWeight[1]!.value, 0.5, 1e-9);
    assert.ok(lowWeight[2]!.value < fullWeight[2]!.value);
    assert.ok(lowWeight[3]!.value <= fullWeight[3]!.value);
  });
});

describe("regret updates and contribution scores (Eqs. 15, 22–29)", () => {
  it("applies the regret exponential moving average", () => {
    const r = updateRegret(0.2, 0.1, 0.05, 0.1);
    close(r, 0.1 * (Math.log(0.1) - Math.log(0.05)) + 0.9 * 0.2);
  });

  it("scores an inferer positively when withholding it raises the network loss", () => {
    const s = performanceScores({
      networkLoss: 0.05,
      naiveLoss: 0.08,
      oneOutInfererLosses: { good: 0.09, redundant: 0.05 },
      oneOutForecasterLosses: { k: 0.06 },
      oneInForecasterLosses: { k: 0.06 },
    });
    assert.ok((s.inferers.good as number) > 0);
    close(s.inferers.redundant as number, 0);
    const fPlus = soloFraction(1);
    close(s.forecasters.k as number, (1 - fPlus) * Math.log(0.06 / 0.05) + fPlus * Math.log(0.08 / 0.06));
  });

  it("maps scores to normalized reward fractions that favour positive contributions", () => {
    const f = rewardFractions({ a: 0.4, b: 0.0, c: -0.3 }, [0.4, 0, -0.3, 0.2, -0.1], P);
    close((f.a as number) + (f.b as number) + (f.c as number), 1);
    assert.ok((f.a as number) > (f.b as number) && (f.b as number) > (f.c as number));
  });
});

describe("self-improvement under informative forecasting (whitepaper §3.3 analogue)", () => {
  it("network inference beats the naive aggregate when forecasters anticipate context-dependent skill", () => {
    const rng = createRng("allora-global:synthesis-test");
    const ids = ["w1", "w2", "w3"];
    const regrets: Record<string, number> = { w1: 0, w2: 0, w3: 0, k1: 0 };
    const naiveRegrets: Record<string, number> = { w1: 0, w2: 0, w3: 0 };
    let previousLoss: number | null = null;
    let networkTotal = 0;
    let naiveTotal = 0;
    const epochs = 400;
    for (let epoch = 0; epoch < epochs; epoch += 1) {
      const truth = rng() < 0.5 ? 1 : 0;
      const expert = ids[Math.floor(rng() * ids.length)] as string;
      const values: Record<string, number> = {};
      for (const id of ids) {
        const noise = id === expert ? 0.05 : 0.35;
        values[id] = Math.min(0.99, Math.max(0.01, truth + (truth === 1 ? -1 : 1) * Math.abs(normalDraw(rng) * noise)));
      }
      const forecastedLosses: Record<string, number> = {};
      for (const id of ids) forecastedLosses[id] = id === expert ? 0.01 : 0.12;
      const result = synthesize({
        inferers: ids.map((id) => ({ id, value: values[id] as number, regret: regrets[id] as number, naiveRegret: naiveRegrets[id] as number })),
        forecasters: [{ id: "k1", regret: regrets.k1 as number, forecastedLosses }],
        previousNetworkLoss: previousLoss,
        params: P,
      });
      const networkLoss = positiveLoss(brier(result.combined, truth));
      const naiveLoss = positiveLoss(brier(result.naive, truth));
      networkTotal += networkLoss;
      naiveTotal += naiveLoss;
      for (const id of ids) {
        const loss = positiveLoss(brier(values[id] as number, truth));
        regrets[id] = updateRegret(regrets[id] as number, networkLoss, loss, P.alphaRegret);
        naiveRegrets[id] = updateRegret(naiveRegrets[id] as number, naiveLoss, loss, P.alphaRegret);
      }
      const fLoss = positiveLoss(brier(result.forecasters[0]!.value, truth));
      regrets.k1 = updateRegret(regrets.k1 as number, networkLoss, fLoss, P.alphaRegret);
      previousLoss = networkLoss;
    }
    assert.ok(networkTotal / epochs < naiveTotal / epochs, `network ${networkTotal / epochs} vs naive ${naiveTotal / epochs}`);
  });
});
