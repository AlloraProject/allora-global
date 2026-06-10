import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { ASSETS, parseUnits } from "@allora-global/shared/domain";
import type { CreateIntentInput, IntentDto } from "@allora-global/shared/contracts";
import type { DbExecutor } from "../platform/db/client";
import { candidateSlots, candidates, intents, participantRoles, templates, zones } from "../platform/db/schema";
import { errors } from "../platform/errors";
import { uuidv7 } from "../platform/ids";
import { DAY } from "../platform/clock";
import { recordActivity } from "../application/activity";
import { loadTerritory } from "../application/territory";

type IntentRow = typeof intents.$inferSelect;

export function toIntentDto(row: IntentRow, zoneName: string, candidateCount: number): IntentDto {
  return {
    id: row.id,
    mode: row.mode,
    rolesOffered: row.rolesOffered,
    templateInterests: row.templateInterests,
    windowStart: row.windowStart.toISOString(),
    windowEnd: row.windowEnd.toISOString(),
    zoneId: row.zoneId,
    zoneName,
    radiusKm: row.radiusKm,
    budget: row.budgetAsset && row.budgetAmount !== null ? { asset: row.budgetAsset, amount: row.budgetAmount } : null,
    maxGroupSize: row.maxGroupSize,
    note: row.note,
    parsedBy: row.parsedBy,
    status: row.status,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    candidateCount,
  };
}

export async function createIntent(db: DbExecutor, userId: string, input: CreateIntentInput, now: Date): Promise<IntentRow> {
  const start = new Date(input.windowStart);
  const end = new Date(input.windowEnd);
  if (end.getTime() <= now.getTime()) throw errors.validation("The availability window has already ended", { field: "windowEnd" });
  if (start.getTime() > now.getTime() + 30 * DAY) throw errors.validation("Intents can look at most 30 days ahead", { field: "windowStart" });

  const { territory } = await loadTerritory(db);
  const [zone] = await db.select().from(zones).where(and(eq(zones.id, input.zoneId), eq(zones.territoryId, territory.id))).limit(1);
  if (!zone) throw errors.validation("Unknown zone", { field: "zoneId" });

  const declared = await db.select({ slug: participantRoles.roleSlug }).from(participantRoles).where(eq(participantRoles.userId, userId));
  const declaredSet = new Set(declared.map((d) => d.slug));
  const undeclared = input.rolesOffered.filter((r) => !declaredSet.has(r));
  if (undeclared.length > 0) {
    throw errors.validation("Add these roles to your profile before offering them", { roles: undeclared });
  }
  if (input.templateInterests.length > 0) {
    const found = await db
      .select({ slug: templates.slug })
      .from(templates)
      .where(and(inArray(templates.slug, input.templateInterests), eq(templates.status, "active")));
    if (new Set(found.map((f) => f.slug)).size !== new Set(input.templateInterests).size) {
      throw errors.validation("Unknown guild template in interests", { field: "templateInterests" });
    }
  }

  let budgetAmount: string | null = null;
  if (input.budget) {
    try {
      budgetAmount = parseUnits(input.budget.amount, ASSETS[input.budget.asset].decimals).toString();
    } catch (error) {
      throw errors.validation((error as Error).message, { field: "budget" });
    }
  }

  const [row] = await db
    .insert(intents)
    .values({
      id: uuidv7(),
      userId,
      territoryId: territory.id,
      mode: input.mode,
      rolesOffered: [...new Set(input.rolesOffered)],
      templateInterests: [...new Set(input.templateInterests)],
      windowStart: start < now ? now : start,
      windowEnd: end,
      zoneId: zone.id,
      radiusKm: input.radiusKm,
      budgetAsset: input.budget?.asset ?? null,
      budgetAmount,
      maxGroupSize: input.maxGroupSize,
      note: input.note,
      parsedBy: input.parsedBy,
      status: "active",
      expiresAt: end,
    })
    .returning();
  await recordActivity(db, { userId, type: "intent.created", subjectType: "intent", subjectId: row!.id, payload: { mode: input.mode } });
  return row!;
}

export async function listIntents(db: DbExecutor, userId: string): Promise<IntentDto[]> {
  const rows = await db
    .select({ intent: intents, zoneName: zones.name })
    .from(intents)
    .innerJoin(zones, eq(zones.id, intents.zoneId))
    .where(eq(intents.userId, userId))
    .orderBy(desc(intents.createdAt))
    .limit(100);
  if (rows.length === 0) return [];
  const counts = await db
    .select({ intentId: candidates.originIntentId, n: sql<number>`count(*)` })
    .from(candidates)
    .where(inArray(candidates.originIntentId, rows.map((r) => r.intent.id)))
    .groupBy(candidates.originIntentId);
  const countMap = new Map(counts.map((c) => [c.intentId, Number(c.n)]));
  return rows.map((r) => toIntentDto(r.intent, r.zoneName, countMap.get(r.intent.id) ?? 0));
}

export async function getOwnIntent(db: DbExecutor, userId: string, intentId: string): Promise<IntentRow> {
  const [row] = await db.select().from(intents).where(and(eq(intents.id, intentId), eq(intents.userId, userId))).limit(1);
  if (!row) throw errors.notFound("Intent");
  return row;
}

export async function withdrawIntent(db: DbExecutor, userId: string, intentId: string, now: Date): Promise<void> {
  const row = await getOwnIntent(db, userId, intentId);
  if (row.status !== "active") throw errors.conflict("INTENT_NOT_ACTIVE", "Only active intents can be withdrawn");
  await db.update(intents).set({ status: "withdrawn", updatedAt: now }).where(eq(intents.id, intentId));
  // Withdrawing an intent also withdraws not-yet-answered invitations generated from it.
  const pendingSlots = await db
    .select({ id: candidateSlots.id })
    .from(candidateSlots)
    .innerJoin(candidates, eq(candidates.id, candidateSlots.candidateId))
    .where(and(eq(candidateSlots.userId, userId), eq(candidates.originIntentId, intentId), inArray(candidateSlots.status, ["proposed", "invited"])));
  if (pendingSlots.length > 0) {
    await db
      .update(candidateSlots)
      .set({ status: "withdrawn", respondedAt: now, responseSource: "participant" })
      .where(inArray(candidateSlots.id, pendingSlots.map((s) => s.id)));
  }
  await recordActivity(db, { userId, type: "intent.withdrawn", subjectType: "intent", subjectId: intentId });
}

export async function expireIntents(db: DbExecutor, now: Date): Promise<number> {
  const expired = await db
    .update(intents)
    .set({ status: "expired", updatedAt: now })
    .where(and(eq(intents.status, "active"), lt(intents.expiresAt, now)))
    .returning({ id: intents.id });
  return expired.length;
}
