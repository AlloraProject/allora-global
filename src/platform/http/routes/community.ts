/**
 * Posts and simulated identity tokens for the field.
 * Demo people on the map are not stored and are never returned from here.
 * A token row cannot claim to be a real chain credential: the table check requires is_simulated.
 */
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { communityPosts, identityTokens, profiles } from "../../db/schema";
import { uuidv7 } from "../../ids";
import { typed, type RouteContext } from "./context";
import type { FastifyInstance } from "fastify";

const postSchema = z.object({
  body: z.string().trim().min(1).max(500),
  stateName: z.string().trim().min(2).max(40).nullable().optional(),
});

const tokenSchema = z.object({
  label: z.string().trim().min(2).max(80),
});

export async function communityRoutes(instance: FastifyInstance, { deps, guard }: RouteContext) {
  const app = typed(instance);

  app.get("/api/community/posts", async () => {
    const rows = await deps.db.select().from(communityPosts).orderBy(desc(communityPosts.createdAt)).limit(50);
    return {
      simulated: false as const,
      items: rows.map((row) => ({
        id: row.id,
        authorName: row.authorName,
        authorHandle: row.authorHandle,
        body: row.body,
        stateName: row.stateName,
        createdAt: row.createdAt.toISOString(),
        isSimulated: false as const,
      })),
    };
  });

  app.post("/api/community/posts", { onRequest: guard.requireUser, schema: { body: postSchema } }, async (request, reply) => {
    const user = request.sessionUser!;
    const [profile] = await deps.db.select({ handle: profiles.handle, displayName: profiles.displayName }).from(profiles).where(eq(profiles.userId, user.id)).limit(1);
    const [row] = await deps.db
      .insert(communityPosts)
      .values({
        id: uuidv7(),
        userId: user.id,
        authorName: profile?.displayName || user.name,
        authorHandle: profile?.handle || user.email.split("@")[0] || "member",
        body: request.body.body,
        stateName: request.body.stateName ?? null,
        createdAt: deps.clock.now(),
      })
      .returning();
    reply.status(201);
    return {
      id: row!.id,
      authorName: row!.authorName,
      authorHandle: row!.authorHandle,
      body: row!.body,
      stateName: row!.stateName,
      createdAt: row!.createdAt.toISOString(),
      isSimulated: false as const,
    };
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
        createdAt: deps.clock.now(),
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
