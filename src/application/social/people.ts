import { and, count, desc, eq, ilike, isNull, or, sql, type SQL } from "drizzle-orm";
import type { PersonCardDto, ProfileViewDto } from "@allora-global/shared/contracts";
import { imageSrc } from "@allora-global/shared/social";
import type { DbExecutor } from "../../platform/db/client";
import { blocks, calls, follows, groupMembers, meetupRsvps, meetups, profiles, walletLinks } from "../../platform/db/schema";
import { errors } from "../../platform/errors";
import { recordActivity } from "../activity";
import { card, cards, escapeLike, privacyOf, type ProfileRow } from "./persons";
import { awardXp, checkBadges, earnedBadges, notify, progressFor } from "./progress";

export interface PeopleQuery {
  q?: string;
  interest?: string;
  state?: string;
  sort?: "active" | "level" | "foresight" | "new";
  page?: number;
  limit?: number;
}

const listable = and(eq(profiles.isDemo, false), sql`${profiles.onboardedAt} is not null`, sql`coalesce(${profiles.privacy}->>'searchable', 'true') <> 'false'`);

export async function listPeople(db: DbExecutor, viewerId: string | null, query: PeopleQuery): Promise<{ items: PersonCardDto[]; page: number; hasMore: boolean }> {
  const limit = Math.min(48, Math.max(1, query.limit ?? 24));
  const page = Math.max(1, query.page ?? 1);
  const filters: SQL[] = [listable!];
  if (query.q) {
    const like = `%${escapeLike(query.q.trim())}%`;
    filters.push(or(ilike(profiles.displayName, like), ilike(profiles.handle, like), ilike(profiles.headline, like), ilike(profiles.placeLabel, like))!);
  }
  if (query.interest) filters.push(sql`${profiles.interests} @> array[${query.interest}]::text[]`);
  if (query.state) filters.push(ilike(profiles.placeLabel, `%${escapeLike(query.state)}`));
  const order =
    query.sort === "level"
      ? [desc(profiles.xp)]
      : query.sort === "foresight"
        ? [desc(profiles.foresight)]
        : query.sort === "new"
          ? [desc(profiles.createdAt)]
          : [sql`${profiles.lastActiveAt} desc nulls last`, desc(profiles.xp)];
  const rows = await db
    .select({ userId: profiles.userId })
    .from(profiles)
    .where(and(...filters))
    .orderBy(...order)
    .limit(limit + 1)
    .offset((page - 1) * limit);
  const ids = rows.slice(0, limit).map((row) => row.userId);
  const byId = await cards(db, viewerId, ids);
  return { items: ids.map((id) => byId.get(id)!).filter(Boolean), page, hasMore: rows.length > limit };
}

/** People who share interests with the viewer and are not followed yet. */
export async function suggestPeople(db: DbExecutor, viewerId: string, limit = 8): Promise<PersonCardDto[]> {
  const [me] = await db.select({ interests: profiles.interests, placeLabel: profiles.placeLabel }).from(profiles).where(eq(profiles.userId, viewerId)).limit(1);
  const interests = me?.interests ?? [];
  const rows = await db
    .select({ userId: profiles.userId })
    .from(profiles)
    .where(
      and(
        listable,
        sql`${profiles.userId} <> ${viewerId}`,
        sql`not exists (select 1 from ${follows} where ${follows.followerId} = ${viewerId} and ${follows.followeeId} = ${profiles.userId})`,
      ),
    )
    .orderBy(
      interests.length > 0 ? sql`cardinality(array(select unnest(${profiles.interests}) intersect select unnest(array[${sql.join(interests.map((i) => sql`${i}`), sql`, `)}]::text[]))) desc` : desc(profiles.xp),
      desc(profiles.xp),
    )
    .limit(limit);
  const byId = await cards(db, viewerId, rows.map((row) => row.userId));
  return rows.map((row) => byId.get(row.userId)!).filter(Boolean);
}

async function profileByHandle(db: DbExecutor, handle: string): Promise<ProfileRow> {
  const [row] = await db.select().from(profiles).where(eq(profiles.handle, handle.toLowerCase())).limit(1);
  if (!row || row.isDemo) throw errors.notFound("Profile");
  return row;
}

export async function isBlockedEitherWay(db: DbExecutor, a: string, b: string): Promise<boolean> {
  const [row] = await db
    .select({ id: blocks.blockerId })
    .from(blocks)
    .where(or(and(eq(blocks.blockerId, a), eq(blocks.blockedId, b)), and(eq(blocks.blockerId, b), eq(blocks.blockedId, a))))
    .limit(1);
  return Boolean(row);
}

/** Whether `viewerId` may reach `target` under the target's audience setting. */
export async function audienceAllows(db: DbExecutor, viewerId: string, target: ProfileRow, audience: "everyone" | "members" | "following" | "nobody"): Promise<boolean> {
  if (audience === "nobody") return false;
  if (audience === "following") {
    const [row] = await db
      .select({ id: follows.followerId })
      .from(follows)
      .where(and(eq(follows.followerId, target.userId), eq(follows.followeeId, viewerId)))
      .limit(1);
    return Boolean(row);
  }
  return true;
}

