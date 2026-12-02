import { and, desc, eq, inArray, lt, ne, or, sql } from "drizzle-orm";
import { resolvePortrait } from "@allora-global/shared/field";
import type { DbExecutor } from "../../platform/db/client";
import { blocks, conversationMembers, conversations, follows, messages, profiles, user } from "../../platform/db/schema";
import { privacyOf } from "./persons";
import { errors } from "../../platform/errors";
import { uuidv7 } from "../../platform/ids";

const PAGE = 40;
const SEP = "\u001f";

export interface ConversationItem {
  id: string;
  updatedAt: string;
  unread: boolean;
  other: { handle: string; name: string; portrait: string };
  last: { body: string; createdAt: string; mine: boolean } | null;
}

export interface MessageItem {
  id: string;
  body: string;
  createdAt: string;
  mine: boolean;
  senderHandle: string;
  senderName: string;
  portrait: string;
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}${SEP}${b}` : `${b}${SEP}${a}`;
}

async function isBlocked(db: DbExecutor, a: string, b: string): Promise<boolean> {
  const [row] = await db
    .select({ blockerId: blocks.blockerId })
    .from(blocks)
    .where(or(and(eq(blocks.blockerId, a), eq(blocks.blockedId, b)), and(eq(blocks.blockerId, b), eq(blocks.blockedId, a))))
    .limit(1);
  return Boolean(row);
}

async function assertMember(db: DbExecutor, conversationId: string, userId: string): Promise<void> {
  const [member] = await db
    .select({ userId: conversationMembers.userId })
    .from(conversationMembers)
    .where(and(eq(conversationMembers.conversationId, conversationId), eq(conversationMembers.userId, userId)))
    .limit(1);
  if (!member) throw errors.notFound("Conversation");
}

export async function listConversations(db: DbExecutor, userId: string): Promise<ConversationItem[]> {
  const mine = await db.select().from(conversationMembers).where(eq(conversationMembers.userId, userId));
  if (mine.length === 0) return [];
  const ids = mine.map((row) => row.conversationId);
  const others = await db
    .select({
      conversationId: conversationMembers.conversationId,
      userId: conversationMembers.userId,
      handle: profiles.handle,
      displayName: profiles.displayName,
      avatarKey: profiles.avatarKey,
      isDemo: profiles.isDemo,
    })
    .from(conversationMembers)
    .innerJoin(profiles, eq(profiles.userId, conversationMembers.userId))
    .where(and(inArray(conversationMembers.conversationId, ids), ne(conversationMembers.userId, userId)));

  const blockedIds = new Set<string>();
  if (others.length > 0) {
    const related = await db
      .select({ blockerId: blocks.blockerId, blockedId: blocks.blockedId })
      .from(blocks)
      .where(or(eq(blocks.blockerId, userId), eq(blocks.blockedId, userId)));
    for (const row of related) blockedIds.add(row.blockerId === userId ? row.blockedId : row.blockerId);
  }

  const lastRows = await db.execute<{ id: string; conversation_id: string; sender_id: string; body: string; created_at: Date | string }>(sql`
    select distinct on (conversation_id) id, conversation_id, sender_id, body, created_at
    from messages
    where conversation_id in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})
    order by conversation_id, created_at desc
  `);

  const lastByConversation = new Map(lastRows.rows.map((row) => [row.conversation_id, row]));
  const readByConversation = new Map(mine.map((row) => [row.conversationId, row.lastReadAt]));
  const updated = await db.select({ id: conversations.id, updatedAt: conversations.updatedAt }).from(conversations).where(inArray(conversations.id, ids));
  const updatedAt = new Map(updated.map((row) => [row.id, row.updatedAt]));

  const items: ConversationItem[] = [];
  for (const other of others) {
    if (other.isDemo || blockedIds.has(other.userId)) continue;
    const last = lastByConversation.get(other.conversationId);
    const lastAt = last ? new Date(last.created_at) : null;
    const readAt = readByConversation.get(other.conversationId) ?? null;
    const unread = Boolean(last && last.sender_id !== userId && lastAt && (!readAt || lastAt > readAt));
    items.push({
      id: other.conversationId,
      updatedAt: (updatedAt.get(other.conversationId) ?? lastAt ?? new Date(0)).toISOString(),
      unread,
      other: {
        handle: other.handle,
        name: other.displayName,
        portrait: resolvePortrait(other.handle, other.avatarKey) ?? "",
      },
      last: last && lastAt
        ? { body: last.body.length > 160 ? `${last.body.slice(0, 157)}…` : last.body, createdAt: lastAt.toISOString(), mine: last.sender_id === userId }
        : null,
    });
  }
  items.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  return items;
}

export async function openDirect(db: DbExecutor, userId: string, handle: string, now: Date): Promise<ConversationItem> {
  const [other] = await db.select().from(profiles).where(eq(profiles.handle, handle)).limit(1);
  if (!other) throw errors.notFound("Member");
  if (other.userId === userId) throw errors.validation("You cannot message yourself");
  if (other.isDemo) throw errors.unprocessable("NOT_MESSAGEABLE", "That profile cannot receive messages");
  if (other.isShowcase) throw errors.unprocessable("NOT_MESSAGEABLE", "Showcase members do not receive messages");
  if (await isBlocked(db, userId, other.userId)) throw errors.forbidden("You cannot message this person");
  const audience = privacyOf(other).messages;
  if (audience === "nobody") throw errors.forbidden("This member is not taking messages");
  if (audience === "following") {
    const [followsBack] = await db
      .select({ id: follows.followerId })
      .from(follows)
      .where(and(eq(follows.followerId, other.userId), eq(follows.followeeId, userId)))
      .limit(1);
    const [existing] = await db.select({ id: conversations.id }).from(conversations).where(eq(conversations.pairKey, pairKey(userId, other.userId))).limit(1);
    if (!followsBack && !existing) throw errors.forbidden("This member only takes messages from people they follow");
  }

  const key = pairKey(userId, other.userId);
  const id = uuidv7(now.getTime());
  await db.insert(conversations).values({ id, pairKey: key, createdAt: now, updatedAt: now }).onConflictDoNothing();
  const [conversation] = await db.select().from(conversations).where(eq(conversations.pairKey, key)).limit(1);
  if (!conversation) throw errors.notFound("Conversation");
  await db
    .insert(conversationMembers)
    .values([
      { conversationId: conversation.id, userId, lastReadAt: now },
      { conversationId: conversation.id, userId: other.userId, lastReadAt: null },
    ])
    .onConflictDoNothing();

  const [existing] = (await listConversations(db, userId)).filter((item) => item.id === conversation.id);
  if (existing) return existing;
  return {
    id: conversation.id,
    updatedAt: conversation.updatedAt.toISOString(),
    unread: false,
    other: { handle: other.handle, name: other.displayName, portrait: resolvePortrait(other.handle, other.avatarKey) ?? "" },
    last: null,
  };
}

export async function inviteToEvent(
  db: DbExecutor,
  userId: string,
  input: { handle: string; title: string; when: string; note: string },
  now: Date,
): Promise<ConversationItem> {
  const conversation = await openDirect(db, userId, input.handle, now);
  const lines = [`Event: ${input.title}`, `When: ${input.when}`];
  if (input.note) lines.push(input.note);
  await sendMessage(db, userId, conversation.id, lines.join("\n"), now);
  return { ...conversation, last: { body: lines.join("\n"), createdAt: now.toISOString(), mine: true } };
}

export async function listMessages(
  db: DbExecutor,
  userId: string,
  conversationId: string,
  cursor: string | undefined,
): Promise<{ items: MessageItem[]; nextCursor: string | null }> {
  await assertMember(db, conversationId, userId);
  const parts = cursor?.split(SEP);
  const beforeAt = parts?.[0] ? new Date(parts[0]) : null;
  const beforeId = parts?.[1];
  const older =
    beforeAt && beforeId && !Number.isNaN(beforeAt.getTime())
      ? or(lt(messages.createdAt, beforeAt), and(eq(messages.createdAt, beforeAt), lt(messages.id, beforeId)))
      : undefined;

  const rows = await db
    .select({
      id: messages.id,
      body: messages.body,
      createdAt: messages.createdAt,
      senderId: messages.senderId,
      handle: profiles.handle,
      displayName: profiles.displayName,
      avatarKey: profiles.avatarKey,
      userName: user.name,
    })
    .from(messages)
    .innerJoin(user, eq(user.id, messages.senderId))
    .leftJoin(profiles, eq(profiles.userId, messages.senderId))
    .where(older ? and(eq(messages.conversationId, conversationId), older) : eq(messages.conversationId, conversationId))
    .orderBy(desc(messages.createdAt), desc(messages.id))
    .limit(PAGE + 1);

  const page = rows.slice(0, PAGE).reverse();
  const oldest = page[0];
  return {
    items: page.map((row) => {
      const handle = row.handle || "member";
      return {
        id: row.id,
        body: row.body,
        createdAt: row.createdAt.toISOString(),
        mine: row.senderId === userId,
        senderHandle: handle,
        senderName: row.displayName || row.userName,
        portrait: resolvePortrait(handle, row.avatarKey) ?? "",
      };
    }),
    nextCursor: rows.length > PAGE && oldest ? `${oldest.createdAt.toISOString()}${SEP}${oldest.id}` : null,
  };
}

export async function sendMessage(db: DbExecutor, userId: string, conversationId: string, body: string, now: Date): Promise<MessageItem> {
  await assertMember(db, conversationId, userId);
  const [other] = await db
    .select({ userId: conversationMembers.userId })
    .from(conversationMembers)
    .where(and(eq(conversationMembers.conversationId, conversationId), ne(conversationMembers.userId, userId)))
    .limit(1);
  if (other && (await isBlocked(db, userId, other.userId))) throw errors.forbidden("You cannot message this person");

  const [account] = await db.select({ name: user.name }).from(user).where(eq(user.id, userId)).limit(1);
  if (!account) throw errors.unauthorized();
  const [profile] = await db
    .select({ handle: profiles.handle, displayName: profiles.displayName, avatarKey: profiles.avatarKey })
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);

  const [row] = await db.insert(messages).values({ id: uuidv7(now.getTime()), conversationId, senderId: userId, body, createdAt: now }).returning();
  await db.update(conversations).set({ updatedAt: now }).where(eq(conversations.id, conversationId));
  const handle = profile?.handle || "member";
  return {
    id: row!.id,
    body: row!.body,
    createdAt: row!.createdAt.toISOString(),
    mine: true,
    senderHandle: handle,
    senderName: profile?.displayName || account.name,
    portrait: resolvePortrait(handle, profile?.avatarKey) ?? "",
  };
}

export async function markRead(db: DbExecutor, userId: string, conversationId: string, now: Date): Promise<void> {
  await assertMember(db, conversationId, userId);
  await db
    .update(conversationMembers)
    .set({ lastReadAt: now })
    .where(and(eq(conversationMembers.conversationId, conversationId), eq(conversationMembers.userId, userId)));
}
