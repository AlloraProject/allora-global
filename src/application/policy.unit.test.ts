import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { seededUniform } from "@allora-global/shared/synthesis";
import type { TemplatePolicy } from "../platform/db/schema";
import { decide, POLICY_VERSION, type PolicyInput, type PolicyParticipant } from "./policy";

const NOW = new Date("2026-10-12T14:00:00.000Z");
const HOUR = 3_600_000;

const POLICY: TemplatePolicy = {
  gain: 5,
  loss: 1.5,
  riskAversion: 0.25,
  cvarAlpha: 0.9,
  minProbability: 0.4,
  maxCiWidth: 0.4,
  exploreEpsilon: 0.1,
  activationThreshold: 0.2,
};

function participant(userId: string, overrides: Partial<PolicyParticipant> = {}): PolicyParticipant {
  return {
    userId,
    handle: userId,
    ageConfirmed: true,
    onboarded: true,
    maxRiskTier: "moderate",
    roleSlug: "player",
    credentialRequired: false,
    hasVerifiedAttestation: false,
    budget: null,
    ...overrides,
  };
}

function band(value: number, halfWidth: number) {
  return [
    { percentile: 2.28, value: value - halfWidth },
    { percentile: 15.87, value: value - halfWidth / 2 },
    { percentile: 84.13, value: value + halfWidth / 2 },
    { percentile: 97.72, value: value + halfWidth },
  ];
}

function input(overrides: Partial<PolicyInput> = {}, inference: Partial<NonNullable<PolicyInput["inference"]>> = {}): PolicyInput {
  return {
    candidate: {
      contentHash: "c0ffee",
      scheduledStart: new Date(NOW.getTime() + 3 * HOUR),
      commitmentDeadline: new Date(NOW.getTime() + HOUR),
      riskTier: "low",
      groupSize: 2,
      costShare: null,
    },
    venue: { capacity: 10, riskTier: "low" },
    participants: [participant("u1"), participant("u2")],
    blockedPairs: new Set(),
    inference: { status: "complete", value: 0.8, confidenceInterval: band(0.8, 0.05), hashValid: true, signatureValid: true, ...inference },
    policy: POLICY,
    now: NOW,
    ...overrides,
  };
}

const failed = (decision: ReturnType<typeof decide>) => decision.eligibility.filter((c) => !c.passed).map((c) => c.predicate);

/** First content hash whose seeded exploration draw falls on the requested side of ε. */
function hashWithDraw(explore: boolean): string {
  for (let i = 0; i < 1000; i += 1) {
    const hash = `candidate-${i}`;
    if (seededUniform(`${POLICY_VERSION}:${hash}`) < POLICY.exploreEpsilon === explore) return hash;
  }
  throw new Error("no hash found");
}

