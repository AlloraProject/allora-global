/**
 * Deterministic decision policy (research paper §5.3). Prediction and decision are separate: the
 * policy consumes a verified inference record, evaluates hard eligibility predicates first
 * (Assumption 3.3, never traded against expected value), then the risk-aware activation score
 * S = E[ΔU] − λ_R CVaR_α(−ΔU) (Eq. 5.10). Exploration is ε-greedy with logged propensities so later
 * off-policy evaluation is possible (Assumption 3.4).
 */
import { RISK_TIER_RANK, type DecisionAction, type RiskTier } from "@allora-global/shared/domain";
import { activationScore, seededUniform } from "@allora-global/shared/synthesis";
import type { EligibilityCheck, TemplatePolicy } from "../platform/db/schema";

export const POLICY_VERSION = "formation-policy-v1";

export interface PolicyParticipant {
  userId: string;
  handle: string;
  ageConfirmed: boolean;
  onboarded: boolean;
  maxRiskTier: RiskTier;
  roleSlug: string;
  credentialRequired: boolean;
  hasVerifiedAttestation: boolean;
  /** Stated budget in the cost-share asset, base units; null if the participant stated none. */
  budget: { asset: string; amount: bigint } | null;
}

export interface PolicyInput {
  candidate: {
    contentHash: string;
    scheduledStart: Date;
    commitmentDeadline: Date;
    riskTier: RiskTier;
    groupSize: number;
    costShare: { asset: string; amount: bigint } | null;
  };
  venue: { capacity: number; riskTier: RiskTier };
  participants: PolicyParticipant[];
  blockedPairs: Set<string>;
  inference: {
    status: "complete" | "pending_network" | "failed";
    value: number | null;
    confidenceInterval: Array<{ percentile: number; value: number }>;
    hashValid: boolean;
    signatureValid: boolean | null;
  } | null;
  policy: TemplatePolicy;
  now: Date;
}

export interface PolicyDecision {
  eligibility: EligibilityCheck[];
  probability: number | null;
  probabilityLower: number | null;
  ciWidth: number | null;
  expectedGain: number | null;
  cvar: number | null;
  score: number | null;
  action: DecisionAction;
  propensity: number;
  explorationDraw: number | null;
  reasons: string[];
}

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

export function evaluateEligibility(input: PolicyInput): EligibilityCheck[] {
  const { candidate, venue, participants, blockedPairs, inference, now } = input;
  const checks: EligibilityCheck[] = [];
  const add = (predicate: string, passed: boolean, detail: string) => checks.push({ predicate, passed, detail });

  const minors = participants.filter((p) => !p.ageConfirmed);
  add("participants_adult", minors.length === 0, minors.length === 0 ? "All participants confirmed they are 18+" : `${minors.length} participant(s) have not confirmed age`);

  const notOnboarded = participants.filter((p) => !p.onboarded);
  add("participants_onboarded", notOnboarded.length === 0, notOnboarded.length === 0 ? "All participant profiles are complete" : `${notOnboarded.length} incomplete profile(s)`);

  let blocked = 0;
  for (let i = 0; i < participants.length; i += 1) {
    for (let j = i + 1; j < participants.length; j += 1) {
      if (blockedPairs.has(`${participants[i]!.userId}|${participants[j]!.userId}`)) blocked += 1;
    }
  }
  add("no_blocked_pairs", blocked === 0, blocked === 0 ? "No participant has blocked another" : `${blocked} blocked pair(s)`);

  const tierRank = RISK_TIER_RANK[candidate.riskTier];
  const overTier = participants.filter((p) => RISK_TIER_RANK[p.maxRiskTier] < tierRank);
  add(
    "risk_tier_within_boundaries",
    candidate.riskTier !== "high" && overTier.length === 0,
    candidate.riskTier === "high"
      ? "High-risk guilds are restricted in this pilot"
      : overTier.length === 0
        ? `Risk tier "${candidate.riskTier}" is within every participant's boundary`
        : `${overTier.length} participant(s) limit themselves to a lower risk tier`,
  );

  add(
    "venue_risk_tier",
    RISK_TIER_RANK[venue.riskTier] <= tierRank,
    `Venue tier "${venue.riskTier}" vs guild tier "${candidate.riskTier}"`,
  );
  add("venue_capacity", venue.capacity >= candidate.groupSize, `Capacity ${venue.capacity} for ${candidate.groupSize} participant(s)`);

  const missingCredential = participants.filter((p) => p.credentialRequired && !p.hasVerifiedAttestation);
  add(
    "role_credentials",
    missingCredential.length === 0,
    missingCredential.length === 0 ? "Credential requirements satisfied" : `${missingCredential.length} role(s) need a verified credential`,
  );

  const scheduleOk = candidate.commitmentDeadline.getTime() > now.getTime() && candidate.scheduledStart.getTime() >= candidate.commitmentDeadline.getTime();
  add("schedule_in_future", scheduleOk, scheduleOk ? "Commitment deadline precedes the start time and is in the future" : "Deadline has passed or follows the start time");

  if (candidate.costShare) {
    const cost = candidate.costShare;
    const unaffordable = participants.filter((p) => p.budget && (p.budget.asset !== cost.asset || p.budget.amount < cost.amount));
    add(
      "budget_fits",
      unaffordable.length === 0,
      unaffordable.length === 0 ? "Cost share is within every stated budget" : `${unaffordable.length} participant(s) stated a lower budget`,
    );
  } else {
    add("budget_fits", true, "No cost share");
  }

  add(
    "inference_available",
    inference?.status === "complete" && inference.value !== null,
    inference === null ? "No inference record" : inference.status === "complete" ? "Network inference available" : `Inference ${inference.status.replace("_", " ")}`,
  );
  if (inference) {
    const integrity = inference.hashValid && inference.signatureValid !== false;
    add(
      "inference_integrity",
      integrity,
      !inference.hashValid
        ? "Record hash does not match its contents"
        : inference.signatureValid === false
          ? "Runtime signature is invalid"
          : inference.signatureValid === true
            ? "Record hash and runtime signature verified"
            : "Record hash verified (network record without runtime signature)",
    );
  }
  return checks;
}

