import type { AssetCode } from "../domain/money";
import type {
  ActivityType,
  CandidateStatus,
  DecisionAction,
  ExecutionMode,
  GuildMode,
  InferenceProvider,
  IntentStatus,
  OperationKind,
  OperationStatus,
  OutcomeStatus,
  ResponseSource,
  RiskTier,
  SlotStatus,
  WalletProvider,
} from "../domain/vocabulary";
import type { VaultEntryKind, VaultState } from "../domain/vault";
import type { NotificationSettings, PrivacySettings } from "../social/privacy";

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
  requestId?: string;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface ChainConfigDto {
  network: "testnet" | "mainnet";
  chainId: string;
  chainName: string;
  rpcUrl: string;
  restUrl: string;
  explorerUrl: string;
  faucetUrl: string | null;
  bech32Prefix: "allo";
  coinType: 118;
  baseDenom: "uallo";
  displayDenom: "ALLO";
  decimals: 18;
  gasPrice: { amount: string; denom: "uallo" };
}

export interface PublicConfigDto {
  executionMode: ExecutionMode;
  inferenceProvider: "simulated" | "allora";
  chain: ChainConfigDto;
  fundTopicId: number | null;
  showcaseTopic: { id: number; network: "testnet" | "mainnet" };
  features: {
    devWallet: boolean;
    simulationLab: boolean;
    demoParticipants: boolean;
    shortWindows: boolean;
    intentParser: "local" | "openai";
    embeddedDatabase: boolean;
  };
  /** Public Reown / WalletConnect project id. Null when this deployment has not set one. */
  walletConnectProjectId: string | null;
  links: Record<"website" | "docs" | "whitepaper" | "explorer" | "developerPortal" | "networks" | "faucet", string | null>;
  independenceNotice: string;
}

export interface RoleDto {
  slug: string;
  name: string;
  description: string;
  modes: GuildMode[];
  credentialRequired: boolean;
}

export interface ProfileDto {
  displayName: string;
  handle: string;
  bio: string;
  /** A photo, or null when the member has not added one. */
  portrait: string | null;
  travelRadiusKm: number;
  maxRiskTier: RiskTier;
  ageConfirmed: boolean;
  onboardedAt: string | null;
  /** Where the member really is: a US state and city, optionally a street. */
  place: { lat: number; lon: number; label: string; city: string | null; state: string | null; street: string | null } | null;
  headline: string;
  pronouns: string;
  interests: string[];
  languages: string[];
  links: Record<string, string>;
  avatarKey: string | null;
  bannerKey: string | null;
  banner: string | null;
  phone: string | null;
  phoneVerified: boolean;
  privacy: PrivacySettings;
  notify: NotificationSettings;
  xp: number;
  foresight: number;
}

export interface WalletLinkDto {
  id: string;
  address: string;
  provider: WalletProvider;
  chainId: string;
  verifiedAt: string;
}

export interface MeDto {
  user: { id: string; name: string; email: string; createdAt: string };
  profile: ProfileDto | null;
  roles: string[];
  wallet: WalletLinkDto | null;
  onboarded: boolean;
  /** A saved location and at least one role, so AI matching can place this member. */
  matchingReady: boolean;
}

export interface ReputationDto {
  roleSlug: string;
  roleName: string;
  successes: number;
  failures: number;
  mean: number;
  sd: number;
  n: number;
}

/** A US city or town from the bundled list. */
export interface CityDto {
  name: string;
  state: string;
  stateCode: string;
  lat: number;
  lon: number;
  population: number;
}

/** A street, address or named spot found by the street search. */
export interface StreetDto {
  label: string;
  detail: string;
  lat: number;
  lon: number;
}

export interface AmountDto {
  asset: AssetCode;
  /** Integer base units as a decimal string. */
  amount: string;
}

export interface AssetTermsDto {
  costShare: (AmountDto & { payee: string }) | null;
  bond: (AmountDto & { cap: string; waivable: boolean }) | null;
  sponsorPool: (AmountDto & { split: Record<string, number> }) | null;
  inferenceFee: AmountDto;
}

export interface TemplateRoleDto {
  slug: string;
  name: string;
  min: number;
  max: number;
  mandatory: boolean;
}

