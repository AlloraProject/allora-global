import { and, eq, inArray, isNull, ne, or } from "drizzle-orm";
import type { MeDto, ProfileDto, ReputationDto, RoleDto } from "@allora-global/shared/contracts";
import type { SavePlaceInput, UpdateProfileInput } from "@allora-global/shared/contracts";
import { resolvePortrait } from "@allora-global/shared/field";
import { DEFAULT_NOTIFICATIONS, DEFAULT_PRIVACY, imageSrc } from "@allora-global/shared/social";
import { betaPosterior } from "@allora-global/shared/synthesis";
import type { DbExecutor } from "../platform/db/client";
import { blocks, fieldPeople, participantRoles, profiles, roles, user, walletLinks, zones } from "../platform/db/schema";
import { errors } from "../platform/errors";
import { recordActivity } from "../application/activity";

type ProfileRow = typeof profiles.$inferSelect;

export function toProfileDto(p: ProfileRow): ProfileDto {
  return {
    displayName: p.displayName,
    handle: p.handle,
    bio: p.bio,
    portrait: resolvePortrait(p.handle, p.avatarKey),
    homeZoneId: p.homeZoneId,
    travelRadiusKm: p.travelRadiusKm,
    maxRiskTier: p.maxRiskTier,
    ageConfirmed: p.ageConfirmedAt !== null,
    onboardedAt: p.onboardedAt?.toISOString() ?? null,
    place: p.placeLat !== null && p.placeLon !== null && p.placeLabel ? { lat: p.placeLat, lon: p.placeLon, label: p.placeLabel } : null,
    headline: p.headline,
    pronouns: p.pronouns,
    interests: p.interests,
    languages: p.languages,
    links: p.links,
    avatarKey: p.avatarKey,
    bannerKey: p.bannerKey,
    banner: imageSrc(p.bannerKey),
    phone: p.phone,
    phoneVerified: p.phoneVerifiedAt !== null,
    privacy: { ...DEFAULT_PRIVACY, ...p.privacy },
    notify: { ...DEFAULT_NOTIFICATIONS, ...p.notify },
    xp: p.xp,
    foresight: p.foresight,
  };
}

/** Signed up and finished the short profile: enough to use the platform. */
export function isOnboarded(p: ProfileRow | undefined): boolean {
  return Boolean(p && p.onboardedAt && p.ageConfirmedAt);
}

/** AI matching also needs a home zone and at least one role. */
export function isMatchingReady(p: ProfileRow | undefined, roleCount: number): boolean {
  return Boolean(isOnboarded(p) && p?.homeZoneId && roleCount > 0);
}

export async function getMe(db: DbExecutor, userId: string): Promise<MeDto> {
  const [u] = await db.select().from(user).where(eq(user.id, userId)).limit(1);
  if (!u) throw errors.unauthorized();
  const [profile] = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
  const roleRows = await db.select({ slug: participantRoles.roleSlug }).from(participantRoles).where(eq(participantRoles.userId, userId));
  const [wallet] = await db
    .select()
    .from(walletLinks)
    .where(and(eq(walletLinks.userId, userId), isNull(walletLinks.revokedAt)))
    .limit(1);
  return {
    user: { id: u.id, name: u.name, email: u.email, createdAt: u.createdAt.toISOString() },
    profile: profile ? toProfileDto(profile) : null,
    roles: roleRows.map((r) => r.slug),
    wallet: wallet
      ? { id: wallet.id, address: wallet.address, provider: wallet.provider, chainId: wallet.chainId, verifiedAt: wallet.verifiedAt.toISOString() }
      : null,
    onboarded: isOnboarded(profile),
    matchingReady: isMatchingReady(profile, roleRows.length),
  };
}

export async function listRoles(db: DbExecutor): Promise<RoleDto[]> {
  const rows = await db.select().from(roles).orderBy(roles.name);
  return rows.map((r) => ({ slug: r.slug, name: r.name, description: r.description, modes: r.modes, credentialRequired: r.credentialRequired }));
}

export async function upsertProfile(db: DbExecutor, userId: string, input: UpdateProfileInput, now: Date): Promise<ProfileDto> {
  const [zone] = await db.select({ id: zones.id }).from(zones).where(eq(zones.id, input.homeZoneId)).limit(1);
  if (!zone) throw errors.validation("Unknown home zone", { field: "homeZoneId" });
  const [taken] = await db
    .select({ userId: profiles.userId })
    .from(profiles)
    .where(and(eq(profiles.handle, input.handle), ne(profiles.userId, userId)))
    .limit(1);
  if (taken) throw errors.conflict("HANDLE_TAKEN", "That handle is already in use");
  const [reserved] = await db.select({ id: fieldPeople.id }).from(fieldPeople).where(eq(fieldPeople.handle, input.handle)).limit(1);
  if (reserved) throw errors.conflict("HANDLE_TAKEN", "That handle is already in use");

  const values = {
    displayName: input.displayName,
    handle: input.handle,
    bio: input.bio,
    homeZoneId: input.homeZoneId,
    travelRadiusKm: input.travelRadiusKm,
    maxRiskTier: input.maxRiskTier,
    ageConfirmedAt: now,
    updatedAt: now,
  };
  const [row] = await db
    .insert(profiles)
    .values({ userId, ...values, onboardedAt: now })
    .onConflictDoUpdate({ target: profiles.userId, set: values })
    .returning();
  await recordActivity(db, { userId, type: "profile.updated", subjectType: "profile", subjectId: userId });
  return toProfileDto(row!);
}

