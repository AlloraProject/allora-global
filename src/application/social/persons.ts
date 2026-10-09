import { and, eq, inArray, sql } from "drizzle-orm";
import type { PersonCardDto, PersonMiniDto } from "@allora-global/shared/contracts";
import { resolvePortrait } from "@allora-global/shared/field";
import { DEFAULT_NOTIFICATIONS, DEFAULT_PRIVACY, levelForXp, type NotificationSettings, type PrivacySettings } from "@allora-global/shared/social";
import { placeParts } from "../../participant/place";
import type { DbExecutor } from "../../platform/db/client";
import { follows, profiles } from "../../platform/db/schema";

export type ProfileRow = typeof profiles.$inferSelect;

export function privacyOf(row: Pick<ProfileRow, "privacy">): PrivacySettings {
  return { ...DEFAULT_PRIVACY, ...(row.privacy ?? {}) };
}

export function notifyOf(row: Pick<ProfileRow, "notify">): NotificationSettings {
  return { ...DEFAULT_NOTIFICATIONS, ...(row.notify ?? {}) };
}

export function mini(row: Pick<ProfileRow, "userId" | "handle" | "displayName" | "avatarKey" | "xp">): PersonMiniDto {
  return { id: row.userId, handle: row.handle, name: row.displayName, portrait: resolvePortrait(row.handle, row.avatarKey), level: levelForXp(row.xp) };
}

/** City and state as the member allows them to be shown. */
export function shownPlace(row: Pick<ProfileRow, "placeLabel" | "privacy">, self = false): { city: string | null; state: string | null } {
  if (!row.placeLabel) return { city: null, state: null };
  const place = placeParts(row.placeLabel);
  const precision = self ? "exact" : privacyOf(row).location;
  if (precision === "hidden") return { city: null, state: null };
  if (precision === "state") return { city: null, state: place.state };
  return place;
}

export function card(row: ProfileRow, followers: number, following: boolean, followsYou: boolean, self = false): PersonCardDto {
  const place = shownPlace(row, self);
  return {
    ...mini(row),
    headline: row.headline,
    city: place.city,
    state: place.state,
    interests: row.interests,
    xp: row.xp,
    foresight: row.foresight,
    followers,
    isShowcase: row.isShowcase,
    following,
    followsYou,
  };
}

export async function minis(db: DbExecutor, userIds: readonly string[]): Promise<Map<string, PersonMiniDto>> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ userId: profiles.userId, handle: profiles.handle, displayName: profiles.displayName, avatarKey: profiles.avatarKey, xp: profiles.xp })
    .from(profiles)
    .where(inArray(profiles.userId, ids));
  return new Map(rows.map((row) => [row.userId, mini(row)]));
}

export function fallbackMini(userId: string): PersonMiniDto {
  return { id: userId, handle: "member", name: "Member", portrait: resolvePortrait(userId, null), level: 1 };
}

export async function cards(db: DbExecutor, viewerId: string | null, userIds: readonly string[]): Promise<Map<string, PersonCardDto>> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return new Map();
  const rows = await db.select().from(profiles).where(inArray(profiles.userId, ids));
  const counts = await db
    .select({ id: follows.followeeId, n: sql<number>`count(*)::int` })
    .from(follows)
    .where(inArray(follows.followeeId, ids))
    .groupBy(follows.followeeId);
  const followerCount = new Map(counts.map((row) => [row.id, Number(row.n)]));
  const outgoing = new Set<string>();
  const incoming = new Set<string>();
  if (viewerId) {
    const mine = await db.select({ id: follows.followeeId }).from(follows).where(and(eq(follows.followerId, viewerId), inArray(follows.followeeId, ids)));
    for (const row of mine) outgoing.add(row.id);
    const theirs = await db.select({ id: follows.followerId }).from(follows).where(and(eq(follows.followeeId, viewerId), inArray(follows.followerId, ids)));
    for (const row of theirs) incoming.add(row.id);
  }
  return new Map(rows.map((row) => [row.userId, card(row, followerCount.get(row.userId) ?? 0, outgoing.has(row.userId), incoming.has(row.userId), row.userId === viewerId)]));
}

export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}
