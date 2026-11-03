import { and, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type { CreateOfferInput, OfferDto } from "@allora-global/shared/contracts";
import type { GuildMode } from "@allora-global/shared/domain";
import { isInterest } from "@allora-global/shared/social";
import type { DbExecutor } from "../../platform/db/client";
import { offers, profiles } from "../../platform/db/schema";
import { errors } from "../../platform/errors";
import { uuidv7 } from "../../platform/ids";
import { recordActivity } from "../activity";
import { openDirect, sendMessage } from "./chat";
import { audienceAllows, isBlockedEitherWay } from "./people";
import { escapeLike, fallbackMini, minis, privacyOf } from "./persons";
import { awardXp, checkBadges, notify } from "./progress";

type OfferRow = typeof offers.$inferSelect;

async function toDtos(db: DbExecutor, viewerId: string | null, rows: OfferRow[]): Promise<OfferDto[]> {
  if (rows.length === 0) return [];
  const people = await minis(db, rows.flatMap((row) => [row.fromUserId, ...(row.toUserId ? [row.toUserId] : [])]));
  const authors = [...new Set(rows.map((row) => row.fromUserId))];
  const showcase = new Set(
    (await db.select({ id: profiles.userId }).from(profiles).where(and(inArray(profiles.userId, authors), eq(profiles.isShowcase, true)))).map((row) => row.id),
  );
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    mode: row.mode,
    interests: row.interests,
    whenText: row.whenText,
    placeLabel: row.placeLabel,
    city: row.city,
    state: row.state,
    price: row.price,
    status: row.status,
    from: people.get(row.fromUserId) ?? fallbackMini(row.fromUserId),
    to: row.toUserId ? (people.get(row.toUserId) ?? fallbackMini(row.toUserId)) : null,
    responseCount: row.responseCount,
    conversationId: viewerId && (row.fromUserId === viewerId || row.toUserId === viewerId) ? row.conversationId : null,
    createdAt: row.createdAt.toISOString(),
    respondedAt: row.respondedAt?.toISOString() ?? null,
    mine: row.fromUserId === viewerId,
    isShowcase: showcase.has(row.fromUserId),
  }));
}

export interface OfferQuery {
  kind?: "offer" | "request";
  mode?: string;
  interest?: string;
  state?: string;
  q?: string;
  page?: number;
}

export async function listBoard(db: DbExecutor, viewerId: string | null, query: OfferQuery): Promise<{ items: OfferDto[]; page: number; hasMore: boolean }> {
  const limit = 24;
  const page = Math.max(1, query.page ?? 1);
  const filters: SQL[] = [isNull(offers.toUserId), eq(offers.status, "open")];
  if (query.kind) filters.push(eq(offers.kind, query.kind));
  if (query.mode) filters.push(eq(offers.mode, query.mode as GuildMode));
  if (query.interest) filters.push(sql`${offers.interests} @> array[${query.interest}]::text[]`);
  if (query.state) filters.push(eq(offers.state, query.state));
  if (query.q) {
    const like = `%${escapeLike(query.q.trim())}%`;
    filters.push(or(ilike(offers.title, like), ilike(offers.body, like), ilike(offers.placeLabel, like))!);
  }
  const rows = await db
    .select()
    .from(offers)
    .where(and(...filters))
    .orderBy(desc(offers.createdAt))
    .limit(limit + 1)
    .offset((page - 1) * limit);
  return { items: await toDtos(db, viewerId, rows.slice(0, limit)), page, hasMore: rows.length > limit };
}

export async function inbox(db: DbExecutor, userId: string): Promise<{ incoming: OfferDto[]; outgoing: OfferDto[]; posts: OfferDto[] }> {
  const incoming = await db.select().from(offers).where(eq(offers.toUserId, userId)).orderBy(desc(offers.createdAt)).limit(100);
  const outgoing = await db
    .select()
    .from(offers)
    .where(and(eq(offers.fromUserId, userId), sql`${offers.toUserId} is not null`))
    .orderBy(desc(offers.createdAt))
    .limit(100);
  const posts = await db
    .select()
    .from(offers)
    .where(and(eq(offers.fromUserId, userId), isNull(offers.toUserId)))
    .orderBy(desc(offers.createdAt))
    .limit(100);
  return { incoming: await toDtos(db, userId, incoming), outgoing: await toDtos(db, userId, outgoing), posts: await toDtos(db, userId, posts) };
}

export async function createOffer(db: DbExecutor, userId: string, input: CreateOfferInput, now: Date): Promise<OfferDto> {
  const [sender] = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
  if (!sender) throw errors.unprocessable("PROFILE_REQUIRED", "Finish your profile before posting offers");
  let toUserId: string | null = null;
  if (input.toHandle) {
    const [target] = await db.select().from(profiles).where(eq(profiles.handle, input.toHandle)).limit(1);
    if (!target || target.isDemo) throw errors.notFound("Member");
    if (target.userId === userId) throw errors.badRequest("You cannot send an offer to yourself");
    if (target.isShowcase) throw errors.unprocessable("NOT_REACHABLE", "Showcase members do not take offers");
    if (await isBlockedEitherWay(db, userId, target.userId)) throw errors.forbidden("You cannot send offers to this person");
    if (!(await audienceAllows(db, userId, target, privacyOf(target).offers))) throw errors.forbidden("This member is not taking offers from you right now");
    toUserId = target.userId;
  }
  const id = uuidv7(now.getTime());
  const [row] = await db
    .insert(offers)
    .values({
      id,
      fromUserId: userId,
      toUserId,
      kind: input.kind,
      title: input.title,
      body: input.body,
      mode: input.mode,
      interests: [...new Set(input.interests.filter(isInterest))],
      whenText: input.whenText,
      placeLabel: input.placeLabel,
      city: input.city ?? null,
      state: input.state ?? null,
      price: input.price,
      meetupId: input.meetupId ?? null,
      createdAt: now,
    })
    .returning();
  await awardXp(db, userId, "offerMade", `${now.toISOString().slice(0, 10)}`, now);
  if (toUserId) {
    await notify(
      db,
      { userId: toUserId, kind: "offer", actorId: userId, title: `${sender.displayName} sent you ${input.kind === "offer" ? "an offer" : "a request"}: ${input.title}`, href: "/app/offers?tab=inbox" },
      now,
    );
  }
  await recordActivity(db, { userId, type: "offer.created", subjectType: "offer", subjectId: id, payload: { title: input.title, kind: input.kind } });
  return (await toDtos(db, userId, [row!]))[0]!;
}

