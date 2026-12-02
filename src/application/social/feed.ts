import { and, desc, eq, gt, inArray, lt, or, sql } from "drizzle-orm";
import { FEED_WINDOW_HOURS, feedScore, resolvePortrait } from "@allora-global/shared/field";
import type { DbExecutor } from "../../platform/db/client";
import { communityPosts, fieldPeople, postComments, postLikes, profiles, user } from "../../platform/db/schema";
import { errors } from "../../platform/errors";
import { uuidv7 } from "../../platform/ids";

const PAGE_DEFAULT = 15;
const PAGE_MAX = 30;
const RANK_WINDOW = 400;
const SEP = "\u001f";

export interface FeedItem {
  id: string;
  authorName: string;
  authorHandle: string;
  portrait: string;
  body: string;
  stateName: string | null;
  city: string | null;
  createdAt: string;
  likeCount: number;
  commentCount: number;
  likedByMe: boolean;
  mine: boolean;
}

export interface CommentItem {
  id: string;
  authorName: string;
  authorHandle: string;
  portrait: string;
  body: string;
  createdAt: string;
  mine: boolean;
}

interface FeedRow {
  id: string;
  userId: string | null;
  authorName: string;
  authorHandle: string;
  body: string;
  stateName: string | null;
  city: string | null;
  likeCount: number;
  commentCount: number;
  createdAt: Date;
  avatarKey: string | null;
  fieldPortrait: string | null;
}

function pageSize(limit: number | undefined): number {
  if (!limit) return PAGE_DEFAULT;
  return Math.min(PAGE_MAX, Math.max(1, Math.floor(limit)));
}

function encodeCursor(parts: string[]): string {
  return Buffer.from(parts.join(SEP), "utf8").toString("base64url");
}

function decodeCursor(cursor: string | undefined): string[] | null {
  if (!cursor) return null;
  try {
    const text = Buffer.from(cursor, "base64url").toString("utf8");
    const parts = text.split(SEP);
    return parts.length >= 2 ? parts : null;
  } catch {
    return null;
  }
}

function toItem(row: FeedRow, liked: boolean, viewerId: string | null): FeedItem {
  return {
    id: row.id,
    authorName: row.authorName,
    authorHandle: row.authorHandle,
    portrait: resolvePortrait(row.authorHandle, row.fieldPortrait ?? row.avatarKey) ?? "",
    body: row.body,
    stateName: row.stateName,
    city: row.city,
    createdAt: row.createdAt.toISOString(),
    likeCount: row.likeCount,
    commentCount: row.commentCount,
    likedByMe: liked,
    mine: viewerId !== null && row.userId === viewerId,
  };
}

async function withLikes(db: DbExecutor, rows: FeedRow[], viewerId: string | null): Promise<FeedItem[]> {
  if (rows.length === 0) return [];
  const liked = new Set<string>();
  if (viewerId) {
    const marks = await db
      .select({ postId: postLikes.postId })
      .from(postLikes)
      .where(and(eq(postLikes.userId, viewerId), inArray(postLikes.postId, rows.map((row) => row.id))));
    for (const mark of marks) liked.add(mark.postId);
  }
  return rows.map((row) => toItem(row, liked.has(row.id), viewerId));
}

const feedSelection = {
  id: communityPosts.id,
  userId: communityPosts.userId,
  authorName: communityPosts.authorName,
  authorHandle: communityPosts.authorHandle,
  body: communityPosts.body,
  stateName: communityPosts.stateName,
  city: communityPosts.city,
  likeCount: communityPosts.likeCount,
  commentCount: communityPosts.commentCount,
  createdAt: communityPosts.createdAt,
  avatarKey: profiles.avatarKey,
  fieldPortrait: fieldPeople.portrait,
};

function feedQuery(db: DbExecutor) {
  return db.select(feedSelection).from(communityPosts).leftJoin(profiles, eq(profiles.userId, communityPosts.userId)).leftJoin(fieldPeople, eq(fieldPeople.id, communityPosts.fieldPersonId));
}

export async function listFeed(
  db: DbExecutor,
  viewerId: string | null,
  input: { sort: "top" | "latest"; cursor?: string; limit?: number },
  now: Date,
): Promise<{ sort: "top" | "latest"; items: FeedItem[]; nextCursor: string | null }> {
  const limit = pageSize(input.limit);
  if (input.sort === "latest") return { sort: "latest", ...(await latestPage(db, viewerId, input.cursor, limit)) };
  return { sort: "top", ...(await topPage(db, viewerId, input.cursor, limit, now)) };
}

