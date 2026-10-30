import { and, asc, count, desc, eq, gt, gte, ilike, inArray, isNotNull, isNull, lt, lte, or, sql, type SQL } from "drizzle-orm";
import type { CreateMeetupInput, MeetupCardDto, MeetupDetailDto, MyCallDto, RsvpStatus } from "@allora-global/shared/contracts";
import type { GuildMode } from "@allora-global/shared/domain";
import { GUILD_MODES } from "@allora-global/shared/domain";
import { brier, callPoints, coverFor, COVERS, forecastMeetup, imageSrc, isInterest, type WorkerKey, type WorkerScore } from "@allora-global/shared/social";
import type { AppDeps } from "../../platform/context";
import type { DbExecutor } from "../../platform/db/client";
import { calls, discussions, follows, groupMembers, groups, media, meetupRsvps, meetups, profiles } from "../../platform/db/schema";
import { errors } from "../../platform/errors";
import { uuidv7 } from "../../platform/ids";
import { recordActivity } from "../activity";
import { escapeLike, fallbackMini, minis, privacyOf } from "./persons";
import { awardXp, checkBadges, notify, notifyMany } from "./progress";

const HOUR = 3_600_000;
type MeetupRow = typeof meetups.$inferSelect;

let inputsCache: { at: number; scores: Partial<Record<WorkerKey, WorkerScore>>; baseRates: Record<GuildMode, number> } | null = null;

/** Worker losses and per-mode base rates from meetups that already resolved. */
async function forecastInputs(db: DbExecutor, now: Date) {
  if (inputsCache && now.getTime() - inputsCache.at < 60_000) return inputsCache;
  const rows = await db
    .select({ mode: meetups.mode, forecast: meetups.forecast, happened: meetups.happened })
    .from(meetups)
    .where(isNotNull(meetups.happened))
    .orderBy(desc(meetups.resolvedAt))
    .limit(400);
  const scores: Partial<Record<WorkerKey, WorkerScore>> = {};
  const tallies = new Map<GuildMode, { happened: number; total: number }>();
  for (const row of rows) {
    const happened = row.happened === true;
    for (const worker of row.forecast) {
      const score = (scores[worker.key] ??= { loss: 0, count: 0 });
      score.loss += brier(worker.probability, happened);
      score.count += 1;
    }
    const tally = tallies.get(row.mode) ?? { happened: 0, total: 0 };
    tally.total += 1;
    if (happened) tally.happened += 1;
    tallies.set(row.mode, tally);
  }
  const baseRates = Object.fromEntries(
    GUILD_MODES.map((mode) => {
      const tally = tallies.get(mode) ?? { happened: 0, total: 0 };
      return [mode, (tally.happened + 0.62 * 5) / (tally.total + 5)];
    }),
  ) as Record<GuildMode, number>;
  inputsCache = { at: now.getTime(), scores, baseRates };
  return inputsCache;
}

async function recount(db: DbExecutor, meetupId: string) {
  const rows = await db
    .select({ status: meetupRsvps.status, value: count() })
    .from(meetupRsvps)
    .where(eq(meetupRsvps.meetupId, meetupId))
    .groupBy(meetupRsvps.status);
  const by = new Map(rows.map((row) => [row.status, Number(row.value)]));
  return { going: by.get("going") ?? 0, maybe: by.get("maybe") ?? 0 };
}

export async function refreshForecast(db: DbExecutor, meetupId: string, now: Date): Promise<void> {
  const [row] = await db.select().from(meetups).where(eq(meetups.id, meetupId)).limit(1);
  if (!row || row.status !== "open") return;
  const tally = await recount(db, meetupId);
  const callRows = await db.select({ probability: calls.probability }).from(calls).where(eq(calls.meetupId, meetupId));
  const [history] = await db
    .select({ hosted: count(), happened: sql<number>`count(*) filter (where ${meetups.happened})::int` })
    .from(meetups)
    .where(and(eq(meetups.hostId, row.hostId), isNotNull(meetups.happened), sql`${meetups.id} <> ${row.id}`));
  const { scores, baseRates } = await forecastInputs(db, now);
  const forecast = forecastMeetup(
    {
      going: tally.going,
      maybe: tally.maybe,
      minGoing: row.minGoing,
      capacity: row.capacity,
      hoursOpen: Math.max(0, (now.getTime() - row.createdAt.getTime()) / HOUR),
      hoursLeft: (row.rsvpDeadline.getTime() - now.getTime()) / HOUR,
      hostHosted: Number(history?.hosted ?? 0),
      hostHappened: Number(history?.happened ?? 0),
      baseRate: baseRates[row.mode],
      calls: callRows.map((call) => call.probability),
    },
    scores,
  );
  await db
    .update(meetups)
    .set({
      goingCount: tally.going,
      maybeCount: tally.maybe,
      callCount: callRows.length,
      chance: forecast.probability,
      chanceLow: forecast.low,
      chanceHigh: forecast.high,
      forecast: forecast.workers,
      forecastAt: now,
    })
    .where(eq(meetups.id, meetupId));
}

