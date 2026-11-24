/**
 * Formation-topic inference. Providers share one output shape so the decision policy and the
 * reputer step do not depend on whether an inference came from the simulated runtime or from a
 * live Allora topic.
 */
import { desc, eq, sql } from "drizzle-orm";
import {
  PAPER_CONTEXT_POOL_PARAMS,
  contextPool,
  contextSupport,
  geometricMean,
  mean,
  synthesize,
  type AlloraSynthesisParams,
} from "@allora-global/shared/synthesis";
import type { DbExecutor } from "../platform/db/client";
import { inferenceRecords, topics, type ForecasterRecord, type InfererRecord } from "../platform/db/schema";
import { canonicalJson, sha256Hex, type RecordSigner } from "../platform/crypto";
import { uuidv7 } from "../platform/ids";
import { featureSnapshot, type WorkerInput } from "./features";
import { loadContextStats, loadWorkers, type TopicRow } from "./topic";
import { FORECASTERS, INFERERS, type ForecastContext } from "./workers";

export interface CandidateRef {
  id: string;
  contentHash: string;
  nonce: string;
  isSimulated: boolean;
  label: string;
}

export interface ProviderOutput {
  status: "complete" | "pending_network" | "failed";
  provider: "simulated_runtime" | "allora_network";
  network: string;
  alloraTopicId: number | null;
  alloraBlockHeight: number | null;
  value: number | null;
  naiveValue: number | null;
  contextPoolValue: number | null;
  equalValue: number | null;
  confidenceInterval: Array<{ percentile: number; value: number }>;
  inferers: InfererRecord[];
  forecasters: ForecasterRecord[];
  secondary: { oneOutInferers: Record<string, number>; oneOutForecasters: Record<string, number>; oneInForecasters: Record<string, number> };
  diagnostics: Record<string, number | string | null>;
  /** True when the record is not a live network inference. */
  isSimulated: boolean;
}

export interface FormationInferenceProvider {
  readonly kind: "simulated" | "allora";
  describe(): { network: string; alloraTopicId: number | null; description: string };
  evaluate(db: DbExecutor, topic: TopicRow, candidate: CandidateRef, input: WorkerInput): Promise<ProviderOutput>;
}

export function alloraParams(topic: TopicRow): AlloraSynthesisParams {
  const p = topic.params;
  return { pNorm: p.pNorm, cNorm: p.cNorm, epsilon: p.epsilon, alphaRegret: p.alphaRegret };
}

/**
 * Runs the worker analogues locally and applies Allora inference synthesis to them. This exercises
 * the full intelligence loop but is not a network inference, so every record it produces is
 * flagged as simulated.
 */
export class SimulatedTopicRuntime implements FormationInferenceProvider {
  readonly kind = "simulated" as const;

  describe() {
    return {
      network: "local-simulation",
      alloraTopicId: null,
      description:
        "Simulated topic runtime: six local worker analogues and three forecasters, combined with the Allora whitepaper's inference-synthesis equations. No Allora network topic is involved.",
    };
  }

