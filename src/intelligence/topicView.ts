import { desc, eq, sql } from "drizzle-orm";
import type { TopicDto } from "@allora-global/shared/contracts";
import { brier, logLoss, regretWeights, reliabilityBins } from "@allora-global/shared/synthesis";
import { ASSETS, formatUnits } from "@allora-global/shared/domain";
import type { AppDeps } from "../platform/context";
import { inferenceRecords, topicFunding, topicScores } from "../platform/db/schema";
import { alloraParams } from "./runtime";
import { getFormationTopic, loadWorkers } from "./topic";

export type ScoreScope = "all" | "participant" | "simulated";

/**
 * Topics registered before matching moved to real places describe their place input in the old
 * words. The stored spec (and the hash that covers it) is left untouched; this is what the
 * forecasters are actually given today.
 */
const PLACE_CONTEXT_LINES: Record<string, string> = {
  "coarse zone and its density quartile, venue kind": "city-level place and its local density, kind of setting",
};

/** Public, aggregate view of the formation topic: spec, worker state, and out-of-sample scoreboard. */
export async function topicDto(deps: AppDeps, scope: ScoreScope): Promise<TopicDto> {
  const db = deps.db;
  const topic = await getFormationTopic(db);
  const { inferers, forecasters } = await loadWorkers(db, topic.id);
  const ordered = [...inferers, ...forecasters];
  const weights = regretWeights(
    ordered.map((w) => w.regret),
    alloraParams(topic),
  );
  const total = weights.reduce((a, b) => a + b, 0);

  const rows = await db
    .select({
      candidateId: topicScores.candidateId,
      outcome: topicScores.outcome,
      isSimulated: topicScores.isSimulated,
      createdAt: topicScores.createdAt,
      value: inferenceRecords.value,
      naive: inferenceRecords.naiveValue,
      equal: inferenceRecords.equalValue,
      contextPool: inferenceRecords.contextPoolValue,
      inferers: inferenceRecords.inferers,
    })
    .from(topicScores)
    .innerJoin(inferenceRecords, eq(inferenceRecords.id, topicScores.inferenceRecordId))
    .where(eq(topicScores.topicId, topic.id))
    .orderBy(desc(topicScores.createdAt))
    .limit(2000);
  const scoped = rows.filter((r) => (scope === "all" ? true : scope === "simulated" ? r.isSimulated : !r.isSimulated));

  const method = (key: string, label: string, pick: (r: (typeof scoped)[number]) => number | null) => {
    const pairs = scoped.map((r) => ({ p: pick(r), y: r.outcome })).filter((x): x is { p: number; y: number } => x.p !== null);
    return {
      key,
      label,
      n: pairs.length,
      brier: pairs.length ? pairs.reduce((a, x) => a + brier(x.p, x.y), 0) / pairs.length : null,
      logLoss: pairs.length ? pairs.reduce((a, x) => a + logLoss(x.p, x.y), 0) / pairs.length : null,
    };
  };
  const workerMethods = inferers.map((w) =>
    method(`worker:${w.key}`, w.name, (r) => r.inferers.find((i) => i.key === w.key)?.value ?? null),
  );

  const funding = await db
    .select({ mode: topicFunding.executionMode, total: sql<string>`coalesce(sum(${topicFunding.amount}), 0)::text`, n: sql<number>`count(*)` })
    .from(topicFunding)
    .where(eq(topicFunding.topicId, topic.id))
    .groupBy(topicFunding.executionMode);
  const sumFor = (live: boolean) =>
    funding.filter((f) => (live ? f.mode !== "simulation" : f.mode === "simulation")).reduce((a, f) => a + BigInt(f.total), 0n);

  const provider = deps.inference.describe();
  return {
    id: topic.id,
    key: topic.key,
    version: topic.version,
    name: topic.name.replace(/\s*\(Meridian pilot\)$/, ""),
    target: topic.target,
    unit: topic.unit,
    loss: topic.loss,
    truthLagRule: topic.truthLagRule,
    contextSchema: topic.contextSchema.map((line) => PLACE_CONTEXT_LINES[line] ?? line),
    prohibitedInputs: topic.prohibitedInputs,
    evidenceRule: topic.evidenceRule,
    decisionUse: topic.decisionUse,
    params: topic.params,
    contentHash: topic.contentHash,
    provider: { kind: deps.inference.kind, network: provider.network, alloraTopicId: provider.alloraTopicId, description: provider.description },
    signingKey: { keyId: deps.signer.keyId, publicKeyBase64: deps.signer.publicKeyBase64, algorithm: "Ed25519" },
    resolvedCount: topic.resolvedCount,
    networkLoss: topic.networkLogLossEma === null ? null : Math.exp(topic.networkLogLossEma),
    workers: ordered.map((w, idx) => ({
      key: w.key,
      name: w.name,
      kind: w.kind,
      specialization: w.specialization,
      description: w.description,
      modelVersion: w.modelVersion,
      regret: w.regret,
      naiveRegret: w.naiveRegret,
      meanLoss: w.meanLoss,
      scoredCount: w.scoredCount,
      lastScore: w.lastScore,
      nextWeight: total > 0 ? (weights[idx] as number) / total : 0,
    })),
    scoreboard: {
      scope,
      methods: [
        method("network", "Network inference (Allora synthesis)", (r) => r.value),
        method("naive", "Naive network (no forecasters)", (r) => r.naive),
        method("equal", "Equal-weight ensemble", (r) => r.equal),
        method("context_pool", "Context-aware pool (paper Eqs. 5.3-5.8)", (r) => r.contextPool),
        ...workerMethods,
      ],
      calibration: reliabilityBins(
        scoped.filter((r) => r.value !== null).map((r) => ({ probability: r.value as number, outcome: r.outcome })),
        5,
      ),
      recent: scoped.slice(0, 20).map((r) => ({
        candidateId: r.candidateId,
        outcome: r.outcome,
        network: r.value ?? Number.NaN,
        naive: r.naive ?? Number.NaN,
        equal: r.equal ?? Number.NaN,
        contextPool: r.contextPool ?? Number.NaN,
        isSimulated: r.isSimulated,
        createdAt: r.createdAt.toISOString(),
      })),
    },
    funding: {
      simulatedAllo: formatUnits(sumFor(false), ASSETS.ALLO.decimals, 4),
      liveAllo: formatUnits(sumFor(true), ASSETS.ALLO.decimals, 4),
      records: funding.reduce((a, f) => a + Number(f.n), 0),
    },
  };
}