function coverOf(row: Pick<MeetupRow, "coverKey" | "interests" | "mode">): string {
  return imageSrc(row.coverKey) ?? COVERS[coverFor(row.interests, row.mode)];
}

async function toCards(db: DbExecutor, viewerId: string | null, rows: MeetupRow[]): Promise<MeetupCardDto[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const groupIds = [...new Set(rows.map((row) => row.groupId).filter((id): id is string => Boolean(id)))];
  const groupRows = groupIds.length > 0 ? await db.select({ id: groups.id, slug: groups.slug, name: groups.name }).from(groups).where(inArray(groups.id, groupIds)) : [];
  const groupBy = new Map(groupRows.map((row) => [row.id, { slug: row.slug, name: row.name }]));
  const mine = viewerId
    ? await db
        .select({ meetupId: meetupRsvps.meetupId, status: meetupRsvps.status })
        .from(meetupRsvps)
        .where(and(eq(meetupRsvps.userId, viewerId), inArray(meetupRsvps.meetupId, ids)))
    : [];
  const myRsvp = new Map(mine.map((row) => [row.meetupId, row.status]));
  const myCalls = viewerId
    ? await db
        .select({ meetupId: calls.meetupId, probability: calls.probability })
        .from(calls)
        .where(and(eq(calls.userId, viewerId), inArray(calls.meetupId, ids)))
    : [];
  const myCall = new Map(myCalls.map((row) => [row.meetupId, row.probability]));
  const ranked = db
    .select({
      meetupId: meetupRsvps.meetupId,
      userId: meetupRsvps.userId,
      rank: sql<number>`row_number() over (partition by ${meetupRsvps.meetupId} order by ${meetupRsvps.createdAt})`.as("rank"),
    })
    .from(meetupRsvps)
    .where(and(inArray(meetupRsvps.meetupId, ids), eq(meetupRsvps.status, "going")))
    .as("ranked");
  const going = await db.select({ meetupId: ranked.meetupId, userId: ranked.userId }).from(ranked).where(lte(ranked.rank, 6));
  const people = await minis(db, [...rows.map((row) => row.hostId), ...going.map((row) => row.userId)]);
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    mode: row.mode,
    interests: row.interests,
    cover: coverOf(row),
    host: people.get(row.hostId) ?? fallbackMini(row.hostId),
    group: row.groupId ? (groupBy.get(row.groupId) ?? null) : null,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    rsvpDeadline: row.rsvpDeadline.toISOString(),
    placeLabel: row.placeLabel,
    city: row.city,
    state: row.state,
    online: Boolean(row.onlineUrl),
    capacity: row.capacity,
    minGoing: row.minGoing,
    going: row.goingCount,
    maybe: row.maybeCount,
    status: row.status,
    happened: row.happened,
    chance: row.chance,
    chanceLow: row.chanceLow,
    chanceHigh: row.chanceHigh,
    calls: row.callCount,
    myRsvp: (myRsvp.get(row.id) as RsvpStatus | undefined) ?? null,
    myCall: myCall.get(row.id) ?? null,
    attendees: going
      .filter((entry) => entry.meetupId === row.id)
      .slice(0, 6)
      .map((entry) => people.get(entry.userId) ?? fallbackMini(entry.userId)),
    isShowcase: row.isShowcase,
  }));
}

