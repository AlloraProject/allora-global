import { and, count, desc, eq, gt, gte, inArray, isNotNull, sql } from "drizzle-orm";
import type { EarnedBadgeDto, ProgressDto } from "@allora-global/shared/contracts";
import { BADGES, badgeBySlug, levelForXp, levelProgress, levelTitle, XP, type XpReason } from "@allora-global/shared/social";
import type { DbExecutor } from "../../platform/db/client";
import { calls, discussions, follows, groups, meetupRsvps, meetups, notifications, offers, profiles, userBadges, walletLinks, xpEvents } from "../../platform/db/schema";
import { uuidv7 } from "../../platform/ids";
import { recordActivity } from "../activity";
import { notifyOf } from "./persons";

type NotifyCategory = "follows" | "offers" | "rsvps" | "calls" | "groups" | "badges" | "messages";

const CATEGORY: Record<string, NotifyCategory> = {
  follow: "follows",
  offer: "offers",
  offer_answer: "offers",
  offer_reply: "offers",
  rsvp: "rsvps",
  meetup: "rsvps",
  call: "calls",
  group: "groups",
  discussion: "groups",
  badge: "badges",
  level: "badges",
};

export interface NotifyInput {
  userId: string;
  kind: keyof typeof CATEGORY;
  title: string;
  body?: string;
  href?: string | null;
  actorId?: string | null;
}

/** Store a notification unless the member turned that category off. */
export async function notify(db: DbExecutor, input: NotifyInput, now: Date): Promise<void> {
  if (input.actorId && input.actorId === input.userId) return;
  const [row] = await db.select({ notify: profiles.notify }).from(profiles).where(eq(profiles.userId, input.userId)).limit(1);
  if (row && !notifyOf(row)[CATEGORY[input.kind] ?? "groups"]) return;
  await db.insert(notifications).values({
    id: uuidv7(now.getTime()),
    userId: input.userId,
    kind: input.kind,
    actorId: input.actorId ?? null,
    title: input.title,
    body: input.body ?? "",
    href: input.href ?? null,
    createdAt: now,
  });
}

export async function notifyMany(db: DbExecutor, userIds: readonly string[], input: Omit<NotifyInput, "userId">, now: Date): Promise<void> {
  for (const userId of [...new Set(userIds)].slice(0, 250)) await notify(db, { ...input, userId }, now);
}

/** Grant XP once per (member, reason, subject). Returns the amount granted, or 0 when already granted. */
export async function awardXp(db: DbExecutor, userId: string, reason: XpReason, subjectId: string, now: Date, amount: number = XP[reason]): Promise<number> {
  const inserted = await db
    .insert(xpEvents)
    .values({ id: uuidv7(now.getTime()), userId, reason, subjectId, amount, createdAt: now })
    .onConflictDoNothing()
    .returning({ id: xpEvents.id });
  if (inserted.length === 0) return 0;
  const [row] = await db
    .update(profiles)
    .set({ xp: sql`${profiles.xp} + ${amount}`, lastActiveAt: now })
    .where(eq(profiles.userId, userId))
    .returning({ xp: profiles.xp });
  if (row) {
    const before = levelForXp(row.xp - amount);
    const after = levelForXp(row.xp);
    if (after > before) {
      await notify(db, { userId, kind: "level", title: `Level ${after}: ${levelTitle(after)}`, body: "You reached a new level.", href: "/app/me" }, now);
      await recordActivity(db, { userId, type: "level.reached", subjectType: "profile", subjectId: userId, payload: { level: after } });
    }
  }
  return amount;
}

export async function awardBadge(db: DbExecutor, userId: string, slug: string, now: Date): Promise<boolean> {
  const badge = badgeBySlug(slug);
  if (!badge) return false;
  const inserted = await db.insert(userBadges).values({ userId, badge: slug, awardedAt: now }).onConflictDoNothing().returning({ badge: userBadges.badge });
  if (inserted.length === 0) return false;
  await notify(db, { userId, kind: "badge", title: `Badge earned: ${badge.title}`, body: badge.description, href: "/app/me?tab=badges" }, now);
  await recordActivity(db, { userId, type: "badge.awarded", subjectType: "profile", subjectId: userId, payload: { badge: slug, title: badge.title } });
  return true;
}

export type BadgeCheck = "calls" | "hosting" | "attending" | "groups" | "followers" | "discussions" | "offers" | "wallet";

const n = (rows: Array<{ value: number }>) => Number(rows[0]?.value ?? 0);

