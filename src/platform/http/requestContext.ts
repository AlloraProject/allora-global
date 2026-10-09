import type { FastifyReply, FastifyRequest } from "fastify";
import { fromNodeHeaders } from "better-auth/node";
import { eq } from "drizzle-orm";
import type { Auth } from "./auth";
import type { AppDeps } from "../context";
import { errors } from "../errors";
import { participantRoles, profiles } from "../db/schema";
import { isMatchingReady } from "../../participant/profiles";
import { activeWallet } from "../../participant/wallets";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
}

declare module "fastify" {
  interface FastifyRequest {
    sessionUser?: SessionUser | null;
  }
}

/** Resolve the Better Auth session once per request; authorization always happens server-side. */
export async function currentUser(auth: Auth, request: FastifyRequest): Promise<SessionUser | null> {
  if (request.sessionUser !== undefined) return request.sessionUser;
  const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
  request.sessionUser = session ? { id: session.user.id, email: session.user.email, name: session.user.name } : null;
  return request.sessionUser;
}

export function guards(auth: Auth, deps: AppDeps) {
  const requireUser = async (request: FastifyRequest, _reply: FastifyReply) => {
    const user = await currentUser(auth, request);
    if (!user) throw errors.unauthorized();
  };
  const requireOnboarded = async (request: FastifyRequest, reply: FastifyReply) => {
    await requireUser(request, reply);
    const userId = request.sessionUser!.id;
    const [profile] = await deps.db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
    const roles = await deps.db.select({ slug: participantRoles.roleSlug }).from(participantRoles).where(eq(participantRoles.userId, userId));
    if (!isMatchingReady(profile, roles.length)) throw errors.onboardingRequired();
  };
  const requireWallet = async (request: FastifyRequest, reply: FastifyReply) => {
    await requireUser(request, reply);
    if (!(await activeWallet(deps.db, request.sessionUser!.id))) throw errors.walletRequired();
  };
  return { requireUser, requireOnboarded, requireWallet };
}

export function userId(request: FastifyRequest): string {
  const user = request.sessionUser;
  if (!user) throw errors.unauthorized();
  return user.id;
}