async function latestPage(db: DbExecutor, viewerId: string | null, cursor: string | undefined, limit: number) {
  const parts = decodeCursor(cursor);
  const at = parts?.[0] ? new Date(parts[0]) : null;
  const id = parts?.[1];
  const filters = [];
  if (at && id && !Number.isNaN(at.getTime())) {
    filters.push(or(lt(communityPosts.createdAt, at), and(eq(communityPosts.createdAt, at), lt(communityPosts.id, id))));
  }
  const base = feedQuery(db).orderBy(desc(communityPosts.createdAt), desc(communityPosts.id)).limit(limit + 1);
  const rows = filters.length ? await base.where(and(...filters)!) : await base;
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return {
    items: await withLikes(db, page, viewerId),
    nextCursor: rows.length > limit && last ? encodeCursor([last.createdAt.toISOString(), last.id]) : null,
  };
}

async function topPage(db: DbExecutor, viewerId: string | null, cursor: string | undefined, limit: number, now: Date) {
  const since = new Date(now.getTime() - FEED_WINDOW_HOURS * 3_600_000);
  const rows = await feedQuery(db).where(gt(communityPosts.createdAt, since)).orderBy(desc(communityPosts.createdAt)).limit(RANK_WINDOW);
  const scored = rows
    .map((row) => ({
      row,
      score: feedScore({
        likes: row.likeCount,
        comments: row.commentCount,
        ageHours: (now.getTime() - row.createdAt.getTime()) / 3_600_000,
      }),
    }))
    .sort((a, b) => b.score - a.score || b.row.createdAt.getTime() - a.row.createdAt.getTime() || (a.row.id < b.row.id ? 1 : -1));

  const parts = decodeCursor(cursor);
  const cursorId = parts?.[1];
  const found = cursorId ? scored.findIndex((entry) => entry.row.id === cursorId) : -1;
  const start = found >= 0 ? found + 1 : 0;
  const page = scored.slice(start, start + limit);
  const last = page[page.length - 1];
  const more = start + limit < scored.length;
  return {
    items: await withLikes(db, page.map((entry) => entry.row), viewerId),
    nextCursor: more && last ? encodeCursor([last.score.toFixed(8), last.row.id]) : null,
  };
}

export async function createPost(
  db: DbExecutor,
  userId: string,
  input: { body: string; stateName?: string | null; city?: string | null },
  now: Date,
): Promise<FeedItem> {
  const [account] = await db.select({ name: user.name, email: user.email }).from(user).where(eq(user.id, userId)).limit(1);
  if (!account) throw errors.unauthorized();
  const [profile] = await db
    .select({ handle: profiles.handle, displayName: profiles.displayName, avatarKey: profiles.avatarKey })
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);
  const handle = profile?.handle || account.email.split("@")[0] || "member";
  const [row] = await db
    .insert(communityPosts)
    .values({
      id: uuidv7(now.getTime()),
      userId,
      fieldPersonId: null,
      authorName: profile?.displayName || account.name,
      authorHandle: handle,
      body: input.body,
      stateName: input.stateName ?? null,
      city: input.city ?? null,
      likeCount: 0,
      commentCount: 0,
      createdAt: now,
    })
    .returning();
  const saved = row!;
  return toItem(
    {
      id: saved.id,
      userId: saved.userId,
      authorName: saved.authorName,
      authorHandle: saved.authorHandle,
      body: saved.body,
      stateName: saved.stateName,
      city: saved.city,
      likeCount: saved.likeCount,
      commentCount: saved.commentCount,
      createdAt: saved.createdAt,
      avatarKey: profile?.avatarKey ?? null,
      fieldPortrait: null,
    },
    false,
    userId,
  );
}

export async function deletePost(db: DbExecutor, userId: string, postId: string): Promise<void> {
  const [post] = await db.select({ owner: communityPosts.userId }).from(communityPosts).where(eq(communityPosts.id, postId)).limit(1);
  if (!post) throw errors.notFound("Post");
  if (post.owner !== userId) throw errors.forbidden("You can delete only your own posts");
  await db.delete(communityPosts).where(eq(communityPosts.id, postId));
}