function visibleTo(viewerId: string | null): SQL {
  const publicGroup = sql`exists (select 1 from ${groups} where ${groups.id} = ${meetups.groupId} and ${groups.visibility} = 'public')`;
  if (!viewerId) return or(isNull(meetups.groupId), publicGroup)!;
  return or(
    isNull(meetups.groupId),
    publicGroup,
    sql`exists (select 1 from ${groupMembers} where ${groupMembers.groupId} = ${meetups.groupId} and ${groupMembers.userId} = ${viewerId} and ${groupMembers.status} = 'active')`,
  )!;
}

export interface MeetupQuery {
  q?: string;
  mode?: string;
  interest?: string;
  state?: string;
  group?: string;
  host?: string;
  when?: "upcoming" | "past" | "week" | "callable";
  mine?: "hosting" | "going" | "calls";
  sort?: "soon" | "likely" | "close" | "new";
  page?: number;
  limit?: number;
}

export async function listMeetups(db: DbExecutor, viewerId: string | null, query: MeetupQuery, now: Date): Promise<{ items: MeetupCardDto[]; page: number; hasMore: boolean }> {
  const limit = Math.min(48, Math.max(1, query.limit ?? 18));
  const page = Math.max(1, query.page ?? 1);
  const filters: SQL[] = [visibleTo(viewerId)];
  const when = query.when ?? "upcoming";
  if (when === "upcoming") filters.push(gt(meetups.endsAt, now), sql`${meetups.status} in ('open', 'happening')`);
  else if (when === "past") filters.push(or(lte(meetups.endsAt, now), sql`${meetups.status} in ('not_enough', 'cancelled', 'completed')`)!);
  else if (when === "week") filters.push(gt(meetups.startsAt, now), lt(meetups.startsAt, new Date(now.getTime() + 7 * 24 * HOUR)), sql`${meetups.status} in ('open', 'happening')`);
  else if (when === "callable") filters.push(eq(meetups.status, "open"), gt(meetups.rsvpDeadline, now));
  if (query.q) {
    const like = `%${escapeLike(query.q.trim())}%`;
    filters.push(or(ilike(meetups.title, like), ilike(meetups.placeLabel, like), ilike(meetups.city, like), ilike(meetups.description, like))!);
  }
  if (query.mode) filters.push(eq(meetups.mode, query.mode as GuildMode));
  if (query.interest) filters.push(sql`${meetups.interests} @> array[${query.interest}]::text[]`);
  if (query.state) filters.push(eq(meetups.state, query.state));
  if (query.group) filters.push(sql`${meetups.groupId} = (select ${groups.id} from ${groups} where ${groups.slug} = ${query.group})`);
  if (query.host) filters.push(sql`${meetups.hostId} = (select ${profiles.userId} from ${profiles} where ${profiles.handle} = ${query.host})`);
  if (query.mine && viewerId) {
    if (query.mine === "hosting") filters.push(eq(meetups.hostId, viewerId));
    if (query.mine === "going") {
      filters.push(sql`exists (select 1 from ${meetupRsvps} where ${meetupRsvps.meetupId} = ${meetups.id} and ${meetupRsvps.userId} = ${viewerId} and ${meetupRsvps.status} in ('going', 'maybe'))`);
    }
    if (query.mine === "calls") filters.push(sql`exists (select 1 from ${calls} where ${calls.meetupId} = ${meetups.id} and ${calls.userId} = ${viewerId})`);
  }
  const sort = query.sort ?? (when === "past" ? "new" : when === "callable" ? "soon" : "soon");
  const order =
    sort === "likely"
      ? [desc(meetups.chance), asc(meetups.startsAt)]
      : sort === "close"
        ? [sql`greatest(${meetups.minGoing} - ${meetups.goingCount}, 0) asc`, asc(meetups.rsvpDeadline)]
        : sort === "new"
          ? [desc(meetups.createdAt)]
          : when === "callable"
            ? [asc(meetups.rsvpDeadline)]
            : when === "past"
              ? [desc(meetups.startsAt)]
              : [asc(meetups.startsAt)];
  const rows = await db
    .select()
    .from(meetups)
    .where(and(...filters))
    .orderBy(...order)
    .limit(limit + 1)
    .offset((page - 1) * limit);
  return { items: await toCards(db, viewerId, rows.slice(0, limit)), page, hasMore: rows.length > limit };
}

