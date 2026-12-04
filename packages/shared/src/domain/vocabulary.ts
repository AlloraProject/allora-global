/** Product modes from the Allora Global whitepaper (Work, Play, Learn, Social, Build). */
export const GUILD_MODES = ["work", "play", "learn", "social", "build"] as const;
export type GuildMode = (typeof GUILD_MODES)[number];

export const MODE_LABELS: Record<GuildMode, string> = {
  work: "Work",
  play: "Play",
  learn: "Learn",
  social: "Social",
  build: "Build",
};

/**
 * Risk tiers (whitepaper v0.1 §9.2). High-risk categories are restricted until dedicated
 * safeguarding exists, so the formation engine never generates them; emergency use is outside the protocol.
 */
export const RISK_TIERS = ["low", "moderate", "high"] as const;
export type RiskTier = (typeof RISK_TIERS)[number];
export const RISK_TIER_RANK: Record<RiskTier, number> = { low: 0, moderate: 1, high: 2 };
export const GENERATABLE_RISK_TIERS: readonly RiskTier[] = ["low", "moderate"];

export const INTENT_STATUSES = ["active", "withdrawn", "expired"] as const;
export type IntentStatus = (typeof INTENT_STATUSES)[number];

/**
 * Candidate guild lifecycle. A candidate is generated, evaluated by the formation topic, and then
 * the decision policy either exposes it (open for commitments), holds it, or rejects it.
 */
export const CANDIDATE_STATUSES = [
  "evaluating",
  "held",
  "rejected",
  "open",
  "formed",
  "failed",
  "cancelled",
  "completed",
] as const;
export type CandidateStatus = (typeof CANDIDATE_STATUSES)[number];

export const SLOT_STATUSES = ["proposed", "invited", "accepted", "declined", "expired", "withdrawn"] as const;
export type SlotStatus = (typeof SLOT_STATUSES)[number];

/** Who produced a commitment decision; simulated demo participants are always labelled. */
export const RESPONSE_SOURCES = ["participant", "simulated_participant"] as const;
export type ResponseSource = (typeof RESPONSE_SOURCES)[number];

export const DECISION_ACTIONS = ["expose", "explore", "hold", "reject"] as const;
export type DecisionAction = (typeof DECISION_ACTIONS)[number];

export const OUTCOME_STATUSES = ["provisional", "disputed", "final", "void"] as const;
export type OutcomeStatus = (typeof OUTCOME_STATUSES)[number];

export const DISPUTE_STATUSES = ["open", "upheld", "rejected"] as const;
export type DisputeStatus = (typeof DISPUTE_STATUSES)[number];

/**
 * Where an operation executes. `simulation` never touches a chain; `testnet` and `mainnet`
 * are real Allora networks and require wallet signatures.
 */
export const EXECUTION_MODES = ["simulation", "testnet", "mainnet"] as const;
export type ExecutionMode = (typeof EXECUTION_MODES)[number];

/** Source of a formation-topic inference record. */
export const INFERENCE_PROVIDERS = ["simulated_runtime", "allora_network"] as const;
export type InferenceProvider = (typeof INFERENCE_PROVIDERS)[number];

export const OPERATION_KINDS = ["topic_fund", "vault_deposit", "simulation_faucet"] as const;
export type OperationKind = (typeof OPERATION_KINDS)[number];

/**
 * Operation status distinguishes each step the brief asks to keep separate: prepared (server
 * built the message), awaiting_signature (handed to the wallet), submitted (tx hash reported,
 * not yet verified), confirmed (verified on chain by the server, or executed by the simulator),
 * failed, rejected (wallet signature refused), expired.
 */
export const OPERATION_STATUSES = [
  "prepared",
  "awaiting_signature",
  "submitted",
  "confirmed",
  "failed",
  "rejected",
  "expired",
] as const;
export type OperationStatus = (typeof OPERATION_STATUSES)[number];

/**
 * Wallets that can sign an Allora address (`allo…`, coin type 118) with ADR-036.
 * Ethereum and Solana wallets are not here: their signatures do not prove that address.
 * `walletconnect` is the open door for every other Cosmos wallet, including mobile ones.
 */
export const WALLET_PROVIDERS = ["keplr", "leap", "cosmostation", "okx", "bitget", "ctrl", "coin98", "compass", "station", "walletconnect", "dev"] as const;
export type WalletProvider = (typeof WALLET_PROVIDERS)[number];

export const ACTIVITY_TYPES = [
  "account.created",
  "profile.updated",
  "intent.created",
  "intent.withdrawn",
  "candidate.generated",
  "candidate.evaluated",
  "candidate.exposed",
  "candidate.held",
  "candidate.rejected",
  "commitment.accepted",
  "commitment.declined",
  "guild.formed",
  "guild.failed",
  "guild.cancelled",
  "guild.completed",
  "guild.meeting_point",
  "vault.transition",
  "vault.deposit",
  "outcome.recorded",
  "outcome.finalized",
  "outcome.disputed",
  "topic.scored",
  "wallet.verified",
  "wallet.revoked",
  "operation.updated",
  "follow.created",
  "group.created",
  "group.joined",
  "meetup.created",
  "meetup.rsvp",
  "meetup.cancelled",
  "meetup.resolved",
  "call.made",
  "call.scored",
  "discussion.created",
  "offer.created",
  "offer.answered",
  "badge.awarded",
  "level.reached",
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];
