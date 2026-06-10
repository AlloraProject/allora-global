import { and, desc, eq, lt, or } from "drizzle-orm";
import type { ActivityType } from "@allora-global/shared/domain";
import type { ActivityDto, Page } from "@allora-global/shared/contracts";
import type { DbExecutor } from "../platform/db/client";
import { activityEvents } from "../platform/db/schema";
import { uuidv7 } from "../platform/ids";
import { decodeCursor, encodeCursor } from "../platform/pagination";

export interface ActivityInput {
  userId: string | null;
  type: ActivityType;
  subjectType: string;
  subjectId: string;
  payload?: Record<string, unknown>;
  isSimulated?: boolean;
}

export async function recordActivity(db: DbExecutor, events: ActivityInput | ActivityInput[]): Promise<void> {
  const list = Array.isArray(events) ? events : [events];
  if (list.length === 0) return;
  await db.insert(activityEvents).values(
    list.map((e) => ({
      id: uuidv7(),
      userId: e.userId,
      type: e.type,
      subjectType: e.subjectType,
      subjectId: e.subjectId,
      payload: e.payload ?? {},
      isSimulated: e.isSimulated ?? false,
    })),
  );
}

export async function listActivity(db: DbExecutor, userId: string, cursor: string | undefined, limit: number): Promise<Page<ActivityDto>> {
  const after = decodeCursor(cursor);
  const rows = await db
    .select()
    .from(activityEvents)
    .where(
      and(
        eq(activityEvents.userId, userId),
        after
          ? or(lt(activityEvents.createdAt, after.createdAt), and(eq(activityEvents.createdAt, after.createdAt), lt(activityEvents.id, after.id)))
          : undefined,
      ),
    )
    .orderBy(desc(activityEvents.createdAt), desc(activityEvents.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return {
    items: page.map((r) => ({
      id: r.id,
      type: r.type,
      subjectType: r.subjectType,
      subjectId: r.subjectId,
      payload: r.payload,
      isSimulated: r.isSimulated,
      createdAt: r.createdAt.toISOString(),
    })),
    nextCursor: rows.length > limit && last ? encodeCursor(last.createdAt, last.id) : null,
  };
}