/** Award count-based badges for the areas that just changed. */
export async function checkBadges(db: DbExecutor, userId: string, areas: readonly BadgeCheck[], now: Date): Promise<void> {
  for (const area of new Set(areas)) {
    if (area === "calls") {
      if (n(await db.select({ value: count() }).from(calls).where(eq(calls.userId, userId))) >= 1) await awardBadge(db, userId, "first-call", now);
      if (n(await db.select({ value: count() }).from(calls).where(and(eq(calls.userId, userId), gt(calls.points, 0)))) >= 5) await awardBadge(db, userId, "sharp-eye", now);
      const [profile] = await db.select({ foresight: profiles.foresight }).from(profiles).where(eq(profiles.userId, userId)).limit(1);
      if ((profile?.foresight ?? 0) >= 500) await awardBadge(db, userId, "oracle", now);
    } else if (area === "hosting") {
      if (n(await db.select({ value: count() }).from(meetups).where(eq(meetups.hostId, userId))) >= 1) await awardBadge(db, userId, "host", now);
      if (n(await db.select({ value: count() }).from(meetups).where(and(eq(meetups.hostId, userId), eq(meetups.happened, true)))) >= 1) await awardBadge(db, userId, "it-happened", now);
    } else if (area === "attending") {
      const attended = await db
        .select({ value: count() })
        .from(meetupRsvps)
        .innerJoin(meetups, eq(meetups.id, meetupRsvps.meetupId))
        .where(and(eq(meetupRsvps.userId, userId), eq(meetupRsvps.status, "going"), eq(meetups.happened, true)));
      if (n(attended) >= 5) await awardBadge(db, userId, "regular", now);
    } else if (area === "groups") {
      if (n(await db.select({ value: count() }).from(groups).where(eq(groups.ownerId, userId))) >= 1) await awardBadge(db, userId, "founder", now);
      if (n(await db.select({ value: count() }).from(groups).where(and(eq(groups.ownerId, userId), gte(groups.memberCount, 25)))) >= 1) await awardBadge(db, userId, "community-builder", now);
    } else if (area === "followers") {
      if (n(await db.select({ value: count() }).from(follows).where(eq(follows.followeeId, userId))) >= 10) await awardBadge(db, userId, "connector", now);
    } else if (area === "discussions") {
      if (n(await db.select({ value: count() }).from(discussions).where(and(eq(discussions.authorId, userId), isNotNull(discussions.groupId)))) >= 3) {
        await awardBadge(db, userId, "conversation-starter", now);
      }
    } else if (area === "offers") {
      if (n(await db.select({ value: count() }).from(offers).where(and(eq(offers.fromUserId, userId), eq(offers.status, "accepted")))) >= 1) await awardBadge(db, userId, "deal-maker", now);
    } else if (area === "wallet") {
      if (n(await db.select({ value: count() }).from(walletLinks).where(eq(walletLinks.userId, userId))) >= 1) await awardBadge(db, userId, "on-chain", now);
    }
  }
}

export async function earnedBadges(db: DbExecutor, userId: string): Promise<EarnedBadgeDto[]> {
  const rows = await db.select().from(userBadges).where(eq(userBadges.userId, userId));
  const earned = new Map(rows.map((row) => [row.badge, row.awardedAt]));
  return BADGES.map((badge) => ({ ...badge, awardedAt: earned.get(badge.slug)?.toISOString() ?? null }));
}

export async function progressFor(db: DbExecutor, userId: string, now: Date): Promise<ProgressDto> {
  const [profile] = await db.select({ xp: profiles.xp, foresight: profiles.foresight }).from(profiles).where(eq(profiles.userId, userId)).limit(1);
  const xp = profile?.xp ?? 0;
  const foresight = profile?.foresight ?? 0;
  const [weekly] = await db
    .select({ value: sql<number>`coalesce(sum(${xpEvents.amount}), 0)::int` })
    .from(xpEvents)
    .where(and(eq(xpEvents.userId, userId), gte(xpEvents.createdAt, new Date(now.getTime() - 7 * 86_400_000))));
  let foresightRank: number | null = null;
  const [settled] = await db
    .select({ value: count() })
    .from(calls)
    .where(and(eq(calls.userId, userId), isNotNull(calls.resolvedAt)));
  if (Number(settled?.value ?? 0) > 0) {
    const [ahead] = await db
      .select({ value: count() })
      .from(profiles)
      .where(
        and(
          gt(profiles.foresight, foresight),
          eq(profiles.isDemo, false),
          sql`exists (select 1 from ${calls} where ${calls.userId} = ${profiles.userId} and ${calls.resolvedAt} is not null)`,
        ),
      );
    foresightRank = Number(ahead?.value ?? 0) + 1;
  }
  return { ...levelProgress(xp), foresight, weeklyXp: Number(weekly?.value ?? 0), foresightRank };
}

export async function unreadNotifications(db: DbExecutor, userId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), sql`${notifications.readAt} is null`));
  return Number(row?.value ?? 0);
}

export async function listNotifications(db: DbExecutor, userId: string, limit = 50) {
  return db.select().from(notifications).where(eq(notifications.userId, userId)).orderBy(desc(notifications.createdAt)).limit(limit);
}

export async function markNotificationsRead(db: DbExecutor, userId: string, ids: readonly string[] | null, now: Date): Promise<void> {
  const unread = and(eq(notifications.userId, userId), sql`${notifications.readAt} is null`);
  await db
    .update(notifications)
    .set({ readAt: now })
    .where(ids && ids.length > 0 ? and(unread, inArray(notifications.id, [...ids])) : unread);
}