async function getOffer(db: DbExecutor, id: string): Promise<OfferRow> {
  const [row] = await db.select().from(offers).where(eq(offers.id, id)).limit(1);
  if (!row) throw errors.notFound("Offer");
  return row;
}

/** Answer a board post: opens a conversation with the poster and sends the first message. */
export async function respondToPost(db: DbExecutor, userId: string, id: string, message: string, now: Date): Promise<{ conversationId: string }> {
  const row = await getOffer(db, id);
  if (row.toUserId || row.status !== "open") throw errors.unprocessable("OFFER_CLOSED", "This post is no longer open");
  if (row.fromUserId === userId) throw errors.badRequest("This is your own post");
  const [poster] = await db.select().from(profiles).where(eq(profiles.userId, row.fromUserId)).limit(1);
  if (!poster) throw errors.notFound("Member");
  if (poster.isShowcase) throw errors.unprocessable("NOT_REACHABLE", "Showcase members do not take replies. Post your own and people nearby will see it.");
  const conversation = await openDirect(db, userId, poster.handle, now);
  await sendMessage(db, userId, conversation.id, `Re: ${row.title}\n${message}`, now);
  await db
    .update(offers)
    .set({ responseCount: sql`${offers.responseCount} + 1` })
    .where(eq(offers.id, id));
  const [me] = await db.select({ name: profiles.displayName }).from(profiles).where(eq(profiles.userId, userId)).limit(1);
  await notify(db, { userId: row.fromUserId, kind: "offer_reply", actorId: userId, title: `${me?.name ?? "Someone"} answered: ${row.title}`, href: `/app/messages?c=${conversation.id}` }, now);
  return { conversationId: conversation.id };
}

export async function answerOffer(db: DbExecutor, userId: string, id: string, answer: "accept" | "decline", now: Date): Promise<OfferDto> {
  const row = await getOffer(db, id);
  if (row.toUserId !== userId) throw errors.forbidden("Only the person this was sent to can answer it");
  if (row.status !== "open") throw errors.unprocessable("OFFER_CLOSED", "This offer was already answered");
  let conversationId: string | null = null;
  if (answer === "accept") {
    const [sender] = await db.select({ handle: profiles.handle }).from(profiles).where(eq(profiles.userId, row.fromUserId)).limit(1);
    if (sender) {
      const conversation = await openDirect(db, userId, sender.handle, now);
      conversationId = conversation.id;
      await sendMessage(db, userId, conversation.id, `Accepted: ${row.title}`, now);
    }
  }
  const [updated] = await db
    .update(offers)
    .set({ status: answer === "accept" ? "accepted" : "declined", respondedAt: now, conversationId })
    .where(eq(offers.id, id))
    .returning();
  const [me] = await db.select({ name: profiles.displayName }).from(profiles).where(eq(profiles.userId, userId)).limit(1);
  await notify(
    db,
    {
      userId: row.fromUserId,
      kind: "offer_answer",
      actorId: userId,
      title: `${me?.name ?? "They"} ${answer === "accept" ? "accepted" : "declined"}: ${row.title}`,
      href: conversationId ? `/app/messages?c=${conversationId}` : "/app/offers?tab=inbox",
    },
    now,
  );
  if (answer === "accept") {
    await awardXp(db, row.fromUserId, "offerAccepted", id, now);
    await checkBadges(db, row.fromUserId, ["offers"], now);
  }
  await recordActivity(db, { userId, type: "offer.answered", subjectType: "offer", subjectId: id, payload: { title: row.title, answer } });
  return (await toDtos(db, userId, [updated!]))[0]!;
}

export async function closeOffer(db: DbExecutor, userId: string, id: string, now: Date): Promise<OfferDto> {
  const row = await getOffer(db, id);
  if (row.fromUserId !== userId) throw errors.forbidden("Only the author can close this");
  if (row.status !== "open") throw errors.unprocessable("OFFER_CLOSED", "This is already closed");
  const [updated] = await db
    .update(offers)
    .set({ status: row.toUserId ? "withdrawn" : "closed", respondedAt: now })
    .where(eq(offers.id, id))
    .returning();
  return (await toDtos(db, userId, [updated!]))[0]!;
}

export async function openOffersFor(db: DbExecutor, userIds: readonly string[]): Promise<number> {
  if (userIds.length === 0) return 0;
  const rows = await db
    .select({ id: offers.id })
    .from(offers)
    .where(and(inArray(offers.toUserId, [...userIds]), eq(offers.status, "open")));
  return rows.length;
}
