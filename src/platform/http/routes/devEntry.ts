/**
 * Local development entry. Ordinary visits to signed-in pages stay closed.
 * A request with an existing account's email opens a real session.
 * The gate cookie keeps the pages open until sign-out. Production does not offer this.
 */
import { createHmac, randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyReply } from "fastify";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { profiles, session, user } from "../../db/schema";
import { AppError, errors } from "../../errors";
import { uuidv7 } from "../../ids";
import { typed, type RouteContext } from "./context";

const GATE_COOKIE = "allora.dev_entry";

function signedSessionCookie(token: string, secret: string, maxAge: number) {
  const signature = createHmac("sha256", secret).update(token).digest("base64");
  const value = encodeURIComponent(`${token}.${signature}`);
  return `better-auth.session_token=${value}; Max-Age=${maxAge}; Path=/; HttpOnly; SameSite=Lax`;
}

function gateCookie(maxAge: number) {
  return `${GATE_COOKIE}=${maxAge > 0 ? "1" : ""}; Max-Age=${Math.max(0, maxAge)}; Path=/; HttpOnly; SameSite=Lax`;
}

function setCookies(reply: FastifyReply, cookies: string[]) {
  reply.header("set-cookie", cookies);
}

export async function devEntryRoutes(instance: FastifyInstance, { deps }: RouteContext) {
  const app = typed(instance);

  app.post("/api/dev/entry", { schema: { body: bodySchema() } }, async (request, reply) => {
    if (deps.config.NODE_ENV === "production") throw errors.notFound("Entry");
    const email = request.body.email.toLowerCase();
    const [account] = await deps.db
      .select({ id: user.id })
      .from(user)
      .where(sql`lower(${user.email}) = ${email}`)
      .limit(1);
    const [profile] = account
      ? await deps.db
          .select({ isShowcase: profiles.isShowcase })
          .from(profiles)
          .where(eq(profiles.userId, account.id))
          .limit(1)
      : [];
    if (!account || profile?.isShowcase) {
      throw new AppError("NOT_FOUND", 404, "Not found. Couldn't resolve a member with that email.");
    }

    const now = deps.clock.now();
    const maxAge = deps.config.SESSION_TTL_DAYS * 24 * 60 * 60;
    const token = randomBytes(32).toString("hex");
    await deps.db.insert(session).values({
      id: uuidv7(now.getTime()),
      expiresAt: new Date(now.getTime() + maxAge * 1000),
      token,
      createdAt: now,
      updatedAt: now,
      ipAddress: request.ip,
      userAgent: typeof request.headers["user-agent"] === "string" ? request.headers["user-agent"] : null,
      userId: account.id,
    });
    setCookies(reply, [signedSessionCookie(token, deps.config.BETTER_AUTH_SECRET, maxAge), gateCookie(maxAge)]);
    return { ok: true as const };
  });

  app.delete("/api/dev/entry", async (_request, reply) => {
    if (deps.config.NODE_ENV === "production") throw errors.notFound("Entry");
    setCookies(reply, [gateCookie(0)]);
    return { ok: true as const };
  });
}

function bodySchema() {
  return z.object({
    email: z.email().max(254),
  });
}