export function decide(input: PolicyInput): PolicyDecision {
  const eligibility = evaluateEligibility(input);
  const failed = eligibility.filter((c) => !c.passed);
  const inference = input.inference;
  const reasons: string[] = [];

  if (failed.length > 0 || !inference || inference.value === null) {
    for (const f of failed) reasons.push(`${f.predicate}: ${f.detail}`);
    return {
      eligibility,
      probability: inference?.value ?? null,
      probabilityLower: null,
      ciWidth: null,
      expectedGain: null,
      cvar: null,
      score: null,
      action: "reject",
      propensity: 1,
      explorationDraw: null,
      reasons,
    };
  }

  const p = inference.value;
  const lower = inference.confidenceInterval.find((c) => c.percentile === 2.28)?.value ?? p;
  const upper = inference.confidenceInterval.find((c) => c.percentile === 97.72)?.value ?? p;
  const ciWidth = Math.max(0, upper - lower);
  const { policy } = input;
  const s = activationScore({ probability: p, gain: policy.gain, loss: policy.loss, riskAversion: policy.riskAversion, cvarAlpha: policy.cvarAlpha });

  const meetsProbability = p >= policy.minProbability;
  const meetsScore = s.score >= 0;
  const meetsCertainty = ciWidth <= policy.maxCiWidth;
  reasons.push(
    meetsProbability
      ? `Formation probability ${pct(p)} meets the template minimum ${pct(policy.minProbability)}`
      : `Formation probability ${pct(p)} is below the template minimum ${pct(policy.minProbability)}`,
    meetsScore
      ? `Risk-adjusted activation score ${s.score.toFixed(2)} ≥ 0 (E[ΔU] ${s.expectedGain.toFixed(2)}, CVaR ${s.cvar.toFixed(2)})`
      : `Risk-adjusted activation score ${s.score.toFixed(2)} < 0 (E[ΔU] ${s.expectedGain.toFixed(2)}, CVaR ${s.cvar.toFixed(2)})`,
    meetsCertainty
      ? `Worker disagreement band ${pct(ciWidth)} is within ${pct(policy.maxCiWidth)}`
      : `Worker disagreement band ${pct(ciWidth)} exceeds ${pct(policy.maxCiWidth)}`,
  );

  const base = { eligibility, probability: p, probabilityLower: lower, ciWidth, expectedGain: s.expectedGain, cvar: s.cvar, score: s.score };
  if (meetsProbability && meetsScore && meetsCertainty) {
    return { ...base, action: "expose", propensity: 1, explorationDraw: null, reasons };
  }
  const draw = seededUniform(`${POLICY_VERSION}:${input.candidate.contentHash}`);
  if (draw < policy.exploreEpsilon) {
    reasons.push(`Selected for safe exploration (draw ${draw.toFixed(3)} < ε ${policy.exploreEpsilon}); all hard predicates passed`);
    return { ...base, action: "explore", propensity: policy.exploreEpsilon, explorationDraw: draw, reasons };
  }
  reasons.push(`Held: not exposed this time (draw ${draw.toFixed(3)} ≥ ε ${policy.exploreEpsilon})`);
  return { ...base, action: "hold", propensity: 1 - policy.exploreEpsilon, explorationDraw: draw, reasons };
}