async function getRow(db: DbExecutor, id: string): Promise<MeetupRow> {
  const [row] = await db.select().from(meetups).where(eq(meetups.id, id)).limit(1);
  if (!row) throw errors.notFound("Meetup");
  return row;
}

async function assertVisible(db: DbExecutor, row: MeetupRow, viewerId: string | null): Promise<void> {
  if (!row.groupId) return;
  const [group] = await db.select({ visibility: groups.visibility }).from(groups).where(eq(groups.id, row.groupId)).limit(1);
  if (!group || group.visibility === "public") return;
  if (viewerId) {
    const [member] = await db
      .select({ status: groupMembers.status })
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, row.groupId), eq(groupMembers.userId, viewerId)))
      .limit(1);
    if (member?.status === "active") return;
  }
  throw errors.notFound("Meetup");
}

export async function meetupDetail(db: DbExecutor, viewerId: string | null, id: string, now: Date): Promise<MeetupDetailDto> {
  const row = await getRow(db, id);
  await assertVisible(db, row, viewerId);
  const [summary] = await toCards(db, viewerId, [row]);
  const isHost = viewerId === row.hostId;
  const insider = isHost || (summary!.myRsvp === "going" && row.status !== "cancelled");
  const rsvpRows = await db
    .select({ userId: meetupRsvps.userId, status: meetupRsvps.status })
    .from(meetupRsvps)
    .where(and(eq(meetupRsvps.meetupId, id), inArray(meetupRsvps.status, ["going", "maybe"])))
    .orderBy(meetupRsvps.createdAt)
    .limit(200);
  const callRows = await db.select().from(calls).where(eq(calls.meetupId, id)).orderBy(desc(calls.updatedAt));
  const callerProfiles = callRows.length
    ? await db
        .select({ userId: profiles.userId, privacy: profiles.privacy })
        .from(profiles)
        .where(
          inArray(
            profiles.userId,
            callRows.map((call) => call.userId),
          ),
        )
    : [];
  const showsCalls = new Set(callerProfiles.filter((p) => privacyOf(p).showCalls).map((p) => p.userId));
  const people = await minis(db, [...rsvpRows.map((r) => r.userId), ...callRows.slice(0, 12).map((c) => c.userId)]);
  const histogram = Array.from({ length: 10 }, () => 0);
  for (const call of callRows) histogram[Math.min(9, Math.floor(call.probability * 10))]! += 1;
  const mean = callRows.length ? callRows.reduce((sum, call) => sum + call.probability, 0) / callRows.length : null;
  const mineCall = viewerId ? callRows.find((call) => call.userId === viewerId) : undefined;
  const [discussion] = await db.select({ id: discussions.id }).from(discussions).where(eq(discussions.meetupId, id)).orderBy(discussions.createdAt).limit(1);
  const open = row.status === "open" && row.rsvpDeadline.getTime() > now.getTime();
  const approx = (value: number | null) => (value === null ? null : insider ? value : Math.round(value * 100) / 100);
  return {
    ...summary!,
    description: row.description,
    address: insider ? row.address : null,
    onlineUrl: insider ? row.onlineUrl : null,
    lat: approx(row.lat),
    lon: approx(row.lon),
    forecast: row.forecast.map((worker) => ({ key: worker.key, label: worker.label, probability: worker.probability, weight: worker.weight })),
    forecastAt: row.forecastAt?.toISOString() ?? null,
    crowd: { count: callRows.length, mean, histogram },
    myCallPoints: mineCall?.points ?? null,
    myCallNetwork: mineCall?.network ?? null,
    isHost,
    canCall: Boolean(viewerId) && !isHost && open,
    canRsvp: Boolean(viewerId) && !isHost && open,
    discussionId: discussion?.id ?? null,
    rsvps: {
      going: rsvpRows.filter((r) => r.status === "going").map((r) => people.get(r.userId) ?? fallbackMini(r.userId)),
      maybe: rsvpRows.filter((r) => r.status === "maybe").map((r) => people.get(r.userId) ?? fallbackMini(r.userId)),
    },
    recentCalls: callRows
      .filter((call) => showsCalls.has(call.userId) || call.userId === viewerId)
      .slice(0, 12)
      .map((call) => ({ person: people.get(call.userId) ?? fallbackMini(call.userId), probability: call.probability, at: call.updatedAt.toISOString(), points: call.points })),
  };
}

