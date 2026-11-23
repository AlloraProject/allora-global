import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  createIntentSchema,
  cursorQuerySchema,
  parseIntentSchema,
  notifySchema,
  phoneCodeSchema,
  phoneSchema,
  privacySchema,
  saveIdentitySchema,
  saveMatchingSchema,
  savePlaceSchema,
  updateProfileSchema,
  updateRolesSchema,
  walletChallengeSchema,
  walletVerifySchema,
} from "@allora-global/shared/contracts";
import { clearPlace, getMe, getReputation, blockByHandle, listBlocks, savePlace, setRoles, unblock, upsertProfile } from "../../../participant/profiles";
import { suggestPlaceLabel } from "../../../participant/place";
import { removePhone, saveIdentity, saveMatching, saveNotifications, savePrivacy, startPhoneVerification, verifyPhone } from "../../../participant/identity";
import { profiles } from "../../db/schema";
import { awardBadge, awardXp, checkBadges } from "../../../application/social/progress";
import { and, eq, isNull, lt, or } from "drizzle-orm";
import { createIntent, listIntents, toIntentDto, withdrawIntent } from "../../../participant/intents";
import { createChallenge, revokeWallet, verifyChallenge } from "../../../participant/wallets";
import { listActivity } from "../../../application/activity";
import { formFromIntent } from "../../../application/guilds";
import { getZone, loadTerritory } from "../../../application/territory";
import { listRoles } from "../../../participant/profiles";
import { listTemplates } from "../../../application/templates";
import { walletOverview, simulationFaucet } from "../../../execution/operations";
import { walletNetwork } from "../../config";
import { withIdempotency } from "../idempotency";
import { userId } from "../requestContext";
import { typed, type RouteContext } from "./context";

const idParam = z.object({ id: z.string().min(1).max(64) });