export async function toggleLike(db: DbExecutor, userId: string, postId: string, now: Date): Promise<{ liked: boolean; likeCount: number }> {
  return db.transaction(async (tx) => {
    const [post] = await tx.select({ id: communityPosts.id }).from(communityPosts).where(eq(communityPosts.id, postId)).limit(1);
    if (!post) throw errors.notFound("Post");
    const inserted = await tx.insert(postLikes).values({ postId, userId, createdAt: now }).onConflictDoNothing().returning({ postId: postLikes.postId });
    if (inserted.length > 0) {
      const [updated] = await tx
        .update(communityPosts)
        .set({ likeCount: sql`${communityPosts.likeCount} + 1` })
        .where(eq(communityPosts.id, postId))
        .returning({ likeCount: communityPosts.likeCount });
      return { liked: true, likeCount: updated?.likeCount ?? 1 };
    }
    await tx.delete(postLikes).where(and(eq(postLikes.postId, postId), eq(postLikes.userId, userId)));
    const [updated] = await tx
      .update(communityPosts)
      .set({ likeCount: sql`greatest(${communityPosts.likeCount} - 1, 0)` })
      .where(eq(communityPosts.id, postId))
      .returning({ likeCount: communityPosts.likeCount });
    return { liked: false, likeCount: updated?.likeCount ?? 0 };
  });
}

function commentItem(
  row: { id: string; body: string; createdAt: Date; userId: string; handle: string | null; displayName: string | null; avatarKey: string | null; userName: string },
  viewerId: string,
): CommentItem {
  const handle = row.handle || "member";
  return {
    id: row.id,
    authorName: row.displayName || row.userName,
    authorHandle: handle,
    portrait: resolvePortrait(handle, row.avatarKey) ?? "",
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    mine: row.userId === viewerId,
  };
}

export async function listComments(db: DbExecutor, postId: string, viewerId: string | null): Promise<CommentItem[]> {
  const [post] = await db.select({ id: communityPosts.id }).from(communityPosts).where(eq(communityPosts.id, postId)).limit(1);
  if (!post) throw errors.notFound("Post");
  const rows = await db
    .select({
      id: postComments.id,
      body: postComments.body,
      createdAt: postComments.createdAt,
      userId: postComments.userId,
      handle: profiles.handle,
      displayName: profiles.displayName,
      avatarKey: profiles.avatarKey,
      userName: user.name,
    })
    .from(postComments)
    .innerJoin(user, eq(user.id, postComments.userId))
    .leftJoin(profiles, eq(profiles.userId, postComments.userId))
    .where(eq(postComments.postId, postId))
    .orderBy(desc(postComments.createdAt))
    .limit(40);
  const viewer = viewerId ?? "";
  return rows.reverse().map((row) => commentItem(row, viewer));
}

export async function addComment(db: DbExecutor, userId: string, postId: string, body: string, now: Date): Promise<CommentItem> {
  return db.transaction(async (tx) => {
    const [post] = await tx.select({ id: communityPosts.id }).from(communityPosts).where(eq(communityPosts.id, postId)).limit(1);
    if (!post) throw errors.notFound("Post");
    const [account] = await tx.select({ name: user.name }).from(user).where(eq(user.id, userId)).limit(1);
    if (!account) throw errors.unauthorized();
    const [profile] = await tx
      .select({ handle: profiles.handle, displayName: profiles.displayName, avatarKey: profiles.avatarKey })
      .from(profiles)
      .where(eq(profiles.userId, userId))
      .limit(1);
    const [row] = await tx
      .insert(postComments)
      .values({ id: uuidv7(now.getTime()), postId, userId, body, createdAt: now })
      .returning();
    await tx
      .update(communityPosts)
      .set({ commentCount: sql`${communityPosts.commentCount} + 1` })
      .where(eq(communityPosts.id, postId));
    return commentItem(
      {
        id: row!.id,
        body: row!.body,
        createdAt: row!.createdAt,
        userId,
        handle: profile?.handle ?? null,
        displayName: profile?.displayName ?? null,
        avatarKey: profile?.avatarKey ?? null,
        userName: account.name,
      },
      userId,
    );
  });
}

export async function deleteComment(db: DbExecutor, userId: string, commentId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [comment] = await tx.select().from(postComments).where(eq(postComments.id, commentId)).limit(1);
    if (!comment) throw errors.notFound("Comment");
    if (comment.userId !== userId) throw errors.forbidden("You can delete only your own comments");
    await tx.delete(postComments).where(eq(postComments.id, commentId));
    await tx
      .update(communityPosts)
      .set({ commentCount: sql`greatest(${communityPosts.commentCount} - 1, 0)` })
      .where(eq(communityPosts.id, comment.postId));
  });
}
