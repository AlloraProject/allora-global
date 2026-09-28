import { z } from "zod";
import { ASSET_CODES } from "../domain/money";
import { EXECUTION_MODES, GUILD_MODES, RISK_TIERS, WALLET_PROVIDERS } from "../domain/vocabulary";

const id = z.string().min(1).max(64);
const slug = z
  .string()
  .min(2)
  .max(48)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and dashes");
const isoDate = z.iso.datetime({ offset: true });
const decimalAmount = z
  .string()
  .trim()
  .regex(/^(?:0|[1-9]\d{0,17})(?:\.\d{1,18})?$/, "Enter a positive decimal amount");

export const cursorQuerySchema = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type CursorQuery = z.infer<typeof cursorQuerySchema>;

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(60),
  email: z.email("Enter a valid email address").max(254),
  password: z
    .string()
    .min(10, "Use at least 10 characters")
    .max(128, "Use at most 128 characters")
    .regex(/[a-zA-Z]/, "Include at least one letter")
    .regex(/[0-9]/, "Include at least one number"),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password").max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(2).max(60),
  handle: z
    .string()
    .trim()
    .min(3)
    .max(24)
    .regex(/^[a-z0-9_]+$/, "Lowercase letters, numbers and underscores only"),
  bio: z.string().trim().max(280).default(""),
  homeZoneId: id,
  travelRadiusKm: z.number().min(0.5).max(15),
  maxRiskTier: z.enum(RISK_TIERS).refine((t) => t !== "high", "High-risk guilds are restricted in this pilot"),
  ageConfirmed: z.literal(true, { error: "You must confirm you are 18 or older" }),
});
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

/** Coordinates from the device, plus the place name the member confirms. */
export const savePlaceSchema = z.object({
  lat: z.number().gte(-90).lte(90),
  lon: z.number().gte(-180).lte(180),
  label: z.string().trim().min(2).max(80),
});
export type SavePlaceInput = z.infer<typeof savePlaceSchema>;

export const eventInviteSchema = z.object({
  handle: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,24}$/, "Enter a handle"),
  title: z.string().trim().min(3).max(80),
  when: z.string().trim().min(2).max(80),
  note: z.string().trim().max(500).default(""),
});
export type EventInviteInput = z.infer<typeof eventInviteSchema>;

export const updateRolesSchema = z.object({
  roles: z.array(slug).min(1, "Choose at least one role").max(8),
});
export type UpdateRolesInput = z.infer<typeof updateRolesSchema>;

export const budgetSchema = z.object({ asset: z.enum(ASSET_CODES), amount: decimalAmount });

export const createIntentSchema = z
  .object({
    mode: z.enum(GUILD_MODES),
    rolesOffered: z.array(slug).min(1).max(5),
    templateInterests: z.array(slug).max(6).default([]),
    windowStart: isoDate,
    windowEnd: isoDate,
    zoneId: id,
    radiusKm: z.number().min(0.5).max(15),
    budget: budgetSchema.nullable().default(null),
    maxGroupSize: z.number().int().min(2).max(24).nullable().default(null),
    note: z.string().trim().max(500).default(""),
    parsedBy: z.enum(["manual", "local_parser", "ai_provider"]).default("manual"),
  })
  .refine((v) => new Date(v.windowEnd).getTime() - new Date(v.windowStart).getTime() >= 30 * 60_000, {
    message: "The availability window must be at least 30 minutes long",
    path: ["windowEnd"],
  });
export type CreateIntentInput = z.infer<typeof createIntentSchema>;

export const parseIntentSchema = z.object({
  text: z.string().trim().min(8, "Describe what you want to do in a sentence").max(500),
  timezoneOffsetMinutes: z.number().int().min(-840).max(840).default(0),
});
export type ParseIntentInput = z.infer<typeof parseIntentSchema>;

export const proposeGuildSchema = z.object({
  templateSlug: slug,
  startAt: isoDate,
  zoneId: id,
  venueId: id.nullable().default(null),
  commitmentDeadline: isoDate,
  proposerRole: slug,
  title: z.string().trim().min(3).max(80).optional(),
});
export type ProposeGuildInput = z.infer<typeof proposeGuildSchema>;

export const walletProofSchema = z.object({
  address: z.string().regex(/^allo1[02-9ac-hj-np-z]{38,58}$/, "Expected an allo1… address"),
  pubKey: z.string().min(40).max(120),
  signature: z.string().min(40).max(200),
});
export type WalletProof = z.infer<typeof walletProofSchema>;

export const commitSchema = z.object({
  slotId: id,
  walletProof: walletProofSchema.nullable().default(null),
});
export type CommitInput = z.infer<typeof commitSchema>;

export const declineSchema = z.object({ slotId: id, reason: z.string().trim().max(200).optional() });
export type DeclineInput = z.infer<typeof declineSchema>;

export const evidenceSchema = z.object({
  attendance: z
    .array(z.object({ slotId: id, attended: z.boolean() }))
    .min(1)
    .max(40),
  note: z.string().trim().max(500).default(""),
});
export type EvidenceInput = z.infer<typeof evidenceSchema>;

export const disputeSchema = z.object({ reason: z.string().trim().min(10).max(500) });
export type DisputeInput = z.infer<typeof disputeSchema>;

export const resolveDisputeSchema = z.object({
  resolution: z.enum(["upheld", "rejected"]),
  note: z.string().trim().min(5).max(500),
});
export type ResolveDisputeInput = z.infer<typeof resolveDisputeSchema>;

export const vaultDepositSchema = z.object({ asset: z.enum(ASSET_CODES) });
export type VaultDepositInput = z.infer<typeof vaultDepositSchema>;

export const walletChallengeSchema = z.object({
  address: walletProofSchema.shape.address,
  provider: z.enum(WALLET_PROVIDERS),
});
export type WalletChallengeInput = z.infer<typeof walletChallengeSchema>;

export const walletVerifySchema = z.object({
  challengeId: id,
  pubKey: walletProofSchema.shape.pubKey,
  signature: walletProofSchema.shape.signature,
});
export type WalletVerifyInput = z.infer<typeof walletVerifySchema>;

export const topicFundSchema = z.object({
  amount: decimalAmount.refine((v) => Number(v) > 0, "Amount must be greater than zero"),
  memoNote: z.string().trim().max(80).optional(),
});
export type TopicFundInput = z.infer<typeof topicFundSchema>;

export const operationSubmittedSchema = z.object({
  txHash: z.string().regex(/^[A-Fa-f0-9]{64}$/, "Expected a 64-character transaction hash"),
});
export type OperationSubmittedInput = z.infer<typeof operationSubmittedSchema>;

export const operationRejectedSchema = z.object({
  reason: z.enum(["user_rejected", "wallet_unavailable", "wrong_network", "broadcast_failed"]),
  message: z.string().trim().max(300).optional(),
});
export type OperationRejectedInput = z.infer<typeof operationRejectedSchema>;

export const simulationLabSchema = z.object({ epochs: z.number().int().min(1).max(200).default(40) });
export type SimulationLabInput = z.infer<typeof simulationLabSchema>;

export const executionModeSchema = z.enum(EXECUTION_MODES);
