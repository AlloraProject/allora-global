import { randomInt } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import type { ProfileDto, SaveIdentityInput, SaveMatchingInput } from "@allora-global/shared/contracts";
import { isPortraitFile } from "@allora-global/shared/field";
import { isImageKey, isInterest, type NotificationSettings, type PrivacySettings } from "@allora-global/shared/social";
import type { DbExecutor } from "../platform/db/client";
import { fieldPeople, media, phoneCodes, profiles, zones } from "../platform/db/schema";
import { sha256Hex } from "../platform/crypto";
import { errors } from "../platform/errors";
import { recordActivity } from "../application/activity";
import { awardBadge, awardXp } from "../application/social/progress";
import { toProfileDto } from "./profiles";

async function ownMedia(db: DbExecutor, userId: string, key: string): Promise<boolean> {
  const [row] = await db
    .select({ id: media.id })
    .from(media)
    .where(and(eq(media.id, key.slice(6)), eq(media.ownerId, userId)))
    .limit(1);
  return Boolean(row);
}

async function checkAvatar(db: DbExecutor, userId: string, key: string | null | undefined): Promise<string | null | undefined> {
  if (key === undefined || key === null) return key;
  if (isPortraitFile(key)) return key;
  if (key.startsWith("media:") && isImageKey(key) && (await ownMedia(db, userId, key))) return key;
  throw errors.validation("Choose a portrait from the library or upload a photo", { field: "avatarKey" });
}

async function checkImage(db: DbExecutor, userId: string, key: string | null | undefined, field: string): Promise<string | null | undefined> {
  if (key === undefined || key === null) return key;
  if (!isImageKey(key)) throw errors.validation("Choose a preset image or upload one", { field });
  if (key.startsWith("media:") && !(await ownMedia(db, userId, key))) throw errors.validation("That upload is not yours", { field });
  return key;
}

async function assertHandleFree(db: DbExecutor, userId: string, handle: string): Promise<void> {
  const [taken] = await db
    .select({ userId: profiles.userId })
    .from(profiles)
    .where(and(eq(profiles.handle, handle), ne(profiles.userId, userId)))
    .limit(1);
  if (taken) throw errors.conflict("HANDLE_TAKEN", "That handle is already in use");
  const [reserved] = await db.select({ userId: fieldPeople.userId }).from(fieldPeople).where(eq(fieldPeople.handle, handle)).limit(1);
  if (reserved && reserved.userId !== userId) throw errors.conflict("HANDLE_TAKEN", "That handle is already in use");
}

/** Create or update the public profile. Matching preferences are separate and optional. */
export async function saveIdentity(db: DbExecutor, userId: string, input: SaveIdentityInput, now: Date): Promise<ProfileDto> {
  await assertHandleFree(db, userId, input.handle);
  const avatarKey = await checkAvatar(db, userId, input.avatarKey);
  const bannerKey = await checkImage(db, userId, input.bannerKey, "bannerKey");
  const interests = [...new Set(input.interests.filter(isInterest))];
  const links = Object.fromEntries(Object.entries(input.links).filter(([, url]) => typeof url === "string" && url.length > 0)) as Record<string, string>;
  const values = {
    displayName: input.displayName,
    handle: input.handle,
    headline: input.headline,
    bio: input.bio,
    pronouns: input.pronouns,
    interests,
    languages: [...new Set(input.languages)],
    links,
    ...(avatarKey !== undefined ? { avatarKey } : {}),
    ...(bannerKey !== undefined ? { bannerKey } : {}),
    ageConfirmedAt: now,
    updatedAt: now,
    lastActiveAt: now,
  };
  const [existing] = await db.select({ userId: profiles.userId }).from(profiles).where(eq(profiles.userId, userId)).limit(1);
  const [row] = existing
    ? await db.update(profiles).set(values).where(eq(profiles.userId, userId)).returning()
    : await db
        .insert(profiles)
        .values({ userId, ...values, onboardedAt: now })
        .returning();
  if (!existing) await awardBadge(db, userId, "pioneer", now);
  if (row!.avatarKey && row!.headline.length > 0 && row!.interests.length >= 3) {
    await awardXp(db, userId, "profileComplete", userId, now);
    await awardBadge(db, userId, "first-steps", now);
  }
  await recordActivity(db, { userId, type: "profile.updated", subjectType: "profile", subjectId: userId });
  return toProfileDto(row!);
}

