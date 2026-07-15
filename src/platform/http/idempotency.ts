import type { FastifyReply, FastifyRequest } from "fastify";
import { and, eq } from "drizzle-orm";
import type { Database } from "../db/client";
import { idempotencyKeys } from "../db/schema";
import { canonicalJson, sha256Hex } from "../crypto";
import { errors } from "../errors";

const KEY_PATTERN = /^[A-Za-z0-9_-]{8,100}$/;

export function idempotencyKey(request: FastifyRequest, required: boolean): string | null {
  const header = request.headers["idempotency-key"];
  const key = Array.isArray(header) ? header[0] : header;
  if (!key) {
    if (required) throw errors.badRequest("Missing Idempotency-Key header");
    return null;
  }
  if (!KEY_PATTERN.test(key)) throw errors.badRequest("Idempotency-Key must be 8-100 characters of letters, digits, '-' or '_'");
  return key;
}

/**
 * Run a state-changing handler at most once per (user, scope, Idempotency-Key). A retry with the
 * same key and body replays the stored response; the same key with a different body is rejected.
 */
export async function withIdempotency<T>(
  db: Database,
  request: FastifyRequest,
  reply: FastifyReply,
  args: { userId: string; scope: string; status?: number },
  handler: () => Promise<T>,
): Promise<T | unknown> {
  const key = idempotencyKey(request, false);
  if (!key) {
    const result = await handler();
    reply.status(args.status ?? 200);
    return result;
  }
  const requestHash = sha256Hex(canonicalJson({ body: request.body ?? null, params: request.params ?? null }));
  const claimed = await db
    .insert(idempotencyKeys)
    .values({ userId: args.userId, scope: args.scope, key, requestHash })
    .onConflictDoNothing()
    .returning({ key: idempotencyKeys.key });

  if (claimed.length === 0) {
    const [existing] = await db
      .select()
      .from(idempotencyKeys)
      .where(and(eq(idempotencyKeys.userId, args.userId), eq(idempotencyKeys.scope, args.scope), eq(idempotencyKeys.key, key)))
      .limit(1);
    if (!existing) throw errors.conflict("IDEMPOTENCY_RACE", "Retry the request");
    if (existing.requestHash !== requestHash) throw errors.conflict("IDEMPOTENCY_KEY_REUSED", "This Idempotency-Key was used for a different request");
    if (existing.responseStatus === null) throw errors.conflict("REQUEST_IN_PROGRESS", "The original request is still being processed");
    reply.header("idempotent-replay", "true");
    reply.status(existing.responseStatus);
    return existing.responseBody;
  }

  try {
    const result = await handler();
    const status = args.status ?? 200;
    await db
      .update(idempotencyKeys)
      .set({ responseStatus: status, responseBody: result as object })
      .where(and(eq(idempotencyKeys.userId, args.userId), eq(idempotencyKeys.scope, args.scope), eq(idempotencyKeys.key, key)));
    reply.status(status);
    return result;
  } catch (error) {
    // Failed attempts release the key so the client can retry after fixing the problem.
    await db
      .delete(idempotencyKeys)
      .where(and(eq(idempotencyKeys.userId, args.userId), eq(idempotencyKeys.scope, args.scope), eq(idempotencyKeys.key, key)));
    throw error;
  }
}