  async evaluate(db: DbExecutor, topic: TopicRow, _candidate: CandidateRef, input: WorkerInput): Promise<ProviderOutput> {
    const { inferers, forecasters } = await loadWorkers(db, topic.id);
    const inferenceValues: Record<string, number> = {};
    const infererRows = INFERERS.map((model) => ({ model, row: inferers.find((r) => r.key === model.key) })).filter(
      (e): e is { model: (typeof INFERERS)[number]; row: (typeof inferers)[number] } => e.row !== undefined,
    );
    for (const { model, row } of infererRows) {
      inferenceValues[model.key] = model.predict(input, { ...model.initialParams, ...row.params });
    }
    const meanLoss: Record<string, number | null> = Object.fromEntries(infererRows.map(({ row }) => [row.key, row.meanLoss]));

    const forecasterRows = FORECASTERS.map((model) => ({ model, row: forecasters.find((r) => r.key === model.key) })).filter(
      (e): e is { model: (typeof FORECASTERS)[number]; row: (typeof forecasters)[number] } => e.row !== undefined,
    );
    const contextKeys = forecasterRows.map(({ model }) => model.contextKey(input.features)).filter((k): k is string => k !== null);
    const stats = await loadContextStats(
      db,
      infererRows.map(({ row }) => row.id),
      contextKeys,
    );
    const idToKey = new Map(infererRows.map(({ row }) => [row.id, row.key]));

    const forecastedLosses: Record<string, Record<string, number>> = {};
    for (const { model, row } of forecasterRows) {
      const key = model.contextKey(input.features);
      const contextStats: ForecastContext["contextStats"] = {};
      for (const s of stats) if (s.contextKey === key) contextStats[idToKey.get(s.workerId) as string] = { n: s.n, lossEma: s.lossEma };
      forecastedLosses[model.key] = model.forecast({ input, inferences: inferenceValues, meanLoss, contextStats }, { ...model.initialParams, ...row.params });
    }

    const params = alloraParams(topic);
    const result = synthesize({
      inferers: infererRows.map(({ row }) => ({
        id: row.key,
        value: inferenceValues[row.key] as number,
        regret: row.regret,
        naiveRegret: row.naiveRegret,
      })),
      forecasters: forecasterRows.map(({ row }) => ({ id: row.key, regret: row.regret, forecastedLosses: forecastedLosses[row.key] ?? {} })),
      previousNetworkLoss: topic.networkLogLossEma === null ? null : Math.exp(topic.networkLogLossEma),
      params,
    });

    const support = contextSupport(
      input.features.templateHistoryN + input.features.hostHistoryN,
      input.features.modeHistoryN,
      input.features.areaHistoryN,
    );
    const pool = contextPool(
      infererRows.map(({ row }) => ({
        id: row.key,
        probability: inferenceValues[row.key] as number,
        forecastLoss: geometricMean(forecasterRows.map(({ model }) => forecastedLosses[model.key]?.[row.key] ?? 0.25)),
        meanLoss: row.meanLoss ?? 0.25,
      })),
      support,
      { ...PAPER_CONTEXT_POOL_PARAMS, kappa: topic.params.kappa, omega: topic.params.omega },
    );

    return {
      status: "complete",
      provider: "simulated_runtime",
      network: "local-simulation",
      alloraTopicId: null,
      alloraBlockHeight: null,
      value: result.combined,
      naiveValue: result.naive,
      contextPoolValue: pool.probability,
      equalValue: mean(Object.values(inferenceValues)),
      confidenceInterval: result.confidenceInterval,
      inferers: result.inferers.map((i) => ({
        key: i.id,
        value: i.value,
        weight: i.weight,
        naiveWeight: i.naiveWeight,
        regret: infererRows.find(({ row }) => row.key === i.id)?.row.regret ?? 0,
      })),
      forecasters: result.forecasters.map((f) => ({
        key: f.id,
        value: f.value,
        weight: f.weight,
        regret: forecasterRows.find(({ row }) => row.key === f.id)?.row.regret ?? 0,
        forecastedLosses: forecastedLosses[f.id] ?? {},
        infererWeights: f.infererWeights,
      })),
      secondary: {
        oneOutInferers: Object.fromEntries(result.oneOutInferers.map((o) => [o.id, o.value])),
        oneOutForecasters: Object.fromEntries(result.oneOutForecasters.map((o) => [o.id, o.value])),
        oneInForecasters: Object.fromEntries(result.oneInForecasters.map((o) => [o.id, o.value])),
      },
      diagnostics: {
        effectiveContributors: round(result.diagnostics.effectiveContributors),
        weightEntropy: round(result.diagnostics.weightEntropy),
        previousNetworkLoss: result.diagnostics.previousNetworkLossUsed === null ? null : round(result.diagnostics.previousNetworkLossUsed),
        contextPoolRho: round(pool.rho),
        contextPoolEffectiveWorkers: round(pool.effectiveWorkers),
        contextSupport: round(support),
      },
      isSimulated: true,
    };
  }
}

