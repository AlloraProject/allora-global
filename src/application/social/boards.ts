import { and, count, desc, eq, gte, ilike, isNotNull, or, sql, type SQL } from "drizzle-orm";
import type { LeaderboardKind, LeaderboardRowDto, PublicStatsDto, SearchResultDto } from "@allora-global/shared/contracts";
import type { DbExecutor } from "../../platform/db/client";
import { calls, groups, meetupRsvps, meetups, profiles, xpEvents } from "../../platform/db/schema";
import { listGroups } from "./groups";
import { listMeetups, upcomingCount } from "./meetups";
import { listPeople } from "./people";
import { cards, escapeLike } from "./persons";

const people = and(eq(profiles.isDemo, false), sql`${profiles.onboardedAt} is not null`);

export async function leaderboard(db: DbExecutor, viewerId: string | null, kind: LeaderboardKind, state: string | null, now: Date): Promise<LeaderboardRowDto[]> {
  const filters: SQL[] = [people!];
  if (state) filters.push(ilike(profiles.placeLabel, `%${escapeLike(state)}`));
  let rows: Array<{ id: string; value: number }>;
  if (kind === "foresight") {
    rows = await db
      .select({ id: profiles.userId, value: profiles.foresight })
      .from(profiles)
      .where(and(...filters, sql`exists (select 1 from ${calls} where ${calls.userId} = ${profiles.userId} and ${calls.resolvedAt} is not null)`))
      .orderBy(desc(profiles.foresight))
      .limit(50);
  } else if (kind === "xp") {
    rows = await db.select({ id: profiles.userId, value: profiles.xp }).from(profiles).where(and(...filters)).orderBy(desc(profiles.xp)).limit(50);
  } else if (kind === "weekly") {
    const value = sql<number>`coalesce(sum(${xpEvents.amount}), 0)::int`;
    rows = await db
      .select({ id: profiles.userId, value })
      .from(profiles)
      .innerJoin(xpEvents, and(eq(xpEvents.userId, profiles.userId), gte(xpEvents.createdAt, new Date(now.getTime() - 7 * 86_400_000))))
      .where(and(...filters))
      .groupBy(profiles.userId)
      .orderBy(desc(value))
      .limit(50);
  } else if (kind === "hosts") {
    const value = sql<number>`count(*)::int`;
    rows = await db
      .select({ id: profiles.userId, value })
      .from(profiles)
      .innerJoin(meetups, and(eq(meetups.hostId, profiles.userId), eq(meetups.happened, true)))
      .where(and(...filters))
      .groupBy(profiles.userId)
      .orderBy(desc(value))
      .limit(50);
  } else {
    const value = sql<number>`count(*)::int`;
    rows = await db
      .select({ id: profiles.userId, value })
      .from(profiles)
      .innerJoin(meetupRsvps, and(eq(meetupRsvps.userId, profiles.userId), eq(meetupRsvps.status, "going")))
      .innerJoin(meetups, and(eq(meetups.id, meetupRsvps.meetupId), eq(meetups.happened, true)))
      .where(and(...filters))
      .groupBy(profiles.userId)
      .orderBy(desc(value))
      .limit(50);
  }
  const byId = await cards(db, viewerId, rows.map((row) => row.id));
  return rows.filter((row) => byId.has(row.id)).map((row, index) => ({ rank: index + 1, person: byId.get(row.id)!, value: Number(row.value) }));
}

export async function search(db: DbExecutor, viewerId: string | null, q: string, now: Date): Promise<SearchResultDto> {
  const [found, groupsFound, meetupsFound] = await Promise.all([
    listPeople(db, viewerId, { q, limit: 6 }),
    listGroups(db, viewerId, { q, limit: 6 }, now),
    listMeetups(db, viewerId, { q, limit: 6, when: "upcoming" }, now),
  ]);
  return { people: found.items, groups: groupsFound.items, meetups: meetupsFound.items };
}

let statsCache: { at: number; stats: PublicStatsDto } | null = null;

export async function publicStats(db: DbExecutor, now: Date): Promise<PublicStatsDto> {
  if (statsCache && now.getTime() - statsCache.at < 30_000) return statsCache.stats;
  const n = (rows: Array<{ value: number }>) => Number(rows[0]?.value ?? 0);
  const [members, groupCount, callCount, resolved, happened, states] = await Promise.all([
    db.select({ value: count() }).from(profiles).where(people),
    db.select({ value: count() }).from(groups).where(eq(groups.visibility, "public")),
    db.select({ value: count() }).from(calls),
    db.select({ value: count() }).from(meetups).where(isNotNull(meetups.happened)),
    db.select({ value: count() }).from(meetups).where(eq(meetups.happened, true)),
    db.select({ value: sql<number>`count(distinct ${meetups.state})::int` }).from(meetups).where(or(isNotNull(meetups.state))),
  ]);
  const stats: PublicStatsDto = {
    members: n(members),
    groups: n(groupCount),
    upcomingMeetups: await upcomingCount(db, now),
    happenedMeetups: n(happened),
    callsMade: n(callCount),
    happenedRate: n(resolved) > 0 ? n(happened) / n(resolved) : null,
    states: n(states),
  };
  statsCache = { at: now.getTime(), stats };
  return stats;
}
