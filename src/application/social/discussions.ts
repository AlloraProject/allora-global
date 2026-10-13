import { and, asc, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { DiscussionDto, DiscussionKind, ReplyDto } from "@allora-global/shared/contracts";
import type { DbExecutor } from "../../platform/db/client";
import { discussionReplies, discussions, groups, meetups, profiles } from "../../platform/db/schema";
import { errors } from "../../platform/errors";
import { uuidv7 } from "../../platform/ids";
import { recordActivity } from "../activity";
import { canSeeGroup, getGroupRow, isActiveMember } from "./groups";
import { fallbackMini, minis } from "./persons";
import { awardXp, checkBadges, notify, notifyMany } from "./progress";

type DiscussionRow = typeof discussions.$inferSelect;

async function toDtos(db: DbExecutor, viewerId: string | null, rows: DiscussionRow[]): Promise<DiscussionDto[]> {
  if (rows.length === 0) return [];
  const groupIds = [...new Set(rows.map((row) => row.groupId).filter((id): id is string => Boolean(id)))];
  const groupRows = groupIds.length ? await db.select({ id: groups.id, slug: groups.slug, name: groups.name }).from(groups).where(inArray(groups.id, groupIds)) : [];
  const groupBy = new Map(groupRows.map((row) => [row.id, { slug: row.slug, name: row.name }]));
  const people = await minis(db, rows.map((row) => row.authorId));
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    author: people.get(row.authorId) ?? fallbackMini(row.authorId),
    replyCount: row.replyCount,
    pinned: row.pinned,
    lastActivityAt: row.lastActivityAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    group: row.groupId ? (groupBy.get(row.groupId) ?? null) : null,
    meetupId: row.meetupId,
    mine: row.authorId === viewerId,
  }));
}

async function assertCanRead(db: DbExecutor, row: DiscussionRow, viewerId: string | null): Promise<void> {
  if (row.groupId) {
    const [group] = await db.select().from(groups).where(eq(groups.id, row.groupId)).limit(1);
    if (!group || !(await canSeeGroup(db, group, viewerId))) throw errors.notFound("Discussion");
  }
}

export async function groupDiscussions(db: DbExecutor, viewerId: string | null, slug: string): Promise<DiscussionDto[]> {
  const group = await getGroupRow(db, slug);
  if (!(await canSeeGroup(db, group, viewerId))) throw errors.forbidden("Join this group to read its discussions");
  const rows = await db
    .select()
    .from(discussions)
    .where(and(eq(discussions.groupId, group.id), sql`${discussions.meetupId} is null`))
    .orderBy(desc(discussions.pinned), desc(discussions.lastActivityAt))
    .limit(100);
  return toDtos(db, viewerId, rows);
}

export async function recentDiscussions(db: DbExecutor, viewerId: string, groupIds: readonly string[], limit = 10): Promise<DiscussionDto[]> {
  if (groupIds.length === 0) return [];
  const rows = await db
    .select()
    .from(discussions)
    .where(and(inArray(discussions.groupId, [...groupIds]), sql`${discussions.meetupId} is null`))
    .orderBy(desc(discussions.lastActivityAt))
    .limit(limit);
  return toDtos(db, viewerId, rows);
}

export async function createDiscussion(
  db: DbExecutor,
  userId: string,
  slug: string,
  input: { kind: DiscussionKind; title: string; body: string },
  now: Date,
): Promise<DiscussionDto> {
  const group = await getGroupRow(db, slug);
  const member = await isActiveMember(db, group.id, userId);
  if (!member) throw errors.forbidden("Join the group to start a discussion");
  if (input.kind === "announcement" && member.role === "member") throw errors.forbidden("Only admins can post announcements");
  const id = uuidv7(now.getTime());
  const [row] = await db
    .insert(discussions)
    .values({ id, groupId: group.id, authorId: userId, kind: input.kind, title: input.title, body: input.body, pinned: input.kind === "announcement", lastActivityAt: now, createdAt: now })
    .returning();
  await db.update(groups).set({ updatedAt: now }).where(eq(groups.id, group.id));
  await awardXp(db, userId, "discussionStarted", id, now);
  await checkBadges(db, userId, ["discussions"], now);
  await recordActivity(db, { userId, type: "discussion.created", subjectType: "discussion", subjectId: id, payload: { title: input.title, group: group.name } });
  if (input.kind === "announcement") {
    const members = await db.select({ userId: profiles.userId }).from(profiles).where(sql`${profiles.userId} in (select user_id from group_members where group_id = ${group.id} and status = 'active')`);
    await notifyMany(db, members.map((m) => m.userId), { kind: "discussion", actorId: userId, title: `${group.name}: ${input.title}`, href: `/app/discussions/${id}` }, now);
  }
  return (await toDtos(db, userId, [row!]))[0]!;
}

