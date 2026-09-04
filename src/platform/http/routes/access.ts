/**
 * Identity-space access. The browser sends a credential and receives only whether it was accepted
 * and whether that acceptance was a mainnet check or the local simulation.
 */
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { alloraNetwork } from "../../config";
import { accessGrants, fieldCredentials, fieldIdentities } from "../../db/schema";
import { errors } from "../../errors";
import { uuidv7 } from "../../ids";
import { evaluateAccessCredential, type AccountLookup } from "../../accessGate";
import { typed, type RouteContext } from "./context";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

const COOKIE = "ag_access";
const GRANT_TTL_MS = 12 * 60 * 60 * 1000;

const CREDENTIALS = {
  cartographer: "Cartographer",
  coordinator: "Coordinator",
  signal: "Signal",
} as const;

const SPACES = [
  { slug: "commons", title: "Commons", detail: "Open to every registered identity.", required: null },
  { slug: "observatory", title: "Observatory", detail: "Maps and field notes.", required: "cartographer" },
  { slug: "council", title: "Council", detail: "Coordination rooms.", required: "coordinator" },
] as const;

function readCookie(header: string | undefined): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === COOKIE && rest.length > 0) return decodeURIComponent(rest.join("="));
  }
  return null;
}

function writeCookie(reply: FastifyReply, id: string, secure: boolean) {
  const maxAge = Math.floor(GRANT_TTL_MS / 1000);
  reply.header("set-cookie", `${COOKIE}=${encodeURIComponent(id)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure ? "; Secure" : ""}`);
}

async function lookupMainnetAccount(restUrl: string, timeoutMs: number, address: string): Promise<Awaited<ReturnType<AccountLookup>>> {
  const url = `${restUrl.replace(/\/$/, "")}/cosmos/auth/v1beta1/accounts/${encodeURIComponent(address)}`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (response.status === 404) return "missing";
    if (!response.ok) return "unreachable";
    const body = (await response.text()).slice(0, 20_000);
    return body.includes(address) ? "found" : "missing";
  } catch {
    return "unreachable";
  }
}

async function currentGrant(request: FastifyRequest, deps: RouteContext["deps"]) {
  const id = readCookie(request.headers.cookie);
  if (!id) return null;
  const now = deps.clock.now();
  const [grant] = await deps.db
    .select()
    .from(accessGrants)
    .where(and(eq(accessGrants.id, id), gt(accessGrants.expiresAt, now)))
    .limit(1);
  return grant ?? null;
}

export async function accessRoutes(instance: FastifyInstance, { deps }: RouteContext) {
  const app = typed(instance);
  const secure = deps.config.NODE_ENV === "production";

  app.get("/api/access/session", async (request) => {
    const grant = await currentGrant(request, deps);
    if (!grant) return { authorized: false as const, mode: null, address: null };
    return { authorized: true as const, mode: grant.mode as "simulation" | "mainnet", address: grant.address };
  });

  app.post(
    "/api/access/verify",
    { schema: { body: z.object({ credential: z.string().min(4).max(4096) }) } },
    async (request, reply) => {
      const mainnet = alloraNetwork(deps.config, "mainnet");
      const decision = await evaluateAccessCredential(request.body.credential, deps.config.ACCESS_VERIFICATION === "simulation", (address) =>
        lookupMainnetAccount(mainnet.restUrl, deps.config.ALLORA_HTTP_TIMEOUT_MS, address),
      );
      if (!decision.authorized) return { authorized: false as const, mode: null };
      const id = uuidv7();
      const now = deps.clock.now();
      await deps.db.insert(accessGrants).values({
        id,
        mode: decision.mode,
        address: decision.address,
        expiresAt: new Date(now.getTime() + GRANT_TTL_MS),
        createdAt: now,
      });
      writeCookie(reply, id, secure);
      return { authorized: true as const, mode: decision.mode };
    },
  );

  app.get("/api/access/identity", async (request) => {
    const grant = await currentGrant(request, deps);
    if (!grant) throw errors.unauthorized("The identity space is not open.");
    const [identity] = await deps.db.select().from(fieldIdentities).where(eq(fieldIdentities.grantId, grant.id)).limit(1);
    const credentials = identity
      ? await deps.db.select().from(fieldCredentials).where(eq(fieldCredentials.identityId, identity.id))
      : [];
    const held = new Set(credentials.map((row) => row.slug));
    return {
      accessMode: grant.mode as "simulation" | "mainnet",
      address: grant.address,
      identity: identity ? { did: identity.did, displayName: identity.displayName } : null,
      credentials: credentials.map((row) => ({
        slug: row.slug,
        title: row.title,
        isSimulated: true as const,
        createdAt: row.createdAt.toISOString(),
      })),
      spaces: SPACES.map((space) => ({
        slug: space.slug,
        title: space.title,
        detail: space.detail,
        unlocked: space.required === null ? Boolean(identity) : held.has(space.required),
      })),
    };
  });

  app.post(
    "/api/access/identity",
    { schema: { body: z.object({ displayName: z.string().trim().min(2).max(60) }) } },
    async (request, reply) => {
      const grant = await currentGrant(request, deps);
      if (!grant) throw errors.unauthorized("The identity space is not open.");
      const existing = await deps.db.select({ id: fieldIdentities.id }).from(fieldIdentities).where(eq(fieldIdentities.grantId, grant.id)).limit(1);
      if (existing.length > 0) throw errors.conflict("IDENTITY_EXISTS", "An identity is already registered for this session.");
      const id = uuidv7();
      const did = grant.mode === "mainnet" && grant.address ? `did:allora:${grant.address}` : `did:allora:sim:${id}`;
      await deps.db.insert(fieldIdentities).values({
        id,
        grantId: grant.id,
        did,
        displayName: request.body.displayName,
        createdAt: deps.clock.now(),
      });
      reply.status(201);
      return { did, displayName: request.body.displayName };
    },
  );

  app.post(
    "/api/access/credentials",
    { schema: { body: z.object({ slug: z.enum(["cartographer", "coordinator", "signal"]) }) } },
    async (request, reply) => {
      const grant = await currentGrant(request, deps);
      if (!grant) throw errors.unauthorized("The identity space is not open.");
      const [identity] = await deps.db.select().from(fieldIdentities).where(eq(fieldIdentities.grantId, grant.id)).limit(1);
      if (!identity) throw errors.unprocessable("IDENTITY_REQUIRED", "Register an identity before requesting a credential.");
      const slug = request.body.slug;
      await deps.db
        .insert(fieldCredentials)
        .values({
          id: uuidv7(),
          identityId: identity.id,
          slug,
          title: CREDENTIALS[slug],
          isSimulated: true,
          createdAt: deps.clock.now(),
        })
        .onConflictDoNothing();
      reply.status(201);
      return { slug, title: CREDENTIALS[slug], isSimulated: true as const };
    },
  );
}
