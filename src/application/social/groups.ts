import { and, count, desc, eq, gt, ilike, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import type { CreateGroupInput, GroupCardDto, GroupDetailDto, GroupMemberDto, GroupRole } from "@allora-global/shared/contracts";
import { BANNERS, coverFor, COVERS, imageSrc, isInterest } from "@allora-global/shared/social";
import type { DbExecutor } from "../../platform/db/client";
import { groupMembers, groups, meetups, media } from "../../platform/db/schema";
import { errors } from "../../platform/errors";
import { uuidv7 } from "../../platform/ids";
import { recordActivity } from "../activity";
import { cards, escapeLike, fallbackMini, minis } from "./persons";
import { awardXp, checkBadges, notify, notifyMany } from "./progress";

type GroupRow = typeof groups.$inferSelect;

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "group"
  );
}

async function uniqueSlug(db: DbExecutor, base: string): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`;
    const [taken] = await db.select({ id: groups.id }).from(groups).where(eq(groups.slug, candidate)).limit(1);
    if (!taken) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

async function checkKey(db: DbExecutor, userId: string, key: string | null | undefined, field: string): Promise<string | null | undefined> {
  if (key === undefined || key === null) return key;
  if (key.startsWith("media:")) {
    const [row] = await db
      .select({ id: media.id })
      .from(media)
      .where(and(eq(media.id, key.slice(6)), eq(media.ownerId, userId)))
      .limit(1);
    if (!row) throw errors.validation("That upload is not yours", { field });
    return key;
  }
  if (!(key in COVERS) && !BANNERS.some((banner) => banner.key === key)) throw errors.validation("Choose a preset image or upload one", { field });
  return key;
}

function bannerOf(row: Pick<GroupRow, "bannerKey" | "interests" | "mode">): string {
  return imageSrc(row.bannerKey) ?? COVERS[coverFor(row.interests, row.mode)];
}

async function membership(db: DbExecutor, groupId: string, userId: string | null) {
  if (!userId) return null;
  const [row] = await db
    .select()
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)))
    .limit(1);
  return row ?? null;
}

async function toCards(db: DbExecutor, viewerId: string | null, rows: GroupRow[], now: Date): Promise<GroupCardDto[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const mine = viewerId
    ? await db
        .select()
        .from(groupMembers)
        .where(and(eq(groupMembers.userId, viewerId), inArray(groupMembers.groupId, ids)))
    : [];
  const myRow = new Map(mine.map((row) => [row.groupId, row]));
  const upcoming = await db
    .select({ id: meetups.groupId, value: count() })
    .from(meetups)
    .where(and(inArray(meetups.groupId, ids), eq(meetups.status, "open"), gt(meetups.startsAt, now)))
    .groupBy(meetups.groupId);
  const upcomingBy = new Map(upcoming.map((row) => [row.id, Number(row.value)]));
  const ranked = db
    .select({
      groupId: groupMembers.groupId,
      userId: groupMembers.userId,
      rank: sql<number>`row_number() over (partition by ${groupMembers.groupId} order by ${groupMembers.joinedAt})`.as("rank"),
    })
    .from(groupMembers)
    .where(and(inArray(groupMembers.groupId, ids), eq(groupMembers.status, "active")))
    .as("ranked");
  const faces = await db.select({ groupId: ranked.groupId, userId: ranked.userId }).from(ranked).where(lte(ranked.rank, 5));
  const people = await minis(db, faces.map((row) => row.userId));
  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    tagline: row.tagline,
    mode: row.mode,
    interests: row.interests,
    banner: bannerOf(row),
    avatar: imageSrc(row.avatarKey),
    city: row.city,
    state: row.state,
    memberCount: row.memberCount,
    visibility: row.visibility,
    joinPolicy: row.joinPolicy,
    myRole: myRow.get(row.id)?.status === "active" ? myRow.get(row.id)!.role : null,
    myStatus: myRow.get(row.id)?.status ?? null,
    upcoming: upcomingBy.get(row.id) ?? 0,
    members: faces
      .filter((face) => face.groupId === row.id)
      .slice(0, 5)
      .map((face) => people.get(face.userId) ?? fallbackMini(face.userId)),
    isShowcase: row.isShowcase,
  }));
}

export interface GroupQuery {
  q?: string;
  mode?: string;
  interest?: string;
  state?: string;
  mine?: boolean;
  sort?: "popular" | "new" | "active";
  page?: number;
  limit?: number;
}

export async function listGroups(db: DbExecutor, viewerId: string | null, query: GroupQuery, now: Date): Promise<{ items: GroupCardDto[]; page: number; hasMore: boolean }> {
  const limit = Math.min(48, Math.max(1, query.limit ?? 18));
  const page = Math.max(1, query.page ?? 1);
  const filters: SQL[] = [];
  if (query.mine && viewerId) {
    filters.push(sql`exists (select 1 from ${groupMembers} where ${groupMembers.groupId} = ${groups.id} and ${groupMembers.userId} = ${viewerId})`);
  } else {
    filters.push(viewerId ? or(eq(groups.visibility, "public"), sql`exists (select 1 from ${groupMembers} where ${groupMembers.groupId} = ${groups.id} and ${groupMembers.userId} = ${viewerId})`)! : eq(groups.visibility, "public"));
  }
  if (query.q) {
    const like = `%${escapeLike(query.q.trim())}%`;
    filters.push(or(ilike(groups.name, like), ilike(groups.tagline, like), ilike(groups.city, like), ilike(groups.state, like))!);
  }
  if (query.mode) filters.push(eq(groups.mode, query.mode as GroupRow["mode"]));
  if (query.interest) filters.push(sql`${groups.interests} @> array[${query.interest}]::text[]`);
  if (query.state) filters.push(eq(groups.state, query.state));
  const order = query.sort === "new" ? [desc(groups.createdAt)] : query.sort === "active" ? [desc(groups.updatedAt)] : [desc(groups.memberCount), desc(groups.createdAt)];
  const rows = await db
    .select()
    .from(groups)
    .where(and(...filters))
    .orderBy(...order)
    .limit(limit + 1)
    .offset((page - 1) * limit);
  return { items: await toCards(db, viewerId, rows.slice(0, limit), now), page, hasMore: rows.length > limit };
}

export async function getGroupRow(db: DbExecutor, slug: string): Promise<GroupRow> {
  const [row] = await db.select().from(groups).where(eq(groups.slug, slug)).limit(1);
  if (!row) throw errors.notFound("Group");
  return row;
}

export async function canSeeGroup(db: DbExecutor, row: GroupRow, viewerId: string | null): Promise<boolean> {
  if (row.visibility === "public") return true;
  const member = await membership(db, row.id, viewerId);
  return member?.status === "active";
}

export async function groupDetail(db: DbExecutor, viewerId: string | null, slug: string, now: Date): Promise<GroupDetailDto> {
  const row = await getGroupRow(db, slug);
  const [summary] = await toCards(db, viewerId, [row], now);
  const owner = (await minis(db, [row.ownerId])).get(row.ownerId) ?? fallbackMini(row.ownerId);
  const canSee = await canSeeGroup(db, row, viewerId);
  let pendingCount = 0;
  if (summary!.myRole === "owner" || summary!.myRole === "admin") {
    const [pending] = await db
      .select({ value: count() })
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, row.id), eq(groupMembers.status, "pending")));
    pendingCount = Number(pending?.value ?? 0);
  }
  return {
    ...summary!,
    members: canSee ? summary!.members : [],
    description: canSee ? row.description : "",
    owner,
    createdAt: row.createdAt.toISOString(),
    pendingCount,
    bannerKey: row.bannerKey,
    avatarKey: row.avatarKey,
    canSee,
  };
}

export async function createGroup(db: DbExecutor, userId: string, input: CreateGroupInput, now: Date): Promise<GroupDetailDto> {
  const bannerKey = await checkKey(db, userId, input.bannerKey, "bannerKey");
  const avatarKey = await checkKey(db, userId, input.avatarKey, "avatarKey");
  const slug = await uniqueSlug(db, slugify(input.name));
  const id = uuidv7(now.getTime());
  await db.insert(groups).values({
    id,
    slug,
    name: input.name,
    tagline: input.tagline,
    description: input.description,
    mode: input.mode,
    interests: [...new Set(input.interests.filter(isInterest))],
    visibility: input.visibility,
    joinPolicy: input.joinPolicy,
    bannerKey: bannerKey ?? null,
    avatarKey: avatarKey ?? null,
    city: input.city ?? null,
    state: input.state ?? null,
    lat: input.lat ?? null,
    lon: input.lon ?? null,
    ownerId: userId,
    memberCount: 1,
    createdAt: now,
    updatedAt: now,
  });
  await db.insert(groupMembers).values({ groupId: id, userId, role: "owner", status: "active", joinedAt: now });
  await awardXp(db, userId, "groupCreated", id, now);
  await checkBadges(db, userId, ["groups"], now);
  await recordActivity(db, { userId, type: "group.created", subjectType: "group", subjectId: id, payload: { title: input.name, slug } });
  return groupDetail(db, userId, slug, now);
}

async function requireAdmin(db: DbExecutor, row: GroupRow, userId: string): Promise<GroupRole> {
  const member = await membership(db, row.id, userId);
  if (!member || member.status !== "active" || member.role === "member") throw errors.forbidden("Only group admins can do that");
  return member.role;
}

export async function updateGroup(db: DbExecutor, userId: string, slug: string, input: Partial<CreateGroupInput>, now: Date): Promise<GroupDetailDto> {
  const row = await getGroupRow(db, slug);
  await requireAdmin(db, row, userId);
  const bannerKey = await checkKey(db, userId, input.bannerKey, "bannerKey");
  const avatarKey = await checkKey(db, userId, input.avatarKey, "avatarKey");
  await db
    .update(groups)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.tagline !== undefined ? { tagline: input.tagline } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.mode !== undefined ? { mode: input.mode } : {}),
      ...(input.interests !== undefined ? { interests: [...new Set(input.interests.filter(isInterest))] } : {}),
      ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
      ...(input.joinPolicy !== undefined ? { joinPolicy: input.joinPolicy } : {}),
      ...(bannerKey !== undefined ? { bannerKey } : {}),
      ...(avatarKey !== undefined ? { avatarKey } : {}),
      ...(input.city !== undefined ? { city: input.city } : {}),
      ...(input.state !== undefined ? { state: input.state } : {}),
      ...(input.lat !== undefined ? { lat: input.lat } : {}),
      ...(input.lon !== undefined ? { lon: input.lon } : {}),
      updatedAt: now,
    })
    .where(eq(groups.id, row.id));
  return groupDetail(db, userId, slug, now);
}

async function recount(db: DbExecutor, groupId: string, now: Date): Promise<number> {
  const [total] = await db
    .select({ value: count() })
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.status, "active")));
  const memberCount = Number(total?.value ?? 0);
  await db.update(groups).set({ memberCount, updatedAt: now }).where(eq(groups.id, groupId));
  return memberCount;
}

export async function joinGroup(db: DbExecutor, userId: string, slug: string, now: Date): Promise<GroupDetailDto> {
  const row = await getGroupRow(db, slug);
  const existing = await membership(db, row.id, userId);
  if (!existing) {
    const status = row.joinPolicy === "open" ? "active" : "pending";
    await db.insert(groupMembers).values({ groupId: row.id, userId, role: "member", status, joinedAt: now }).onConflictDoNothing();
    const admins = await db
      .select({ userId: groupMembers.userId })
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, row.id), inArray(groupMembers.role, ["owner", "admin"])));
    const me = (await minis(db, [userId])).get(userId);
    if (status === "active") {
      await recount(db, row.id, now);
      await awardXp(db, userId, "groupJoined", row.id, now);
      await checkBadges(db, row.ownerId, ["groups"], now);
      await notify(db, { userId: row.ownerId, kind: "group", actorId: userId, title: `${me?.name ?? "Someone"} joined ${row.name}`, href: `/app/groups/${row.slug}?tab=members` }, now);
      await recordActivity(db, { userId, type: "group.joined", subjectType: "group", subjectId: row.id, payload: { title: row.name, slug: row.slug } });
    } else {
      await notifyMany(
        db,
        admins.map((admin) => admin.userId),
        { kind: "group", actorId: userId, title: `${me?.name ?? "Someone"} asked to join ${row.name}`, href: `/app/groups/${row.slug}?tab=members` },
        now,
      );
    }
  }
  return groupDetail(db, userId, slug, now);
}

export async function leaveGroup(db: DbExecutor, userId: string, slug: string, now: Date): Promise<GroupDetailDto> {
  const row = await getGroupRow(db, slug);
  if (row.ownerId === userId) throw errors.unprocessable("OWNER_CANNOT_LEAVE", "Make someone else the owner before leaving");
  await db.delete(groupMembers).where(and(eq(groupMembers.groupId, row.id), eq(groupMembers.userId, userId)));
  await recount(db, row.id, now);
  return groupDetail(db, userId, slug, now);
}

export async function listMembers(db: DbExecutor, viewerId: string | null, slug: string, status: "active" | "pending"): Promise<GroupMemberDto[]> {
  const row = await getGroupRow(db, slug);
  if (!(await canSeeGroup(db, row, viewerId))) throw errors.forbidden("Join this group to see its members");
  if (status === "pending") await requireAdmin(db, row, viewerId ?? "");
  const rows = await db
    .select()
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, row.id), eq(groupMembers.status, status)))
    .orderBy(sql`case ${groupMembers.role} when 'owner' then 0 when 'admin' then 1 else 2 end`, groupMembers.joinedAt)
    .limit(500);
  const people = await cards(db, viewerId, rows.map((member) => member.userId));
  return rows
    .filter((member) => people.has(member.userId))
    .map((member) => ({ person: people.get(member.userId)!, role: member.role, status: member.status, joinedAt: member.joinedAt.toISOString() }));
}

export async function actOnMember(db: DbExecutor, viewerId: string, slug: string, memberId: string, action: "approve" | "remove" | "promote" | "demote", now: Date): Promise<GroupMemberDto[]> {
  const row = await getGroupRow(db, slug);
  const role = await requireAdmin(db, row, viewerId);
  const target = await membership(db, row.id, memberId);
  if (!target) throw errors.notFound("Member");
  if (target.role === "owner") throw errors.forbidden("The owner cannot be changed here");
  if ((action === "promote" || action === "demote") && role !== "owner") throw errors.forbidden("Only the owner can change admins");
  const where = and(eq(groupMembers.groupId, row.id), eq(groupMembers.userId, memberId));
  if (action === "approve") {
    await db.update(groupMembers).set({ status: "active", joinedAt: now }).where(where);
    await awardXp(db, memberId, "groupJoined", row.id, now);
    await notify(db, { userId: memberId, kind: "group", actorId: viewerId, title: `You're in: ${row.name}`, href: `/app/groups/${row.slug}` }, now);
  } else if (action === "remove") {
    await db.delete(groupMembers).where(where);
  } else {
    await db.update(groupMembers).set({ role: action === "promote" ? "admin" : "member" }).where(where);
  }
  await recount(db, row.id, now);
  await checkBadges(db, row.ownerId, ["groups"], now);
  return listMembers(db, viewerId, slug, "active");
}

export async function memberGroupIds(db: DbExecutor, userId: string): Promise<string[]> {
  const rows = await db
    .select({ id: groupMembers.groupId })
    .from(groupMembers)
    .where(and(eq(groupMembers.userId, userId), eq(groupMembers.status, "active")));
  return rows.map((row) => row.id);
}

export async function isActiveMember(db: DbExecutor, groupId: string, userId: string): Promise<{ role: GroupRole } | null> {
  const member = await membership(db, groupId, userId);
  return member?.status === "active" ? { role: member.role } : null;
}