export async function discussionDetail(db: DbExecutor, viewerId: string | null, id: string): Promise<{ discussion: DiscussionDto; replies: ReplyDto[] }> {
  const [row] = await db.select().from(discussions).where(eq(discussions.id, id)).limit(1);
  if (!row) throw errors.notFound("Discussion");
  await assertCanRead(db, row, viewerId);
  const replies = await db.select().from(discussionReplies).where(eq(discussionReplies.discussionId, id)).orderBy(asc(discussionReplies.createdAt)).limit(300);
  const people = await minis(db, replies.map((reply) => reply.authorId));
  return {
    discussion: (await toDtos(db, viewerId, [row]))[0]!,
    replies: replies.map((reply) => ({
      id: reply.id,
      body: reply.body,
      author: people.get(reply.authorId) ?? fallbackMini(reply.authorId),
      createdAt: reply.createdAt.toISOString(),
      mine: reply.authorId === viewerId,
    })),
  };
}

export async function reply(db: DbExecutor, userId: string, id: string, body: string, now: Date): Promise<ReplyDto> {
  const [row] = await db.select().from(discussions).where(eq(discussions.id, id)).limit(1);
  if (!row) throw errors.notFound("Discussion");
  await assertCanRead(db, row, userId);
  if (row.groupId && !row.meetupId && !(await isActiveMember(db, row.groupId, userId))) throw errors.forbidden("Join the group to reply");
  const [author] = await db.select({ name: profiles.displayName }).from(profiles).where(eq(profiles.userId, userId)).limit(1);
  if (!author) throw errors.unprocessable("PROFILE_REQUIRED", "Finish your profile before replying");
  const replyId = uuidv7(now.getTime());
  await db.insert(discussionReplies).values({ id: replyId, discussionId: id, authorId: userId, body, createdAt: now });
  await db
    .update(discussions)
    .set({ replyCount: sql`${discussions.replyCount} + 1`, lastActivityAt: now })
    .where(eq(discussions.id, id));
  await awardXp(db, userId, "replyPosted", id, now);
  const href = row.meetupId ? `/app/meetups/${row.meetupId}#chat` : `/app/discussions/${id}`;
  await notify(db, { userId: row.authorId, kind: "discussion", actorId: userId, title: `${author.name} replied: ${row.title}`, body: body.slice(0, 140), href }, now);
  const people = await minis(db, [userId]);
  return { id: replyId, body, author: people.get(userId) ?? fallbackMini(userId), createdAt: now.toISOString(), mine: true };
}

export async function deleteReply(db: DbExecutor, userId: string, replyId: string): Promise<void> {
  const [row] = await db.select().from(discussionReplies).where(eq(discussionReplies.id, replyId)).limit(1);
  if (!row) throw errors.notFound("Reply");
  if (row.authorId !== userId) throw errors.forbidden("You can only delete your own replies");
  await db.delete(discussionReplies).where(eq(discussionReplies.id, replyId));
  await db
    .update(discussions)
    .set({ replyCount: sql`greatest(${discussions.replyCount} - 1, 0)` })
    .where(eq(discussions.id, row.discussionId));
}

export async function meetupChatId(db: DbExecutor, meetupId: string): Promise<string | null> {
  const [row] = await db
    .select({ id: discussions.id })
    .from(discussions)
    .innerJoin(meetups, eq(meetups.id, discussions.meetupId))
    .where(and(eq(discussions.meetupId, meetupId), isNotNull(discussions.meetupId)))
    .limit(1);
  return row?.id ?? null;
}
