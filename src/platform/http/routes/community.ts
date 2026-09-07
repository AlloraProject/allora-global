/**
 * Feed, replies, portraits, and the simulated identity registry.
 * A token row cannot claim to be a real chain credential: the table check requires is_simulated.
 */
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { isPortraitFile, portraitUrl } from "@allora-global/shared/field";
import { addComment, createPost, deleteComment, deletePost, listComments, listFeed, toggleLike } from "../../../application/social/feed";
import { identityTokens, profiles } from "../../db/schema";
import { uuidv7 } from "../../ids";
import { errors } from "../../errors";
import { currentUser } from "../requestContext";
import { typed, type RouteContext } from "./context";
import type { FastifyInstance } from "fastify";

const postSchema = z.object({
  body: z.string().trim().min(1).max(2000),
  stateName: z.string().trim().min(2).max(40).nullable().optional(),
  city: z.string().trim().min(2).max(40).nullable().optional(),
});

const commentSchema = z.object({
  body: z.string().trim().min(1).max(1000),
});

const portraitSchema = z.object({
  file: z.string().trim().min(5).max(32),
});

const feedQuery = z.object({
  sort: z.enum(["top", "latest"]).optional(),
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(30).optional(),
});

const idParam = z.object({ id: z.string().min(1).max(80) });

const tokenSchema = z.object({
  label: z.string().trim().min(2).max(80),
});

export async function communityRoutes(instance: FastifyInstance, { deps, guard, auth }: RouteContext) {
  const app = typed(instance);
  const now = () => deps.clock.now();
  const viewerId = async (request: Parameters<typeof currentUser>[1]) => (await currentUser(auth, request))?.id ?? null;

  app.get("/api/community/feed", { schema: { querystring: feedQuery } }, async (request) => {
    return listFeed(deps.db, await viewerId(request), { sort: request.query.sort ?? "top", cursor: request.query.cursor, limit: request.query.limit }, now());
  });

  app.get("/api/community/posts", async (request) => {
    const page = await listFeed(deps.db, await viewerId(request), { sort: "latest", limit: 30 }, now());
    return { items: page.items };
  });

  app.post("/api/community/posts", { onRequest: guard.requireUser, schema: { body: postSchema } }, async (request, reply) => {
    const item = await createPost(deps.db, request.sessionUser!.id, request.body, now());
    reply.status(201);
    return item;
  });

  app.delete("/api/community/posts/:id", { onRequest: guard.requireUser, schema: { params: idParam } }, async (request, reply) => {
    await deletePost(deps.db, request.sessionUser!.id, request.params.id);
    return reply.status(204).send();
  });

  app.post("/api/community/posts/:id/likes", { onRequest: guard.requireUser, schema: { params: idParam } }, async (request) => {
    return toggleLike(deps.db, request.sessionUser!.id, request.params.id, now());
  });

  app.get("/api/community/posts/:id/comments", { schema: { params: idParam } }, async (request) => {
    const items = await listComments(deps.db, request.params.id, await viewerId(request));
    return { items };
  });

  app.post(
    "/api/community/posts/:id/comments",
    { onRequest: guard.requireUser, schema: { params: idParam, body: commentSchema } },
    async (request, reply) => {
      const item = await addComment(deps.db, request.sessionUser!.id, request.params.id, request.body.body, now());
      reply.status(201);
      return item;
    },
  );

  app.delete("/api/community/comments/:id", { onRequest: guard.requireUser, schema: { params: idParam } }, async (request, reply) => {
    await deleteComment(deps.db, request.sessionUser!.id, request.params.id);
    return reply.status(204).send();
  });

  app.put("/api/me/portrait", { onRequest: guard.requireUser, schema: { body: portraitSchema } }, async (request) => {
    if (!isPortraitFile(request.body.file)) throw errors.validation("Choose a portrait from the library");
    const userId = request.sessionUser!.id;
    const [profile] = await deps.db.select({ userId: profiles.userId }).from(profiles).where(eq(profiles.userId, userId)).limit(1);
    if (!profile) throw errors.unprocessable("PROFILE_REQUIRED", "Save your profile before choosing a portrait");
    await deps.db.update(profiles).set({ avatarKey: request.body.file, updatedAt: now() }).where(eq(profiles.userId, userId));
    return { portrait: portraitUrl(request.body.file) };
  });

  app.get("/api/identity/tokens", { onRequest: guard.requireUser }, async (request) => {
    const rows = await deps.db.select().from(identityTokens).where(eq(identityTokens.userId, request.sessionUser!.id)).orderBy(desc(identityTokens.createdAt));
    return rows.map((row) => ({
      id: row.id,
      label: row.label,
      kind: "simulated_sbt" as const,
      isSimulated: true as const,
      createdAt: row.createdAt.toISOString(),
    }));
  });

  app.post("/api/identity/tokens", { onRequest: guard.requireUser, schema: { body: tokenSchema } }, async (request, reply) => {
    const [row] = await deps.db
      .insert(identityTokens)
      .values({
        id: uuidv7(),
        userId: request.sessionUser!.id,
        label: request.body.label,
        kind: "simulated_sbt",
        isSimulated: true,
        createdAt: now(),
      })
      .returning();
    reply.status(201);
    return {
      id: row!.id,
      label: row!.label,
      kind: "simulated_sbt" as const,
      isSimulated: true as const,
      createdAt: row!.createdAt.toISOString(),
    };
  });
}
