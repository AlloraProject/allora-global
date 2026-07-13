/**
 * Reputer step for the formation topic: once an outcome is final, score every inference against
 * it, update regrets (Allora whitepaper Eq. 15), per-context worker losses for the forecasters, and
 * the online-learned worker parameters. This is the feedback half of the intelligence loop.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { brier, performanceScores, positiveLoss, rewardFractions, updateRegret } from "@allora-global/shared/synthesis";
import type { DbExecutor } from "../platform/db/client";
import { inferenceRecords, topicScores, topicWorkers, topics, workerContextStats } from "../platform/db/schema";
import { uuidv7 } from "../platform/ids";
import type { FormationFeatures, WorkerInput } from "./features";
import { alloraParams } from "./runtime";
import type { TopicRow } from "./topic";
import { FORECASTERS, INFERERS } from "./workers";

type RecordRow = typeof inferenceRecords.$inferSelect;
const CONTEXT_ALPHA = 0.2;
const SCORE_WINDOW = 10;

function emaLoss(previous: number | null, loss: number, n: number): number {
  if (previous === null) return loss;
  const alpha = Math.max(0.1, 1 / (n + 1));
  return alpha * loss + (1 - alpha) * previous;
}

function restoreInput(record: RecordRow): WorkerInput {
  // Learned workers only read the flat feature vector; structural workers do not learn.
  return { features: record.featureSnapshot as unknown as FormationFeatures, structure: [] };
}

export interface ScoreSummary {
  networkLoss: number;
  naiveLoss: number;
  equalLoss: number;
  contextPoolLoss: number;
}

export async function scoreInference(
  db: DbExecutor,
  topic: TopicRow,
  record: RecordRow,
  outcome: number,
  isSimulated: boolean,
): Promise<ScoreSummary | null> {
  if (record.status !== "complete" || record.value === null) return null;
  const [existing] = await db.select({ id: topicScores.id }).from(topicScores).where(eq(topicScores.inferenceRecordId, record.id)).limit(1);
  if (existing) return null;

  const loss = (p: number | null) => (p === null ? Number.NaN : positiveLoss(brier(p, outcome)));
  const networkLoss = loss(record.value);
  const naiveLoss = record.naiveValue === null ? networkLoss : loss(record.naiveValue);
  const equalLoss = record.equalValue === null ? networkLoss : loss(record.equalValue);
  const contextPoolLoss = record.contextPoolValue === null ? Number.NaN : loss(record.contextPoolValue);
  const infererLosses = Object.fromEntries(record.inferers.map((i) => [i.key, loss(i.value)]));
  const forecasterLosses = Object.fromEntries(record.forecasters.map((f) => [f.key, loss(f.value)]));
  const mapLosses = (values: Record<string, number>) => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, loss(v)]));
  const scores = performanceScores({
    networkLoss,
    naiveLoss,
    oneOutInfererLosses: mapLosses(record.secondary.oneOutInferers),
    oneOutForecasterLosses: mapLosses(record.secondary.oneOutForecasters),
    oneInForecasterLosses: mapLosses(record.secondary.oneInForecasters),
  });

  const summary = { networkLoss, naiveLoss, equalLoss, contextPoolLoss };
  const regretsAfter: Record<string, number> = {};
  let fractions = { inferers: {} as Record<string, number>, forecasters: {} as Record<string, number> };

  if (record.provider === "simulated_runtime") {
    const params = alloraParams(topic);
    const input = restoreInput(record);
    const workers = await db.select().from(topicWorkers).where(eq(topicWorkers.topicId, topic.id));
    const meanLossBefore: Record<string, number | null> = Object.fromEntries(workers.map((w) => [w.key, w.meanLoss]));
    const inferenceValues = Object.fromEntries(record.inferers.map((i) => [i.key, i.value]));
    const contextKeys = FORECASTERS.map((f) => f.contextKey(input.features)).filter((k): k is string => k !== null);

    for (const worker of workers) {
      const isInferer = worker.kind === "inferer";
      const workerLoss = isInferer ? infererLosses[worker.key] : forecasterLosses[worker.key];
      if (workerLoss === undefined || Number.isNaN(workerLoss)) continue;
      const score = isInferer ? scores.inferers[worker.key] : scores.forecasters[worker.key];
      const regret = updateRegret(worker.regret, networkLoss, workerLoss, params.alphaRegret);
      const naiveRegret = isInferer ? updateRegret(worker.naiveRegret, naiveLoss, workerLoss, params.alphaRegret) : worker.naiveRegret;
      let nextParams = worker.params;
      if (isInferer) {
        const model = INFERERS.find((m) => m.key === worker.key);
        if (model) nextParams = model.learn(input, outcome, { ...model.initialParams, ...worker.params });
      } else {
        const model = FORECASTERS.find((m) => m.key === worker.key);
        if (model) {
          nextParams = model.learn(
            { input, inferences: inferenceValues, meanLoss: meanLossBefore, contextStats: {} },
            infererLosses,
            { ...model.initialParams, ...worker.params },
          );
        }
      }
      regretsAfter[worker.key] = regret;
      await db
        .update(topicWorkers)
        .set({
          regret,
          naiveRegret,
          meanLoss: emaLoss(worker.meanLoss, workerLoss, worker.scoredCount),
          scoredCount: worker.scoredCount + 1,
          lastScore: score ?? null,
          recentScores: score === undefined ? worker.recentScores : [...worker.recentScores, score].slice(-SCORE_WINDOW),
          params: nextParams,
          updatedAt: new Date(),
        })
        .where(eq(topicWorkers.id, worker.id));

      if (isInferer && contextKeys.length > 0) {
        for (const contextKey of contextKeys) {
          await db
            .insert(workerContextStats)
            .values({ workerId: worker.id, contextKey, n: 1, lossEma: workerLoss })
            .onConflictDoUpdate({
              target: [workerContextStats.workerId, workerContextStats.contextKey],
              set: {
                n: sql`${workerContextStats.n} + 1`,
                lossEma: sql`${CONTEXT_ALPHA}::double precision * ${workerLoss}::double precision + ${1 - CONTEXT_ALPHA}::double precision * ${workerContextStats.lossEma}`,
              },
            });
        }
      }
    }

    const history = (kind: "inferer" | "forecaster", current: Record<string, number>) => [
      ...workers.filter((w) => w.kind === kind).flatMap((w) => w.recentScores),
      ...Object.values(current),
    ];
    fractions = {
      inferers: rewardFractions(scores.inferers, history("inferer", scores.inferers), params),
      forecasters: rewardFractions(scores.forecasters, history("forecaster", scores.forecasters), params),
    };

    const logLoss = Math.log(networkLoss);
    await db
      .update(topics)
      .set({
        networkLogLossEma:
          topic.networkLogLossEma === null ? logLoss : params.alphaRegret * logLoss + (1 - params.alphaRegret) * topic.networkLogLossEma,
        resolvedCount: sql`${topics.resolvedCount} + 1`,
      })
      .where(eq(topics.id, topic.id));
  } else {
    await db.update(topics).set({ resolvedCount: sql`${topics.resolvedCount} + 1` }).where(eq(topics.id, topic.id));
  }

  await db.insert(topicScores).values({
    id: uuidv7(),
    topicId: topic.id,
    inferenceRecordId: record.id,
    candidateId: record.candidateId,
    outcome,
    losses: {
      network: networkLoss,
      naive: naiveLoss,
      equal: equalLoss,
      contextPool: Number.isNaN(contextPoolLoss) ? networkLoss : contextPoolLoss,
      inferers: infererLosses,
      forecasters: forecasterLosses,
    },
    performanceScores: scores,
    rewardFractions: fractions,
    regretsAfter,
    isSimulated,
  });
  return summary;
}

/** Records still awaiting a score for the given candidates (used by the outcome finalizer). */
export async function unscoredRecords(db: DbExecutor, candidateIds: string[]) {
  if (candidateIds.length === 0) return [];
  return db
    .select()
    .from(inferenceRecords)
    .where(and(inArray(inferenceRecords.candidateId, candidateIds), eq(inferenceRecords.status, "complete")));
}