async function requireProfile(db: DbExecutor, userId: string) {
  const [row] = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
  if (!row) throw errors.unprocessable("PROFILE_REQUIRED", "Finish your profile first");
  return row;
}

export async function saveMatching(db: DbExecutor, userId: string, input: SaveMatchingInput, now: Date): Promise<ProfileDto> {
  await requireProfile(db, userId);
  const [zone] = await db.select({ id: zones.id }).from(zones).where(eq(zones.id, input.homeZoneId)).limit(1);
  if (!zone) throw errors.validation("Unknown matching area", { field: "homeZoneId" });
  const [row] = await db
    .update(profiles)
    .set({ homeZoneId: input.homeZoneId, travelRadiusKm: input.travelRadiusKm, maxRiskTier: input.maxRiskTier, updatedAt: now })
    .where(eq(profiles.userId, userId))
    .returning();
  return toProfileDto(row!);
}

export async function savePrivacy(db: DbExecutor, userId: string, input: Partial<PrivacySettings>, now: Date): Promise<ProfileDto> {
  const current = await requireProfile(db, userId);
  const [row] = await db
    .update(profiles)
    .set({ privacy: { ...current.privacy, ...input }, updatedAt: now })
    .where(eq(profiles.userId, userId))
    .returning();
  return toProfileDto(row!);
}

export async function saveNotifications(db: DbExecutor, userId: string, input: Partial<NotificationSettings>, now: Date): Promise<ProfileDto> {
  const current = await requireProfile(db, userId);
  const [row] = await db
    .update(profiles)
    .set({ notify: { ...current.notify, ...input }, updatedAt: now })
    .where(eq(profiles.userId, userId))
    .returning();
  return toProfileDto(row!);
}

const codeHash = (userId: string, code: string) => sha256Hex(`${userId}:${code}`);

/**
 * Start phone verification. No SMS provider is configured in this deployment, so outside
 * production the code is returned to the browser and shown to the member.
 */
export async function startPhoneVerification(db: DbExecutor, userId: string, phone: string, now: Date, revealCode: boolean): Promise<{ delivery: "screen" | "sms"; code: string | null }> {
  await requireProfile(db, userId);
  if (!revealCode) throw errors.featureDisabled("SMS verification");
  const [recent] = await db.select().from(phoneCodes).where(eq(phoneCodes.userId, userId)).limit(1);
  if (recent && now.getTime() - recent.createdAt.getTime() < 30_000) throw errors.conflict("TOO_SOON", "Wait 30 seconds before asking for another code");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const values = { phone, codeHash: codeHash(userId, code), attempts: 0, expiresAt: new Date(now.getTime() + 10 * 60_000), createdAt: now };
  await db
    .insert(phoneCodes)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: phoneCodes.userId, set: values });
  await db.update(profiles).set({ phone, phoneVerifiedAt: null, updatedAt: now }).where(eq(profiles.userId, userId));
  return { delivery: "screen", code };
}

export async function verifyPhone(db: DbExecutor, userId: string, code: string, now: Date): Promise<ProfileDto> {
  const [pending] = await db.select().from(phoneCodes).where(eq(phoneCodes.userId, userId)).limit(1);
  if (!pending || pending.expiresAt.getTime() < now.getTime()) throw errors.unprocessable("CODE_EXPIRED", "That code expired. Ask for a new one.");
  if (pending.attempts >= 5) throw errors.unprocessable("TOO_MANY_ATTEMPTS", "Too many attempts. Ask for a new code.");
  if (pending.codeHash !== codeHash(userId, code)) {
    await db.update(phoneCodes).set({ attempts: pending.attempts + 1 }).where(eq(phoneCodes.userId, userId));
    throw errors.validation("That code does not match", { field: "code" });
  }
  await db.delete(phoneCodes).where(eq(phoneCodes.userId, userId));
  const [row] = await db.update(profiles).set({ phone: pending.phone, phoneVerifiedAt: now, updatedAt: now }).where(eq(profiles.userId, userId)).returning();
  return toProfileDto(row!);
}

export async function removePhone(db: DbExecutor, userId: string, now: Date): Promise<ProfileDto> {
  await db.delete(phoneCodes).where(eq(phoneCodes.userId, userId));
  const [row] = await db.update(profiles).set({ phone: null, phoneVerifiedAt: null, updatedAt: now }).where(eq(profiles.userId, userId)).returning();
  if (!row) throw errors.unprocessable("PROFILE_REQUIRED", "Finish your profile first");
  return toProfileDto(row);
}
