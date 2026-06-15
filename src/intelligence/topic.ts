import { and, desc, eq, inArray } from "drizzle-orm";
import type { DbExecutor } from "../platform/db/client";
import { topicWorkers, topics, workerContextStats } from "../platform/db/schema";
import { errors } from "../platform/errors";

export const FORMATION_TOPIC_KEY = "formation-quorum";

export type TopicRow = typeof topics.$inferSelect;
export type WorkerRow = typeof topicWorkers.$inferSelect;

export async function getFormationTopic(db: DbExecutor): Promise<TopicRow> {
  const [topic] = await db.select().from(topics).where(eq(topics.key, FORMATION_TOPIC_KEY)).orderBy(desc(topics.version)).limit(1);
  if (!topic) throw errors.notFound("Formation topic (run the seed)");
  return topic;
}

export async function loadWorkers(db: DbExecutor, topicId: string): Promise<{ inferers: WorkerRow[]; forecasters: WorkerRow[] }> {
  const rows = await db
    .select()
    .from(topicWorkers)
    .where(and(eq(topicWorkers.topicId, topicId), eq(topicWorkers.active, true)));
  return {
    inferers: rows.filter((r) => r.kind === "inferer"),
    forecasters: rows.filter((r) => r.kind === "forecaster"),
  };
}

export async function loadContextStats(db: DbExecutor, workerIds: string[], contextKeys: string[]) {
  if (workerIds.length === 0 || contextKeys.length === 0) return [];
  return db
    .select()
    .from(workerContextStats)
    .where(and(inArray(workerContextStats.workerId, workerIds), inArray(workerContextStats.contextKey, contextKeys)));
}
