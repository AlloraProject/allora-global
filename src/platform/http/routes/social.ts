/**
 * People, groups, meetups with calls, discussions, offers, notifications, leaderboards and search.
 * Reads are open to visitors where the content is public; every write needs a session.
 */
import { z } from "zod";
import {
  callSchema,
  createDiscussionSchema,
  createGroupSchema,
  createMeetupSchema,
  createOfferSchema,
  memberActionSchema,
  offerReplySchema,
  replySchema,
  rsvpSchema,
  updateGroupSchema,
  uploadSchema,
} from "@allora-global/shared/contracts";
import { GUILD_MODES } from "@allora-global/shared/domain";
import { leaderboard, publicStats, search } from "../../../application/social/boards";
import { createDiscussion, deleteReply, discussionDetail, groupDiscussions, recentDiscussions, reply as postReply } from "../../../application/social/discussions";
import { actOnMember, createGroup, groupDetail, joinGroup, leaveGroup, listGroups, listMembers, memberGroupIds, updateGroup } from "../../../application/social/groups";
import { readUpload, saveUpload } from "../../../application/social/media";
import { cancelMeetup, createMeetup, listMeetups, makeCall, meetupDetail, myCalls, rsvp, updateMeetup } from "../../../application/social/meetups";
import { answerOffer, closeOffer, createOffer, inbox, listBoard, respondToPost } from "../../../application/social/offers";
import { connections, follow, listPeople, profileView, suggestPeople, unfollow } from "../../../application/social/people";
import { fallbackMini, minis } from "../../../application/social/persons";
import { listNotifications, markNotificationsRead, progressFor, unreadNotifications } from "../../../application/social/progress";
import { currentUser, userId } from "../requestContext";
import { typed, type RouteContext } from "./context";
import type { FastifyInstance, FastifyRequest } from "fastify";

const page = z.coerce.number().int().min(1).max(500).optional();
const text = z.string().trim().max(80).optional();
const handleParam = z.object({ handle: z.string().trim().toLowerCase().min(2).max(40) });
const slugParam = z.object({ slug: z.string().trim().min(2).max(80) });
const idParam = z.object({ id: z.string().min(1).max(80) });