describe("decision policy", () => {
  it("exposes an eligible candidate whose probability, score and certainty all clear the template", () => {
    const decision = decide(input());
    assert.equal(decision.action, "expose");
    assert.equal(decision.propensity, 1);
    assert.deepEqual(failed(decision), []);
    assert.ok(decision.score !== null && decision.score >= 0);
  });

  it("rejects a candidate that breaks a hard predicate, however likely it is to form", () => {
    const cases: Array<[string, PolicyInput]> = [
      ["no_blocked_pairs", input({ blockedPairs: new Set(["u1|u2"]) }, { value: 0.99 })],
      ["participants_adult", input({ participants: [participant("u1"), participant("u2", { ageConfirmed: false })] }, { value: 0.99 })],
      ["risk_tier_within_boundaries", input({ participants: [participant("u1", { maxRiskTier: "low" }), participant("u2")], candidate: { ...input().candidate, riskTier: "moderate" }, venue: { capacity: 10, riskTier: "moderate" } }, { value: 0.99 })],
      ["venue_capacity", input({ venue: { capacity: 1, riskTier: "low" } }, { value: 0.99 })],
      ["role_credentials", input({ participants: [participant("u1", { credentialRequired: true }), participant("u2")] }, { value: 0.99 })],
      ["schedule_in_future", input({ candidate: { ...input().candidate, commitmentDeadline: new Date(NOW.getTime() - 1) } }, { value: 0.99 })],
    ];
    for (const [predicate, policyInput] of cases) {
      const decision = decide(policyInput);
      assert.equal(decision.action, "reject", predicate);
      assert.equal(decision.propensity, 1, predicate);
      assert.ok(failed(decision).includes(predicate), `${predicate} should fail`);
    }
  });

  it("never proposes high-risk guilds", () => {
    const decision = decide(
      input({
        participants: [participant("u1", { maxRiskTier: "high" }), participant("u2", { maxRiskTier: "high" })],
        candidate: { ...input().candidate, riskTier: "high" },
        venue: { capacity: 10, riskTier: "high" },
      }),
    );
    assert.equal(decision.action, "reject");
    assert.ok(failed(decision).includes("risk_tier_within_boundaries"));
  });

  it("checks a cost share against every stated budget, including its asset", () => {
    const costShare = { asset: "USDC_SIM", amount: 4_000_000n };
    const tooLow = decide(input({ candidate: { ...input().candidate, costShare }, participants: [participant("u1", { budget: { asset: "USDC_SIM", amount: 3_000_000n } }), participant("u2")] }));
    const otherAsset = decide(input({ candidate: { ...input().candidate, costShare }, participants: [participant("u1", { budget: { asset: "ALLO", amount: 10n ** 20n } }), participant("u2")] }));
    const fits = decide(input({ candidate: { ...input().candidate, costShare }, participants: [participant("u1", { budget: { asset: "USDC_SIM", amount: 4_000_000n } }), participant("u2")] }));
    assert.ok(failed(tooLow).includes("budget_fits"));
    assert.ok(failed(otherAsset).includes("budget_fits"));
    assert.equal(fits.action, "expose");
  });

  it("takes no exposure decision without a complete, verified inference", () => {
    const pending = decide(input({}, { status: "pending_network", value: null }));
    const tampered = decide(input({}, { hashValid: false }));
    const badSignature = decide(input({}, { signatureValid: false }));
    const missing = decide(input({ inference: null }));
    assert.equal(pending.action, "reject");
    assert.ok(failed(pending).includes("inference_available"));
    assert.ok(failed(tampered).includes("inference_integrity"));
    assert.ok(failed(badSignature).includes("inference_integrity"));
    assert.equal(missing.action, "reject");
  });

  it("explores or holds below-threshold candidates by a seeded draw and logs the matching propensity", () => {
    const below = { value: 0.3, confidenceInterval: band(0.3, 0.05) };
    const explored = decide(input({ candidate: { ...input().candidate, contentHash: hashWithDraw(true) } }, below));
    const held = decide(input({ candidate: { ...input().candidate, contentHash: hashWithDraw(false) } }, below));
    assert.equal(explored.action, "explore");
    assert.equal(explored.propensity, POLICY.exploreEpsilon);
    assert.ok(explored.explorationDraw !== null && explored.explorationDraw < POLICY.exploreEpsilon);
    assert.equal(held.action, "hold");
    assert.equal(held.propensity, 1 - POLICY.exploreEpsilon);
    assert.deepEqual(decide(input({ candidate: { ...input().candidate, contentHash: hashWithDraw(true) } }, below)), explored, "the same candidate always gets the same decision");
  });

  it("does not expose when worker disagreement is too wide, even at high probability", () => {
    const decision = decide(input({ candidate: { ...input().candidate, contentHash: hashWithDraw(false) } }, { value: 0.8, confidenceInterval: band(0.8, 0.3) }));
    assert.notEqual(decision.action, "expose");
    assert.ok(decision.ciWidth !== null && decision.ciWidth > POLICY.maxCiWidth);
  });
});