function round(v: number): number {
  return Math.round(v * 1e6) / 1e6;
}

type RecordRow = typeof inferenceRecords.$inferSelect;

function signedPayload(row: Pick<
  RecordRow,
  | "id"
  | "topicId"
  | "candidateId"
  | "epoch"
  | "provider"
  | "network"
  | "alloraTopicId"
  | "alloraBlockHeight"
  | "status"
  | "value"
  | "naiveValue"
  | "confidenceInterval"
  | "inferers"
  | "forecasters"
  | "featureSnapshot"
  | "createdAt"
>, topic: { key: string; version: number; contentHash: string }, candidate: { contentHash: string; nonce: string }) {
  return canonicalJson({
    record: row.id,
    topic: { key: topic.key, version: topic.version, contentHash: topic.contentHash },
    candidate: { id: row.candidateId, contentHash: candidate.contentHash, nonce: candidate.nonce },
    epoch: row.epoch,
    provider: row.provider,
    network: row.network,
    alloraTopicId: row.alloraTopicId,
    alloraBlockHeight: row.alloraBlockHeight,
    status: row.status,
    value: row.value,
    naiveValue: row.naiveValue,
    confidenceInterval: row.confidenceInterval,
    inferers: row.inferers.map((i) => ({ key: i.key, value: i.value, weight: i.weight })),
    forecasters: row.forecasters.map((f) => ({ key: f.key, value: f.value, weight: f.weight })),
    features: row.featureSnapshot,
    createdAt: row.createdAt.toISOString(),
  });
}

/** Persist an immutable, content-hashed inference record; simulated records are signed by the runtime key. */
export async function recordInference(
  db: DbExecutor,
  signer: RecordSigner,
  topic: TopicRow,
  candidate: CandidateRef,
  output: ProviderOutput,
  input: WorkerInput,
  now: Date,
): Promise<RecordRow> {
  await db.execute(sql`select id from ${topics} where ${topics.id} = ${topic.id} for update`);
  const [last] = await db
    .select({ epoch: inferenceRecords.epoch })
    .from(inferenceRecords)
    .where(eq(inferenceRecords.topicId, topic.id))
    .orderBy(desc(inferenceRecords.epoch))
    .limit(1);
  const id = uuidv7(now.getTime());
  const base = {
    id,
    topicId: topic.id,
    candidateId: candidate.id,
    epoch: (last?.epoch ?? 0) + 1,
    provider: output.provider,
    network: output.network,
    alloraTopicId: output.alloraTopicId,
    alloraBlockHeight: output.alloraBlockHeight,
    status: output.status,
    value: output.value,
    naiveValue: output.naiveValue,
    contextPoolValue: output.contextPoolValue,
    equalValue: output.equalValue,
    confidenceInterval: output.confidenceInterval,
    inferers: output.inferers,
    forecasters: output.forecasters,
    secondary: output.secondary,
    diagnostics: output.diagnostics,
    featureSnapshot: featureSnapshot(input),
    isSimulated: output.isSimulated,
    createdAt: now,
  };
  const payload = signedPayload(base, topic, candidate);
  const recordHash = sha256Hex(payload);
  const signature = output.provider === "simulated_runtime" ? signer.sign(recordHash) : null;
  const [row] = await db
    .insert(inferenceRecords)
    .values({ ...base, recordHash, signature, signerKeyId: signature ? signer.keyId : null })
    .returning();
  return row!;
}

/** Recompute the record hash from stored fields and verify the runtime signature. */
export function verifyInferenceRecord(
  signer: RecordSigner,
  row: RecordRow,
  topic: { key: string; version: number; contentHash: string },
  candidate: { contentHash: string; nonce: string },
): { hashValid: boolean; signatureValid: boolean | null } {
  const hash = sha256Hex(signedPayload(row, topic, candidate));
  const hashValid = hash === row.recordHash;
  if (!row.signature) return { hashValid, signatureValid: null };
  return { hashValid, signatureValid: hashValid && row.signerKeyId === signer.keyId && signer.verify(row.recordHash, row.signature) };
}