export interface TemplateDto {
  id: string;
  slug: string;
  version: number;
  mode: GuildMode;
  title: string;
  summary: string;
  roles: TemplateRoleDto[];
  minSize: number;
  maxSize: number;
  durationMinutes: number;
  riskTier: RiskTier;
  venueKinds: string[];
  assetTerms: AssetTermsDto;
  policy: {
    minProbability: number;
    activationThreshold: number;
    riskAversion: number;
    cvarAlpha: number;
    gain: number;
    loss: number;
    maxCiWidth: number;
    exploreEpsilon: number;
  };
  evidenceRule: string;
  outcomeSpec: string;
  disputeWindowMinutes: number;
  contentHash: string;
  isMaterial: boolean;
}

export interface IntentDto {
  id: string;
  mode: GuildMode;
  rolesOffered: string[];
  templateInterests: string[];
  windowStart: string;
  windowEnd: string;
  /** Where the member wants it to happen. Coordinates are null on asks from the retired pilot district. */
  place: { label: string; city: string | null; state: string | null; street: string | null; lat: number | null; lon: number | null };
  radiusKm: number;
  budget: AmountDto | null;
  maxGroupSize: number | null;
  note: string;
  parsedBy: "manual" | "local_parser" | "ai_provider";
  status: IntentStatus;
  expiresAt: string;
  createdAt: string;
  candidateCount: number;
}

export interface IntentDraftDto {
  parser: "local" | "openai";
  /** Shown to the user, e.g. when the AI provider failed and the local parser was used instead. */
  notice: string | null;
  draft: {
    mode: GuildMode | null;
    rolesOffered: string[];
    templateInterests: string[];
    windowStart: string | null;
    windowEnd: string | null;
    /** A city recognised in the text, when there is one. */
    place: { state: string; city: string; street: string | null; lat: number; lon: number } | null;
    radiusKm: number | null;
    budget: { asset: AssetCode; amount: string } | null;
  };
  matched: string[];
  unresolved: string[];
}

export interface InferenceRecordDto {
  id: string;
  epoch: number;
  provider: InferenceProvider;
  network: string;
  alloraTopicId: number | null;
  alloraBlockHeight: number | null;
  status: "complete" | "pending_network" | "failed";
  value: number | null;
  naiveValue: number | null;
  contextPoolValue: number | null;
  equalValue: number | null;
  confidenceInterval: Array<{ percentile: number; value: number }>;
  inferers: Array<{ key: string; name: string; value: number; weight: number; naiveWeight: number; regret: number }>;
  forecasters: Array<{
    key: string;
    name: string;
    value: number;
    weight: number;
    regret: number;
    forecastedLosses: Record<string, number>;
    infererWeights: Record<string, number>;
  }>;
  diagnostics: Record<string, number | string | null>;
  featureSnapshot: Record<string, number | string | boolean>;
  recordHash: string;
  signature: string | null;
  signerKeyId: string | null;
  signatureValid: boolean | null;
  isSimulated: boolean;
  createdAt: string;
}

export interface DecisionDto {
  policyVersion: string;
  action: DecisionAction;
  eligibility: Array<{ predicate: string; passed: boolean; detail: string }>;
  probability: number | null;
  probabilityLower: number | null;
  ciWidth: number | null;
  expectedGain: number | null;
  cvar: number | null;
  score: number | null;
  propensity: number;
  explorationDraw: number | null;
  reasons: string[];
  createdAt: string;
}

export interface VaultBalanceDto {
  asset: AssetCode;
  deposits: string;
  payouts: string;
  refunds: string;
  fees: string;
  balance: string;
  conserved: boolean;
}

export interface VaultDto {
  id: string;
  state: VaultState;
  executionMode: ExecutionMode;
  custody: "ledger_simulation";
  activationThreshold: number;
  fundingDeadline: string;
  submissionDeadline: string;
  disputeEndsAt: string | null;
  balances: VaultBalanceDto[];
  myObligations: Array<{ asset: AssetCode; kind: "costShare" | "bond"; required: string; deposited: string; satisfied: boolean }>;
  entries: Array<{
    id: string;
    asset: AssetCode;
    kind: VaultEntryKind;
    amount: string;
    counterparty: string;
    partyHandle: string | null;
    note: string;
    createdAt: string;
  }>;
  transitions: Array<{
    id: string;
    fromState: VaultState;
    toState: VaultState;
    reason: string;
    actor: "system" | "user";
    predicates: Array<{ predicate: string; passed: boolean; detail: string }>;
    createdAt: string;
  }>;
}