async function checkCover(db: DbExecutor, userId: string, key: string | null | undefined): Promise<string | null> {
  if (!key) return null;
  if (key.startsWith("media:")) {
    const [row] = await db
      .select({ id: media.id })
      .from(media)
      .where(and(eq(media.id, key.slice(6)), eq(media.ownerId, userId)))
      .limit(1);
    if (!row) throw errors.validation("That upload is not yours", { field: "coverKey" });
    return key;
  }
  if (!(key in COVERS)) throw errors.validation("Choose a cover from the library or upload one", { field: "coverKey" });
  return key;
}

export async function createMeetup(db: DbExecutor, userId: string, input: CreateMeetupInput, now: Date): Promise<MeetupDetailDto> {
  const [host] = await db.select({ name: profiles.displayName }).from(profiles).where(eq(profiles.userId, userId)).limit(1);
  if (!host) throw errors.unprocessable("PROFILE_REQUIRED", "Finish your profile before hosting");
  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);
  if (startsAt.getTime() < now.getTime() + 10 * 60_000) throw errors.validation("Start at least 10 minutes from now", { field: "startsAt" });
  if (endsAt.getTime() - startsAt.getTime() > 3 * 24 * HOUR) throw errors.validation("A meetup can last up to three days", { field: "endsAt" });
  const lead = startsAt.getTime() - now.getTime();
  const rsvpDeadline = input.rsvpDeadline ? new Date(input.rsvpDeadline) : new Date(startsAt.getTime() - Math.min(2 * HOUR, lead / 2));
  if (rsvpDeadline.getTime() > startsAt.getTime()) throw errors.validation("RSVPs must close before the start", { field: "rsvpDeadline" });
  if (rsvpDeadline.getTime() < now.getTime() + 5 * 60_000) throw errors.validation("Leave at least 5 minutes for RSVPs", { field: "rsvpDeadline" });
  let groupId: string | null = null;
  let group: { id: string; name: string; slug: string } | null = null;
  if (input.groupSlug) {
    const [row] = await db.select({ id: groups.id, name: groups.name, slug: groups.slug }).from(groups).where(eq(groups.slug, input.groupSlug)).limit(1);
    if (!row) throw errors.notFound("Group");
    const [member] = await db
      .select({ status: groupMembers.status })
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, row.id), eq(groupMembers.userId, userId)))
      .limit(1);
    if (member?.status !== "active") throw errors.forbidden("Join the group before hosting in it");
    groupId = row.id;
    group = row;
  }
  const id = uuidv7(now.getTime());
  await db.insert(meetups).values({
    id,
    title: input.title,
    description: input.description,
    mode: input.mode,
    interests: [...new Set(input.interests.filter(isInterest))],
    coverKey: await checkCover(db, userId, input.coverKey),
    hostId: userId,
    groupId,
    startsAt,
    endsAt,
    rsvpDeadline,
    placeLabel: input.placeLabel,
    city: input.city ?? null,
    state: input.state ?? null,
    lat: input.lat ?? null,
    lon: input.lon ?? null,
    address: input.address ?? null,
    onlineUrl: input.onlineUrl ?? null,
    capacity: input.capacity,
    minGoing: input.minGoing,
    goingCount: 1,
    createdAt: now,
    updatedAt: now,
  });
  await db.insert(meetupRsvps).values({ meetupId: id, userId, status: "going", createdAt: now, updatedAt: now });
  await db.insert(discussions).values({
    id: uuidv7(now.getTime()),
    meetupId: id,
    groupId,
    authorId: userId,
    title: input.title,
    body: input.description || `Questions and plans for ${input.title}.`,
    lastActivityAt: now,
    createdAt: now,
  });
  await refreshForecast(db, id, now);
  await awardXp(db, userId, "meetupHosted", id, now);
  await checkBadges(db, userId, ["hosting"], now);
  await recordActivity(db, { userId, type: "meetup.created", subjectType: "meetup", subjectId: id, payload: { title: input.title } });
  const audience = group
    ? await db
        .select({ id: groupMembers.userId })
        .from(groupMembers)
        .where(and(eq(groupMembers.groupId, group.id), eq(groupMembers.status, "active")))
    : await db.select({ id: follows.followerId }).from(follows).where(eq(follows.followeeId, userId));
  await notifyMany(
    db,
    audience.map((row) => row.id).filter((member) => member !== userId),
    { kind: "meetup", actorId: userId, title: group ? `New in ${group.name}: ${input.title}` : `${host.name} is hosting ${input.title}`, href: `/app/meetups/${id}` },
    now,
  );
  return meetupDetail(db, userId, id, now);
}

