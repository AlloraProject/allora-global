import { z } from "zod";
import { eventInviteSchema } from "@allora-global/shared/contracts";
import { inviteToEvent, listConversations, listMessages, markRead, openDirect, sendMessage } from "../../../application/social/chat";
import { typed, type RouteContext } from "./context";
import type { FastifyInstance } from "fastify";

const handleBody = z.object({
  handle: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,24}$/, "Enter a handle"),
});

const messageBody = z.object({
  body: z.string().trim().min(1).max(2000),
});

const idParam = z.object({ id: z.string().min(1).max(80) });

const historyQuery = z.object({
  cursor: z.string().min(1).max(200).optional(),
});

export async function messageRoutes(instance: FastifyInstance, { deps, guard }: RouteContext) {
  const app = typed(instance);
  const now = () => deps.clock.now();

  app.get("/api/messages/conversations", { onRequest: guard.requireUser }, async (request) => {
    const items = await listConversations(deps.db, request.sessionUser!.id);
    return { items };
  });

  app.post("/api/messages/conversations", { onRequest: guard.requireUser, schema: { body: handleBody } }, async (request, reply) => {
    const item = await openDirect(deps.db, request.sessionUser!.id, request.body.handle, now());
    reply.status(201);
    return item;
  });

  app.post("/api/messages/events", { onRequest: guard.requireUser, schema: { body: eventInviteSchema } }, async (request, reply) => {
    const item = await inviteToEvent(deps.db, request.sessionUser!.id, request.body, now());
    reply.status(201);
    return item;
  });

  app.get("/api/messages/conversations/:id", { onRequest: guard.requireUser, schema: { params: idParam, querystring: historyQuery } }, async (request) => {
    return listMessages(deps.db, request.sessionUser!.id, request.params.id, request.query.cursor);
  });

  app.post(
    "/api/messages/conversations/:id",
    { onRequest: guard.requireUser, schema: { params: idParam, body: messageBody } },
    async (request, reply) => {
      const item = await sendMessage(deps.db, request.sessionUser!.id, request.params.id, request.body.body, now());
      reply.status(201);
      return item;
    },
  );

  app.post("/api/messages/conversations/:id/read", { onRequest: guard.requireUser, schema: { params: idParam } }, async (request, reply) => {
    await markRead(deps.db, request.sessionUser!.id, request.params.id, now());
    return reply.status(204).send();
  });
}