export async function socialRoutes(instance: FastifyInstance, { deps, guard, auth }: RouteContext) {
  const app = typed(instance);
  const db = deps.db;
  const now = () => deps.clock.now();
  const viewer = async (request: FastifyRequest) => (await currentUser(auth, request))?.id ?? null;

  app.get(
    "/api/people",
    { schema: { querystring: z.object({ q: text, interest: text, state: text, sort: z.enum(["active", "level", "foresight", "new"]).optional(), page }) } },
    async (request) => listPeople(db, await viewer(request), request.query),
  );
  app.get("/api/people/suggested", { onRequest: guard.requireUser }, async (request) => ({ items: await suggestPeople(db, userId(request)) }));
  app.get("/api/people/:handle", { schema: { params: handleParam } }, async (request) => profileView(db, await viewer(request), request.params.handle, now()));
  app.post("/api/people/:handle/follow", { onRequest: guard.requireUser, schema: { params: handleParam } }, async (request) => follow(db, userId(request), request.params.handle, now()));
  app.delete("/api/people/:handle/follow", { onRequest: guard.requireUser, schema: { params: handleParam } }, async (request) => unfollow(db, userId(request), request.params.handle));
  app.get("/api/people/:handle/followers", { schema: { params: handleParam } }, async (request) => ({
    items: await connections(db, await viewer(request), request.params.handle, "followers"),
  }));
  app.get("/api/people/:handle/following", { schema: { params: handleParam } }, async (request) => ({
    items: await connections(db, await viewer(request), request.params.handle, "following"),
  }));

  app.post("/api/media", { onRequest: guard.requireUser, bodyLimit: 2_300_000, schema: { body: uploadSchema } }, async (request, reply) => {
    const saved = await saveUpload(db, userId(request), request.body.kind, request.body.dataUrl, now());
    reply.status(201);
    return saved;
  });
  app.get("/api/media/:id", { schema: { params: idParam } }, async (request, reply) => {
    const file = await readUpload(db, request.params.id);
    if (!file) return reply.status(404).send({ error: { code: "NOT_FOUND", message: "Image not found" } });
    reply.header("cache-control", "public, max-age=31536000, immutable");
    reply.type(file.mime);
    return reply.send(file.bytes);
  });

  app.get(
    "/api/groups",
    {
      schema: {
        querystring: z.object({ q: text, mode: z.enum(GUILD_MODES).optional(), interest: text, state: text, mine: z.coerce.boolean().optional(), sort: z.enum(["popular", "new", "active"]).optional(), page }),
      },
    },
    async (request) => listGroups(db, await viewer(request), request.query, now()),
  );
  app.post("/api/groups", { onRequest: guard.requireUser, schema: { body: createGroupSchema } }, async (request, reply) => {
    const group = await db.transaction((tx) => createGroup(tx, userId(request), request.body, now()));
    reply.status(201);
    return group;
  });
  app.get("/api/groups/:slug", { schema: { params: slugParam } }, async (request) => groupDetail(db, await viewer(request), request.params.slug, now()));
  app.put("/api/groups/:slug", { onRequest: guard.requireUser, schema: { params: slugParam, body: updateGroupSchema } }, async (request) =>
    updateGroup(db, userId(request), request.params.slug, request.body, now()),
  );
  app.post("/api/groups/:slug/join", { onRequest: guard.requireUser, schema: { params: slugParam } }, async (request) => joinGroup(db, userId(request), request.params.slug, now()));
  app.post("/api/groups/:slug/leave", { onRequest: guard.requireUser, schema: { params: slugParam } }, async (request) => leaveGroup(db, userId(request), request.params.slug, now()));
  app.get(
    "/api/groups/:slug/members",
    { schema: { params: slugParam, querystring: z.object({ status: z.enum(["active", "pending"]).optional() }) } },
    async (request) => ({ items: await listMembers(db, await viewer(request), request.params.slug, request.query.status ?? "active") }),
  );
  app.post(
    "/api/groups/:slug/members/:userId",
    { onRequest: guard.requireUser, schema: { params: slugParam.extend({ userId: z.string().min(1).max(80) }), body: memberActionSchema } },
    async (request) => ({ items: await actOnMember(db, userId(request), request.params.slug, request.params.userId, request.body.action, now()) }),
  );
  app.get("/api/groups/:slug/discussions", { schema: { params: slugParam } }, async (request) => ({
    items: await groupDiscussions(db, await viewer(request), request.params.slug),
  }));
  app.post("/api/groups/:slug/discussions", { onRequest: guard.requireUser, schema: { params: slugParam, body: createDiscussionSchema } }, async (request, reply) => {
    const item = await createDiscussion(db, userId(request), request.params.slug, request.body, now());
    reply.status(201);
    return item;
  });
  app.get("/api/me/discussions", { onRequest: guard.requireUser }, async (request) => {
    const id = userId(request);
    return { items: await recentDiscussions(db, id, await memberGroupIds(db, id)) };
  });

  app.get("/api/discussions/:id", { schema: { params: idParam } }, async (request) => discussionDetail(db, await viewer(request), request.params.id));
  app.post("/api/discussions/:id/replies", { onRequest: guard.requireUser, schema: { params: idParam, body: replySchema } }, async (request, reply) => {
    const item = await postReply(db, userId(request), request.params.id, request.body.body, now());
    reply.status(201);
    return item;
  });
  app.delete("/api/discussion-replies/:id", { onRequest: guard.requireUser, schema: { params: idParam } }, async (request, reply) => {
    await deleteReply(db, userId(request), request.params.id);
    return reply.status(204).send();
  });

  app.get(
    "/api/meetups",
    {
      schema: {
        querystring: z.object({
          q: text,
          mode: z.enum(GUILD_MODES).optional(),
          interest: text,
          state: text,
          group: text,
          host: text,
          when: z.enum(["upcoming", "past", "week", "callable"]).optional(),
          mine: z.enum(["hosting", "going", "calls"]).optional(),
          sort: z.enum(["soon", "likely", "close", "new"]).optional(),
          page,
          limit: z.coerce.number().int().min(1).max(48).optional(),
        }),
      },
    },
    async (request) => listMeetups(db, await viewer(request), request.query, now()),
  );
  app.post("/api/meetups", { onRequest: guard.requireUser, schema: { body: createMeetupSchema } }, async (request, reply) => {
    const item = await db.transaction((tx) => createMeetup(tx, userId(request), request.body, now()));
    reply.status(201);
    return item;
  });
  app.get("/api/meetups/:id", { schema: { params: idParam } }, async (request) => meetupDetail(db, await viewer(request), request.params.id, now()));
  app.put(
    "/api/meetups/:id",
    {
      onRequest: guard.requireUser,
      schema: {
        params: idParam,
        body: z.object({
          description: z.string().trim().max(4000).optional(),
          placeLabel: z.string().trim().min(2).max(120).optional(),
          address: z.string().trim().max(200).nullable().optional(),
          onlineUrl: z.url().max(300).nullable().optional(),
          coverKey: z.string().max(60).nullable().optional(),
          capacity: z.number().int().min(2).max(500).optional(),
        }),
      },
    },
    async (request) => updateMeetup(db, userId(request), request.params.id, request.body, now()),
  );
  app.post("/api/meetups/:id/cancel", { onRequest: guard.requireUser, schema: { params: idParam } }, async (request) =>
    db.transaction((tx) => cancelMeetup(tx, userId(request), request.params.id, now())),
  );
  app.post("/api/meetups/:id/rsvp", { onRequest: guard.requireUser, schema: { params: idParam, body: rsvpSchema } }, async (request) =>
    db.transaction((tx) => rsvp(tx, userId(request), request.params.id, request.body.status, now())),
  );
  app.post("/api/meetups/:id/call", { onRequest: guard.requireUser, schema: { params: idParam, body: callSchema } }, async (request) =>
    db.transaction((tx) => makeCall(tx, userId(request), request.params.id, request.body.probability, now())),
  );
  app.get("/api/predict/mine", { onRequest: guard.requireUser }, async (request) => ({ items: await myCalls(db, userId(request)) }));
  app.get(
    "/api/leaderboards/:kind",
    { schema: { params: z.object({ kind: z.enum(["foresight", "xp", "weekly", "hosts", "regulars"]) }), querystring: z.object({ state: text }) } },
    async (request) => ({ items: await leaderboard(db, await viewer(request), request.params.kind, request.query.state ?? null, now()) }),
  );

  app.get(
    "/api/offers",
    { schema: { querystring: z.object({ kind: z.enum(["offer", "request"]).optional(), mode: z.enum(GUILD_MODES).optional(), interest: text, state: text, q: text, page }) } },
    async (request) => listBoard(db, await viewer(request), request.query),
  );
  app.get("/api/offers/inbox", { onRequest: guard.requireUser }, async (request) => inbox(db, userId(request)));
  app.post("/api/offers", { onRequest: guard.requireUser, schema: { body: createOfferSchema } }, async (request, reply) => {
    const item = await createOffer(db, userId(request), request.body, now());
    reply.status(201);
    return item;
  });
  app.post("/api/offers/:id/respond", { onRequest: guard.requireUser, schema: { params: idParam, body: offerReplySchema } }, async (request) =>
    respondToPost(db, userId(request), request.params.id, request.body.message, now()),
  );
  app.post("/api/offers/:id/accept", { onRequest: guard.requireUser, schema: { params: idParam } }, async (request) => answerOffer(db, userId(request), request.params.id, "accept", now()));
  app.post("/api/offers/:id/decline", { onRequest: guard.requireUser, schema: { params: idParam } }, async (request) => answerOffer(db, userId(request), request.params.id, "decline", now()));
  app.post("/api/offers/:id/close", { onRequest: guard.requireUser, schema: { params: idParam } }, async (request) => closeOffer(db, userId(request), request.params.id, now()));

  app.get("/api/notifications", { onRequest: guard.requireUser }, async (request) => {
    const rows = await listNotifications(db, userId(request));
    const actors = await minis(db, rows.map((row) => row.actorId).filter((id): id is string => Boolean(id)));
    return {
      items: rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        title: row.title,
        body: row.body,
        href: row.href,
        actor: row.actorId ? (actors.get(row.actorId) ?? fallbackMini(row.actorId)) : null,
        readAt: row.readAt?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  });
  app.get("/api/notifications/unread", { onRequest: guard.requireUser }, async (request) => ({ count: await unreadNotifications(db, userId(request)) }));
  app.post("/api/notifications/read", { onRequest: guard.requireUser, schema: { body: z.object({ ids: z.array(z.string().max(80)).max(200).optional() }) } }, async (request, reply) => {
    await markNotificationsRead(db, userId(request), request.body.ids ?? null, now());
    return reply.status(204).send();
  });

  app.get("/api/me/progress", { onRequest: guard.requireUser }, async (request) => progressFor(db, userId(request), now()));
  app.get("/api/search", { schema: { querystring: z.object({ q: z.string().trim().min(1).max(80) }) } }, async (request) => search(db, await viewer(request), request.query.q, now()));
  app.get("/api/stats/public", async () => publicStats(db, now()));
}