export interface OutcomeDto {
  value: number;
  status: OutcomeStatus;
  evidence: {
    rule: string;
    roleCoverage: Array<{ role: string; required: number; committed: number }>;
    committedSlots: number;
    simulatedCommitments: number;
    vaultState: VaultState | null;
    deadline: string;
  };
  evidenceHash: string;
  containsSimulatedEvidence: boolean;
  disputeEndsAt: string;
  finalizedAt: string | null;
  score: {
    losses: { network: number; naive: number; equal: number; contextPool: number; inferers: Record<string, number> };
    performanceScores: { inferers: Record<string, number>; forecasters: Record<string, number> };
  } | null;
}

export interface DisputeDto {
  id: string;
  reason: string;
  status: "open" | "upheld" | "rejected";
  raisedByHandle: string;
  resolutionNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface GuildSlotDto {
  id: string;
  handle: string;
  displayName: string;
  roleSlug: string;
  roleName: string;
  mandatory: boolean;
  status: SlotStatus;
  responseSource: ResponseSource | null;
  respondedAt: string | null;
  isMe: boolean;
  isDemo: boolean;
  signedWithWallet: boolean;
  attended: boolean | null;
}

export interface GuildSummaryDto {
  id: string;
  title: string;
  mode: GuildMode;
  status: CandidateStatus;
  templateTitle: string;
  scheduledStart: string;
  scheduledEnd: string;
  commitmentDeadline: string;
  /** City-level place, safe to show before anyone commits. */
  placeLabel: string;
  probability: number | null;
  ciLow: number | null;
  ciHigh: number | null;
  decisionAction: DecisionAction | null;
  myRole: string | null;
  mySlotStatus: SlotStatus | null;
  isProposer: boolean;
  committed: number;
  required: number;
  isMaterial: boolean;
  isSimulated: boolean;
  vaultState: VaultState | null;
  createdAt: string;
}

export interface TimelineEventDto {
  at: string;
  label: string;
  kind: "lifecycle" | "decision" | "commitment" | "vault" | "outcome" | "score";
  simulated: boolean;
}

export interface GuildDetailDto extends GuildSummaryDto {
  templateSlug: string;
  templateVersion: number;
  origin: "intent" | "proposal" | "simulation_lab";
  roles: Array<TemplateRoleDto & { committed: number }>;
  slots: GuildSlotDto[];
  place: {
    label: string;
    capacity: number;
    /** The exact spot. Only committed members see it, and only once the group has formed. */
    meetingPoint: string | null;
    meetingPointSet: boolean;
    canSetMeetingPoint: boolean;
    disclosureRule: string;
  };
  assetTerms: AssetTermsDto;
  context: Record<string, number | string | boolean>;
  inference: InferenceRecordDto | null;
  decision: DecisionDto | null;
  vault: VaultDto | null;
  outcome: OutcomeDto | null;
  disputes: DisputeDto[];
  timeline: TimelineEventDto[];
  contentHash: string;
  nonce: string;
  outcomeSpec: string;
  disputeWindowMinutes: number;
  permissions: {
    canCommit: boolean;
    canDecline: boolean;
    canCancel: boolean;
    canSubmitEvidence: boolean;
    canDispute: boolean;
    canResolveDispute: boolean;
    canDeposit: boolean;
    requiresWalletSignature: boolean;
  };
  commitmentMessage: string | null;
}

export interface FormationRunDto {
  generated: GuildSummaryDto[];
  considered: number;
  feasible: number;
  rejections: Record<string, number>;
}

export interface TopicWorkerDto {
  key: string;
  name: string;
  kind: "inferer" | "forecaster";
  specialization: string;
  description: string;
  modelVersion: string;
  regret: number;
  naiveRegret: number;
  meanLoss: number | null;
  scoredCount: number;
  lastScore: number | null;
  /** Weight this worker would receive in the next network inference given current regrets. */
  nextWeight: number;
}

export interface ScoreboardMethodDto {
  key: string;
  label: string;
  n: number;
  brier: number | null;
  logLoss: number | null;
}

export interface TopicDto {
  id: string;
  key: string;
  version: number;
  name: string;
  target: string;
  unit: string;
  loss: string;
  truthLagRule: string;
  contextSchema: string[];
  prohibitedInputs: string[];
  evidenceRule: string;
  decisionUse: string;
  params: { pNorm: number; cNorm: number; epsilon: number; alphaRegret: number; kappa: number; omega: number };
  contentHash: string;
  provider: { kind: "simulated" | "allora"; network: string; alloraTopicId: number | null; description: string };
  signingKey: { keyId: string; publicKeyBase64: string; algorithm: "Ed25519" };
  resolvedCount: number;
  networkLoss: number | null;
  workers: TopicWorkerDto[];
  scoreboard: {
    scope: "all" | "participant" | "simulated";
    methods: ScoreboardMethodDto[];
    calibration: Array<{ lower: number; upper: number; count: number; meanPredicted: number; observedRate: number }>;
    recent: Array<{
      candidateId: string;
      outcome: number;
      network: number;
      naive: number;
      equal: number;
      contextPool: number;
      isSimulated: boolean;
      createdAt: string;
    }>;
  };
  funding: { simulatedAllo: string; liveAllo: string; records: number };
}

export interface NetworkStatusDto {
  network: "testnet" | "mainnet";
  chainId: string;
  reachable: boolean;
  latestBlockHeight: number | null;
  latestBlockTime: string | null;
  latencyMs: number | null;
  checkedAt: string;
  error: string | null;
  restUrl: string;
}

export interface NetworkInferenceDto {
  network: "testnet" | "mainnet";
  chainId: string;
  topic: {
    id: number;
    metadata: string;
    lossMethod: string;
    epochLength: number;
    groundTruthLag: number;
    pNorm: number;
    alphaRegret: number;
    epsilon: number;
    cNorm: number;
    topicType: string;
  } | null;
  label: string;
  blockHeight: number | null;
  combined: number | null;
  naive: number | null;
  inferers: Array<{ address: string; value: number }>;
  forecasters: Array<{ address: string; value: number }>;
  oneOutInferers: Array<{ address: string; value: number; delta: number }>;
  confidenceInterval: Array<{ percentile: number; value: number }>;
  fetchedAt: string;
  sourceUrl: string;
  error: string | null;
}

export interface WalletDto {
  link: WalletLinkDto | null;
  executionMode: ExecutionMode;
  simulatedBalances: Array<{ asset: AssetCode; amount: string; lastFaucetAt: string | null }>;
  onChain: {
    status: "unavailable" | "ok" | "error";
    chainId: string;
    amount: string | null;
    fetchedAt: string | null;
    error: string | null;
  };
}

export interface WalletChallengeDto {
  challengeId: string;
  chainId: string;
  message: string;
  expiresAt: string;
}

export interface OperationDto {
  id: string;
  kind: OperationKind;
  executionMode: ExecutionMode;
  status: OperationStatus;
  chainId: string | null;
  fromAddress: string | null;
  target: Record<string, string | number>;
  asset: AssetCode;
  amount: string;
  memo: string;
  preparedMessage: {
    typeUrl: string;
    value: Record<string, string>;
    memo: string;
    chainId: string;
    gasPrice: string;
  } | null;
  txHash: string | null;
  blockHeight: number | null;
  explorerUrl: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  confirmedAt: string | null;
}

export interface ActivityDto {
  id: string;
  type: ActivityType;
  subjectType: string;
  subjectId: string;
  payload: Record<string, unknown>;
  isSimulated: boolean;
  createdAt: string;
}

export interface BenchmarkDto {
  study: string;
  datasetDoi: string;
  datasetLicense: string;
  seed: number;
  truthLagDays: number;
  split: Record<string, number>;
  testPrevalence: number;
  methods: Array<{
    key: string;
    label: string;
    brier: number;
    brierCi: [number, number];
    logLoss: number;
    auprc: number;
    auroc: number;
    ece: number;
    top20Yield: number | null;
  }>;
  comparisons: Array<{ comparator: string; difference: number; ci: [number, number]; relativeSkill: number; p: number; pHolm: number }>;
  workers: Array<{ name: string; routerBrier: number; meanWeight: number; weightSd: number }>;
  effectiveWorkers: { mean: number; p025: number; p975: number };
  subgroups: Array<{ subgroup: string; n: number; values: Record<string, number> }>;
  calibration: Record<string, Array<{ lower: number; upper: number; count: number; meanPredicted: number; observedRate: number }>>;
  rollingOrigin: Array<{ testYear: number; n: number; equalBrier: number; contextBrier: number; difference: number }>;
  thresholds: Array<{ threshold: number; positives: number; total: number; equal: number; static: number; context: number }>;
  cloneSensitivity: Array<{ clones: number; brier: number; difference: number }>;
  scope: { observed: string; notObserved: string };
  provenance: { files: Array<{ path: string; sha256: string; verified: boolean }>; source: string };
}

export interface SimulationLabResultDto {
  epochs: number;
  formed: number;
  failed: number;
  networkBrier: number;
  naiveBrier: number;
  equalBrier: number;
  contextPoolBrier: number;
}