export async function updateMeetup(
  db: DbExecutor,
  userId: string,
  id: string,
  input: { description?: string; placeLabel?: string; address?: string | null; onlineUrl?: string | null; coverKey?: string | null; capacity?: number },
  now: Date,
): Promise<MeetupDetailDto> {
  const row = await getRow(db, id);
  if (row.hostId !== userId) throw errors.forbidden("Only the host can edit this meetup");
  if (row.status === "cancelled" || row.status === "completed") throw errors.unprocessable("MEETUP_CLOSED", "This meetup can no longer be edited");
  if (input.capacity !== undefined && (input.capacity < row.goingCount || input.capacity < row.minGoing)) {
    throw errors.validation("Capacity cannot drop below the people going or the minimum", { field: "capacity" });
  }
  await db
    .update(meetups)
    .set({
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.placeLabel !== undefined ? { placeLabel: input.placeLabel } : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
      ...(input.onlineUrl !== undefined ? { onlineUrl: input.onlineUrl } : {}),
      ...(input.coverKey !== undefined ? { coverKey: await checkCover(db, userId, input.coverKey) } : {}),
      ...(input.capacity !== undefined ? { capacity: input.capacity } : {}),
      updatedAt: now,
    })
    .where(eq(meetups.id, id));
  return meetupDetail(db, userId, id, now);
}

async function attendeeIds(db: DbExecutor, meetupId: string, statuses: RsvpStatus[]): Promise<string[]> {
  const rows = await db
    .select({ id: meetupRsvps.userId })
    .from(meetupRsvps)
    .where(and(eq(meetupRsvps.meetupId, meetupId), inArray(meetupRsvps.status, statuses)));
  return rows.map((row) => row.id);
}

export async function cancelMeetup(db: DbExecutor, userId: string, id: string, now: Date): Promise<MeetupDetailDto> {
  const row = await getRow(db, id);
  if (row.hostId !== userId) throw errors.forbidden("Only the host can cancel this meetup");
  if (row.status !== "open" && row.status !== "happening") throw errors.unprocessable("MEETUP_CLOSED", "This meetup is already closed");
  await db.update(meetups).set({ status: "cancelled", cancelledAt: now, updatedAt: now }).where(eq(meetups.id, id));
  await db.update(calls).set({ resolvedAt: now }).where(and(eq(calls.meetupId, id), isNull(calls.resolvedAt)));
  await notifyMany(db, await attendeeIds(db, id, ["going", "maybe"]), { kind: "meetup", actorId: userId, title: `Cancelled: ${row.title}`, body: "The host cancelled this meetup. Calls on it are void.", href: `/app/meetups/${id}` }, now);
  await recordActivity(db, { userId, type: "meetup.cancelled", subjectType: "meetup", subjectId: id, payload: { title: row.title } });
  return meetupDetail(db, userId, id, now);
}