export async function participantRoutes(instance: FastifyInstance, { deps, guard }: RouteContext) {
  const app = typed(instance);
  const db = deps.db;
  const now = () => deps.clock.now();

  app.get("/api/me", { onRequest: guard.requireUser }, async (request) => {
    const id = userId(request);
    const at = now();
    await db
      .update(profiles)
      .set({ lastActiveAt: at })
      .where(and(eq(profiles.userId, id), or(isNull(profiles.lastActiveAt), lt(profiles.lastActiveAt, new Date(at.getTime() - 5 * 60_000)))));
    return getMe(db, id);
  });

  app.put("/api/me/identity", { onRequest: guard.requireUser, schema: { body: saveIdentitySchema } }, async (request) =>
    db.transaction((tx) => saveIdentity(tx, userId(request), request.body, now())),
  );
  app.put("/api/me/matching", { onRequest: guard.requireUser, schema: { body: saveMatchingSchema } }, async (request) => saveMatching(db, userId(request), request.body, now()));
  app.put("/api/me/privacy", { onRequest: guard.requireUser, schema: { body: privacySchema } }, async (request) => savePrivacy(db, userId(request), request.body, now()));
  app.put("/api/me/notifications", { onRequest: guard.requireUser, schema: { body: notifySchema } }, async (request) => saveNotifications(db, userId(request), request.body, now()));
  app.post("/api/me/phone", { onRequest: guard.requireUser, schema: { body: phoneSchema } }, async (request) =>
    startPhoneVerification(db, userId(request), request.body.phone, now(), deps.config.NODE_ENV !== "production"),
  );
  app.post("/api/me/phone/verify", { onRequest: guard.requireUser, schema: { body: phoneCodeSchema } }, async (request) => verifyPhone(db, userId(request), request.body.code, now()));
  app.delete("/api/me/phone", { onRequest: guard.requireUser }, async (request) => removePhone(db, userId(request), now()));

  app.put("/api/me/profile", { onRequest: guard.requireUser, schema: { body: updateProfileSchema } }, async (request) =>
    db.transaction((tx) => upsertProfile(tx, userId(request), request.body, now())),
  );

  app.put("/api/me/place", { onRequest: guard.requireUser, schema: { body: savePlaceSchema } }, async (request) =>
    db.transaction(async (tx) => {
      const at = now();
      const profile = await savePlace(tx, userId(request), request.body, at);
      await awardXp(tx, userId(request), "placeShared", userId(request), at);
      await awardBadge(tx, userId(request), "on-the-map", at);
      return profile;
    }),
  );

  app.delete("/api/me/place", { onRequest: guard.requireUser }, async (request) => clearPlace(db, userId(request), now()));

  app.get(
    "/api/me/place/suggest",
    { onRequest: guard.requireUser, schema: { querystring: z.object({ lat: z.coerce.number().gte(-90).lte(90), lon: z.coerce.number().gte(-180).lte(180) }) } },
    async (request) => ({ label: await suggestPlaceLabel(request.query.lat, request.query.lon) }),
  );

  app.put("/api/me/roles", { onRequest: guard.requireUser, schema: { body: updateRolesSchema } }, async (request) => ({
    roles: await db.transaction((tx) => setRoles(tx, userId(request), request.body.roles)),
  }));

  app.get("/api/me/reputation", { onRequest: guard.requireUser }, async (request) => getReputation(db, userId(request)));

  app.get("/api/me/blocks", { onRequest: guard.requireUser }, async (request) =>
    (await listBlocks(db, userId(request))).map((b) => ({ ...b, createdAt: b.createdAt.toISOString() })),
  );
  app.post(
    "/api/me/blocks",
    { onRequest: guard.requireUser, schema: { body: z.object({ handle: z.string().trim().min(3).max(24) }) } },
    async (request, reply) => {
      await blockByHandle(db, userId(request), request.body.handle);
      return reply.status(204).send();
    },
  );
  app.delete("/api/me/blocks/:id", { onRequest: guard.requireUser, schema: { params: idParam } }, async (request, reply) => {
    await unblock(db, userId(request), request.params.id);
    return reply.status(204).send();
  });

  app.get("/api/intents", { onRequest: guard.requireUser }, async (request) => listIntents(db, userId(request)));

  app.post("/api/intents", { onRequest: guard.requireOnboarded, schema: { body: createIntentSchema } }, async (request, reply) =>
    withIdempotency(db, request, reply, { userId: userId(request), scope: "intent.create", status: 201 }, async () => {
      const row = await db.transaction((tx) => createIntent(tx, userId(request), request.body, now()));
      const zone = await getZone(db, row.zoneId);
      return toIntentDto(row, zone.name, 0);
    }),
  );

  app.post("/api/intents/parse", { onRequest: guard.requireUser, schema: { body: parseIntentSchema } }, async (request) => {
    const { zones } = await loadTerritory(db);
    const [roles, templates] = await Promise.all([listRoles(db), listTemplates(db)]);
    return deps.intentParser.parse({
      text: request.body.text,
      timezoneOffsetMinutes: request.body.timezoneOffsetMinutes,
      now: now(),
      catalog: {
        roles: roles.map((r) => ({ slug: r.slug, name: r.name, modes: r.modes })),
        templates: templates.map((t) => ({ slug: t.slug, title: t.title, mode: t.mode })),
        zones: zones.map((z) => ({ id: z.id, name: z.name, code: z.code })),
      },
    });
  });

  app.post("/api/intents/:id/withdraw", { onRequest: guard.requireUser, schema: { params: idParam } }, async (request, reply) => {
    await db.transaction((tx) => withdrawIntent(tx, userId(request), request.params.id, now()));
    return reply.status(204).send();
  });

  app.post("/api/intents/:id/form", { onRequest: guard.requireOnboarded, schema: { params: idParam } }, async (request, reply) =>
    withIdempotency(db, request, reply, { userId: userId(request), scope: `intent.form:${request.params.id}` }, () =>
      formFromIntent(deps, userId(request), request.params.id),
    ),
  );

  app.get("/api/wallet", { onRequest: guard.requireUser }, async (request) => walletOverview(deps, userId(request)));

  app.post("/api/wallet/challenge", { onRequest: guard.requireUser, schema: { body: walletChallengeSchema } }, async (request) =>
    createChallenge(db, {
      userId: userId(request),
      address: request.body.address,
      provider: request.body.provider,
      chainId: walletNetwork(deps.config).chainId,
      origin: deps.config.APP_ORIGIN,
      devWalletEnabled: deps.config.DEV_WALLET_ENABLED,
      now: now(),
    }),
  );

  app.post("/api/wallet/verify", { onRequest: guard.requireUser, schema: { body: walletVerifySchema } }, async (request) =>
    db.transaction(async (tx) => {
      const at = now();
      const linked = await verifyChallenge(tx, { userId: userId(request), challengeId: request.body.challengeId, pubKey: request.body.pubKey, signature: request.body.signature, now: at });
      await awardXp(tx, userId(request), "walletLinked", userId(request), at);
      await checkBadges(tx, userId(request), ["wallet"], at);
      return linked;
    }),
  );

  app.delete("/api/wallet/:id", { onRequest: guard.requireUser, schema: { params: idParam } }, async (request, reply) => {
    await revokeWallet(db, userId(request), request.params.id, now());
    return reply.status(204).send();
  });

  app.post("/api/wallet/faucet", { onRequest: guard.requireWallet }, async (request) => ({ operations: await simulationFaucet(deps, userId(request)) }));

  app.get("/api/activity", { onRequest: guard.requireUser, schema: { querystring: cursorQuerySchema } }, async (request) =>
    listActivity(db, userId(request), request.query.cursor, request.query.limit),
  );
}