export async function profileView(db: DbExecutor, viewerId: string | null, handle: string, now: Date): Promise<ProfileViewDto> {
  const row = await profileByHandle(db, handle);
  const self = row.userId === viewerId;
  const privacy = privacyOf(row);
  if (viewerId && !self && (await isBlockedEitherWay(db, viewerId, row.userId))) throw errors.notFound("Profile");
  const hidden = !self && privacy.profile === "members" && !viewerId;
  const base = (await cards(db, viewerId, [row.userId])).get(row.userId) ?? card(row, 0, false, false, self);
  const n = (rows: Array<{ value: number }>) => Number(rows[0]?.value ?? 0);
  const [followers, following, hosted, happened, attended, callCount, beat, groupCount] = await Promise.all([
    db.select({ value: count() }).from(follows).where(eq(follows.followeeId, row.userId)),
    db.select({ value: count() }).from(follows).where(eq(follows.followerId, row.userId)),
    db.select({ value: count() }).from(meetups).where(eq(meetups.hostId, row.userId)),
    db.select({ value: count() }).from(meetups).where(and(eq(meetups.hostId, row.userId), eq(meetups.happened, true))),
    db
      .select({ value: count() })
      .from(meetupRsvps)
      .innerJoin(meetups, eq(meetups.id, meetupRsvps.meetupId))
      .where(and(eq(meetupRsvps.userId, row.userId), eq(meetupRsvps.status, "going"), eq(meetups.happened, true))),
    db.select({ value: count() }).from(calls).where(eq(calls.userId, row.userId)),
    db.select({ value: count() }).from(calls).where(and(eq(calls.userId, row.userId), sql`${calls.points} > 0`)),
    db.select({ value: count() }).from(groupMembers).where(and(eq(groupMembers.userId, row.userId), eq(groupMembers.status, "active"))),
  ]);
  const [wallet] = await db
    .select({ address: walletLinks.address })
    .from(walletLinks)
    .where(and(eq(walletLinks.userId, row.userId), isNull(walletLinks.revokedAt)))
    .limit(1);
  const reachable = Boolean(viewerId) && !self && !row.isShowcase;
  return {
    ...base,
    self,
    hidden,
    bio: hidden ? "" : row.bio,
    pronouns: row.pronouns,
    languages: hidden ? [] : row.languages,
    links: hidden ? {} : row.links,
    banner: imageSrc(row.bannerKey),
    joinedAt: row.createdAt.toISOString(),
    lastActiveAt: privacy.showActivity || self ? (row.lastActiveAt?.toISOString() ?? null) : null,
    phone: self || (privacy.showPhone && row.phoneVerifiedAt) ? row.phone : null,
    phoneVerified: row.phoneVerifiedAt !== null,
    wallet: wallet?.address ?? null,
    stats: {
      followers: n(followers),
      following: n(following),
      hosted: n(hosted),
      happened: n(happened),
      attended: n(attended),
      calls: n(callCount),
      beatNetwork: n(beat),
      groups: n(groupCount),
    },
    progress: await progressFor(db, row.userId, now),
    badges: await earnedBadges(db, row.userId),
    canMessage: reachable && (await audienceAllows(db, viewerId!, row, privacy.messages)),
    canOffer: reachable && (await audienceAllows(db, viewerId!, row, privacy.offers)),
  };
}

export async function follow(db: DbExecutor, viewerId: string, handle: string, now: Date): Promise<{ following: boolean; followers: number }> {
  const target = await profileByHandle(db, handle);
  if (target.userId === viewerId) throw errors.badRequest("You cannot follow yourself");
  if (await isBlockedEitherWay(db, viewerId, target.userId)) throw errors.forbidden("You cannot follow this person");
  const inserted = await db.insert(follows).values({ followerId: viewerId, followeeId: target.userId, createdAt: now }).onConflictDoNothing().returning({ id: follows.followeeId });
  if (inserted.length > 0) {
    const [me] = await db.select({ name: profiles.displayName, handle: profiles.handle }).from(profiles).where(eq(profiles.userId, viewerId)).limit(1);
    await notify(db, { userId: target.userId, kind: "follow", actorId: viewerId, title: `${me?.name ?? "Someone"} followed you`, href: `/app/u/${me?.handle ?? ""}` }, now);
    await awardXp(db, target.userId, "followed", viewerId, now);
    await checkBadges(db, target.userId, ["followers"], now);
    await recordActivity(db, { userId: viewerId, type: "follow.created", subjectType: "profile", subjectId: target.userId, payload: { handle: target.handle } });
  }
  const [total] = await db.select({ value: count() }).from(follows).where(eq(follows.followeeId, target.userId));
  return { following: true, followers: Number(total?.value ?? 0) };
}

export async function unfollow(db: DbExecutor, viewerId: string, handle: string): Promise<{ following: boolean; followers: number }> {
  const target = await profileByHandle(db, handle);
  await db.delete(follows).where(and(eq(follows.followerId, viewerId), eq(follows.followeeId, target.userId)));
  const [total] = await db.select({ value: count() }).from(follows).where(eq(follows.followeeId, target.userId));
  return { following: false, followers: Number(total?.value ?? 0) };
}

export async function connections(db: DbExecutor, viewerId: string | null, handle: string, direction: "followers" | "following"): Promise<PersonCardDto[]> {
  const target = await profileByHandle(db, handle);
  const rows =
    direction === "followers"
      ? await db.select({ id: follows.followerId }).from(follows).where(eq(follows.followeeId, target.userId)).orderBy(desc(follows.createdAt)).limit(200)
      : await db.select({ id: follows.followeeId }).from(follows).where(eq(follows.followerId, target.userId)).orderBy(desc(follows.createdAt)).limit(200);
  const byId = await cards(db, viewerId, rows.map((row) => row.id));
  return rows.map((row) => byId.get(row.id)!).filter(Boolean);
}