export async function rsvp(db: DbExecutor, userId: string, id: string, status: RsvpStatus | "none", now: Date): Promise<MeetupDetailDto> {
  const row = await getRow(db, id);
  await assertVisible(db, row, userId);
  if (row.hostId === userId) throw errors.unprocessable("HOST_RSVP", "Hosts are always going");
  if (row.status !== "open" || row.rsvpDeadline.getTime() <= now.getTime()) throw errors.unprocessable("RSVP_CLOSED", "RSVPs for this meetup are closed");
  const [profile] = await db.select({ name: profiles.displayName }).from(profiles).where(eq(profiles.userId, userId)).limit(1);
  if (!profile) throw errors.unprocessable("PROFILE_REQUIRED", "Finish your profile before you RSVP");
  const [previous] = await db
    .select({ status: meetupRsvps.status })
    .from(meetupRsvps)
    .where(and(eq(meetupRsvps.meetupId, id), eq(meetupRsvps.userId, userId)))
    .limit(1);
  if (status === "going" && previous?.status !== "going") {
    const tally = await recount(db, id);
    if (tally.going >= row.capacity) throw errors.conflict("MEETUP_FULL", "This meetup is full");
  }
  if (status === "none") {
    await db.delete(meetupRsvps).where(and(eq(meetupRsvps.meetupId, id), eq(meetupRsvps.userId, userId)));
  } else {
    await db
      .insert(meetupRsvps)
      .values({ meetupId: id, userId, status, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({ target: [meetupRsvps.meetupId, meetupRsvps.userId], set: { status, updatedAt: now } });
  }
  if (status === "going" && previous?.status !== "going") {
    await awardXp(db, userId, "rsvpGoing", id, now);
    await notify(db, { userId: row.hostId, kind: "rsvp", actorId: userId, title: `${profile.name} is going to ${row.title}`, href: `/app/meetups/${id}` }, now);
    await recordActivity(db, { userId, type: "meetup.rsvp", subjectType: "meetup", subjectId: id, payload: { title: row.title, status } });
  }
  await refreshForecast(db, id, now);
  return meetupDetail(db, userId, id, now);
}

export async function makeCall(db: DbExecutor, userId: string, id: string, probability: number, now: Date): Promise<MeetupDetailDto> {
  const row = await getRow(db, id);
  await assertVisible(db, row, userId);
  if (row.hostId === userId) throw errors.unprocessable("HOST_CALL", "Hosts cannot call their own meetup");
  if (row.status !== "open" || row.rsvpDeadline.getTime() <= now.getTime()) throw errors.unprocessable("CALLS_CLOSED", "Calls closed when RSVPs closed");
  const [profile] = await db.select({ userId: profiles.userId }).from(profiles).where(eq(profiles.userId, userId)).limit(1);
  if (!profile) throw errors.unprocessable("PROFILE_REQUIRED", "Finish your profile before making calls");
  const p = Math.round(probability * 100) / 100;
  const inserted = await db
    .insert(calls)
    .values({ id: uuidv7(now.getTime()), meetupId: id, userId, probability: p, network: row.chance, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({ target: [calls.meetupId, calls.userId], set: { probability: p, network: row.chance, updatedAt: now } })
    .returning({ createdAt: calls.createdAt });
  if (inserted[0] && inserted[0].createdAt.getTime() === now.getTime()) {
    await awardXp(db, userId, "callMade", id, now);
    await checkBadges(db, userId, ["calls"], now);
    await recordActivity(db, { userId, type: "call.made", subjectType: "meetup", subjectId: id, payload: { title: row.title, probability: p } });
  }
  await refreshForecast(db, id, now);
  return meetupDetail(db, userId, id, now);
}

export async function myCalls(db: DbExecutor, userId: string): Promise<MyCallDto[]> {
  const rows = await db.select().from(calls).where(eq(calls.userId, userId)).orderBy(desc(calls.updatedAt)).limit(100);
  if (rows.length === 0) return [];
  const meetupRows = await db
    .select()
    .from(meetups)
    .where(
      inArray(
        meetups.id,
        rows.map((row) => row.meetupId),
      ),
    );
  const byId = new Map((await toCards(db, userId, meetupRows)).map((card) => [card.id, card]));
  return rows
    .filter((row) => byId.has(row.meetupId))
    .map((row) => ({ meetup: byId.get(row.meetupId)!, probability: row.probability, network: row.network, points: row.points, at: row.updatedAt.toISOString() }));
}

/** Settle meetups whose RSVP deadline passed: did they reach their minimum? Then score every call. */
export async function resolveDueMeetups(deps: AppDeps): Promise<number> {
  const now = deps.clock.now();
  const due = await deps.db
    .select({ id: meetups.id })
    .from(meetups)
    .where(and(eq(meetups.status, "open"), lte(meetups.rsvpDeadline, now)))
    .limit(40);
  let settled = 0;
  for (const { id } of due) {
    const done = await deps.db.transaction(async (tx) => {
      const [row] = await tx.select().from(meetups).where(eq(meetups.id, id)).for("update");
      if (!row || row.status !== "open") return false;
      const tally = await recount(tx, id);
      const happened = tally.going >= row.minGoing;
      await tx
        .update(meetups)
        .set({ status: happened ? "happening" : "not_enough", happened, resolvedAt: now, goingCount: tally.going, maybeCount: tally.maybe, updatedAt: now })
        .where(eq(meetups.id, id));
      const callRows = await tx.select().from(calls).where(and(eq(calls.meetupId, id), isNull(calls.resolvedAt)));
      for (const call of callRows) {
        const points = callPoints(call.probability, call.network, happened);
        await tx.update(calls).set({ points, resolvedAt: now }).where(eq(calls.id, call.id));
        await tx
          .update(profiles)
          .set({ foresight: sql`${profiles.foresight} + ${points}` })
          .where(eq(profiles.userId, call.userId));
        if (points > 0) await awardXp(tx, call.userId, "callBeatNetwork", call.id, now);
        await notify(
          tx,
          {
            userId: call.userId,
            kind: "call",
            title: `${happened ? "It happened" : "It didn't fill"}: ${row.title}`,
            body: `${points >= 0 ? "+" : ""}${points} Foresight. You said ${Math.round(call.probability * 100)}%, the network said ${Math.round(call.network * 100)}%.`,
            href: `/app/meetups/${id}`,
          },
          now,
        );
        await checkBadges(tx, call.userId, ["calls"], now);
      }
      const going = await attendeeIds(tx, id, ["going"]);
      if (happened) {
        await awardXp(tx, row.hostId, "meetupHappenedHost", id, now);
        await checkBadges(tx, row.hostId, ["hosting"], now);
        await notifyMany(tx, going, { kind: "meetup", title: `It's on: ${row.title}`, body: "Enough people committed. The address is on the meetup page.", href: `/app/meetups/${id}` }, now);
      } else {
        await notifyMany(tx, [...going, ...(await attendeeIds(tx, id, ["maybe"]))], { kind: "meetup", title: `Not enough people: ${row.title}`, body: `It needed ${row.minGoing} and had ${tally.going}.`, href: `/app/meetups/${id}` }, now);
      }
      await recordActivity(tx, { userId: row.hostId, type: "meetup.resolved", subjectType: "meetup", subjectId: id, payload: { title: row.title, happened } });
      return true;
    });
    if (done) settled += 1;
  }
  return settled;
}

export async function completeDueMeetups(deps: AppDeps): Promise<number> {
  const now = deps.clock.now();
  const due = await deps.db
    .select({ id: meetups.id })
    .from(meetups)
    .where(and(eq(meetups.status, "happening"), lte(meetups.endsAt, now)))
    .limit(40);
  for (const { id } of due) {
    await deps.db.transaction(async (tx) => {
      const [row] = await tx.select().from(meetups).where(eq(meetups.id, id)).for("update");
      if (!row || row.status !== "happening") return;
      await tx.update(meetups).set({ status: "completed", completedAt: now, updatedAt: now }).where(eq(meetups.id, id));
      for (const attendee of await attendeeIds(tx, id, ["going"])) {
        await awardXp(tx, attendee, "meetupAttended", id, now);
        await checkBadges(tx, attendee, ["attending"], now);
      }
    });
  }
  return due.length;
}

/** Keep forecasts current as deadlines approach, even when nobody RSVPs. */
export async function refreshStaleForecasts(deps: AppDeps): Promise<number> {
  const now = deps.clock.now();
  const stale = await deps.db
    .select({ id: meetups.id })
    .from(meetups)
    .where(and(eq(meetups.status, "open"), gt(meetups.rsvpDeadline, now), or(isNull(meetups.forecastAt), lt(meetups.forecastAt, new Date(now.getTime() - 10 * 60_000)))))
    .orderBy(asc(meetups.rsvpDeadline))
    .limit(25);
  for (const { id } of stale) await refreshForecast(deps.db, id, now);
  return stale.length;
}

export async function upcomingCount(db: DbExecutor, now: Date): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(meetups)
    .where(and(gte(meetups.endsAt, now), inArray(meetups.status, ["open", "happening"])));
  return Number(row?.value ?? 0);
}