export async function savePlace(db: DbExecutor, userId: string, input: SavePlaceInput, now: Date): Promise<ProfileDto> {
  const [row] = await db
    .update(profiles)
    .set({ placeLat: input.lat, placeLon: input.lon, placeLabel: input.label, updatedAt: now })
    .where(eq(profiles.userId, userId))
    .returning();
  if (!row) throw errors.unprocessable("PROFILE_REQUIRED", "Save your profile before setting a location");
  await recordActivity(db, { userId, type: "profile.updated", subjectType: "profile", subjectId: userId, payload: { place: input.label } });
  return toProfileDto(row);
}

export async function clearPlace(db: DbExecutor, userId: string, now: Date): Promise<ProfileDto> {
  const [row] = await db
    .update(profiles)
    .set({ placeLat: null, placeLon: null, placeLabel: null, updatedAt: now })
    .where(eq(profiles.userId, userId))
    .returning();
  if (!row) throw errors.unprocessable("PROFILE_REQUIRED", "Save your profile before setting a location");
  return toProfileDto(row);
}

export async function setRoles(db: DbExecutor, userId: string, slugs: string[]): Promise<string[]> {
  const unique = [...new Set(slugs)];
  const known = await db.select({ slug: roles.slug, credentialRequired: roles.credentialRequired }).from(roles).where(inArray(roles.slug, unique));
  if (known.length !== unique.length) {
    const knownSet = new Set(known.map((k) => k.slug));
    throw errors.validation("Unknown roles", { roles: unique.filter((s) => !knownSet.has(s)) });
  }
  const existing = await db.select().from(participantRoles).where(eq(participantRoles.userId, userId));
  const existingSet = new Set(existing.map((e) => e.roleSlug));
  const removed = existing.filter((e) => !unique.includes(e.roleSlug) && e.successes + e.failures === 0).map((e) => e.roleSlug);
  if (removed.length > 0) {
    await db.delete(participantRoles).where(and(eq(participantRoles.userId, userId), inArray(participantRoles.roleSlug, removed)));
  }
  const added = unique.filter((s) => !existingSet.has(s));
  if (added.length > 0) {
    await db.insert(participantRoles).values(added.map((roleSlug) => ({ userId, roleSlug, attestation: "self" as const })));
  }
  // Roles with outcome history are retained so reputation cannot be reset by re-declaring roles.
  const rows = await db.select({ slug: participantRoles.roleSlug }).from(participantRoles).where(eq(participantRoles.userId, userId));
  return rows.map((r) => r.slug);
}

export async function getReputation(db: DbExecutor, userId: string): Promise<ReputationDto[]> {
  const rows = await db
    .select({
      roleSlug: participantRoles.roleSlug,
      roleName: roles.name,
      successes: participantRoles.successes,
      failures: participantRoles.failures,
    })
    .from(participantRoles)
    .innerJoin(roles, eq(roles.slug, participantRoles.roleSlug))
    .where(eq(participantRoles.userId, userId));
  return rows.map((r) => {
    const posterior = betaPosterior(r.successes, r.failures);
    return { ...r, mean: posterior.mean, sd: posterior.sd, n: posterior.n };
  });
}

export async function listBlocks(db: DbExecutor, userId: string) {
  return db
    .select({ userId: blocks.blockedId, handle: profiles.handle, displayName: profiles.displayName, createdAt: blocks.createdAt })
    .from(blocks)
    .innerJoin(profiles, eq(profiles.userId, blocks.blockedId))
    .where(eq(blocks.blockerId, userId));
}

export async function blockByHandle(db: DbExecutor, userId: string, handle: string) {
  const [target] = await db.select({ userId: profiles.userId }).from(profiles).where(eq(profiles.handle, handle)).limit(1);
  if (!target) throw errors.notFound("Participant");
  if (target.userId === userId) throw errors.badRequest("You cannot block yourself");
  await db.insert(blocks).values({ blockerId: userId, blockedId: target.userId }).onConflictDoNothing();
}

export async function unblock(db: DbExecutor, userId: string, blockedId: string) {
  await db.delete(blocks).where(and(eq(blocks.blockerId, userId), eq(blocks.blockedId, blockedId)));
}

/** Pairs that must never be grouped: blocks apply in both directions. */
export async function blockedPairs(db: DbExecutor, userIds: string[]): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const rows = await db
    .select({ a: blocks.blockerId, b: blocks.blockedId })
    .from(blocks)
    .where(or(inArray(blocks.blockerId, userIds), inArray(blocks.blockedId, userIds)));
  const set = new Set<string>();
  for (const r of rows) {
    set.add(`${r.a}|${r.b}`);
    set.add(`${r.b}|${r.a}`);
  }
  return set;
}
