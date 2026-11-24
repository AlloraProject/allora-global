import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  commitSchema,
  declineSchema,
  disputeSchema,
  evidenceSchema,
  meetingPointSchema,
  proposeGuildSchema,
  resolveDisputeSchema,
  vaultDepositSchema,
} from "@allora-global/shared/contracts";
import {
  cancelGuild,
  commitToGuild,
  declineGuild,
  depositToVault,
  formFromProposal,
  raiseDispute,
  resolveDispute,
  setMeetingPoint,
  submitGuildEvidence,
} from "../../../application/guilds";
import { guildDetail, listGuilds } from "../../../application/guildViews";
import { withIdempotency } from "../idempotency";
import { userId } from "../requestContext";
import { typed, type RouteContext } from "./context";

const idParam = z.object({ id: z.string().min(1).max(64) });

export async function guildRoutes(instance: FastifyInstance, { deps, guard }: RouteContext) {
  const app = typed(instance);
  const detail = (request: { params: { id: string } }, viewer: string) => guildDetail(deps, request.params.id, viewer);

  app.get(
    "/api/guilds",
    { onRequest: guard.requireUser, schema: { querystring: z.object({ view: z.enum(["invitations", "forming", "active", "past", "all"]).default("all") }) } },
    async (request) => listGuilds(deps.db, userId(request), request.query.view),
  );

  app.get("/api/guilds/:id", { onRequest: guard.requireUser, schema: { params: idParam } }, async (request) => detail(request, userId(request)));

  app.post("/api/guilds/propose", { onRequest: guard.requireOnboarded, schema: { body: proposeGuildSchema } }, async (request, reply) =>
    withIdempotency(deps.db, request, reply, { userId: userId(request), scope: "guild.propose", status: 201 }, () =>
      formFromProposal(deps, userId(request), request.body),
    ),
  );

  app.post("/api/guilds/:id/commit", { onRequest: guard.requireOnboarded, schema: { params: idParam, body: commitSchema } }, async (request) => {
    await commitToGuild(deps, userId(request), request.params.id, request.body);
    return detail(request, userId(request));
  });

  app.post("/api/guilds/:id/decline", { onRequest: guard.requireUser, schema: { params: idParam, body: declineSchema } }, async (request) => {
    await declineGuild(deps, userId(request), request.params.id, request.body);
    return detail(request, userId(request));
  });

  app.post("/api/guilds/:id/cancel", { onRequest: guard.requireUser, schema: { params: idParam } }, async (request) => {
    await cancelGuild(deps, userId(request), request.params.id);
    return detail(request, userId(request));
  });

  app.put("/api/guilds/:id/meeting-point", { onRequest: guard.requireUser, schema: { params: idParam, body: meetingPointSchema } }, async (request) => {
    await setMeetingPoint(deps, userId(request), request.params.id, request.body.meetingPoint);
    return detail(request, userId(request));
  });

  app.post("/api/guilds/:id/deposit", { onRequest: guard.requireWallet, schema: { params: idParam, body: vaultDepositSchema } }, async (request) => {
    const result = await depositToVault(deps, userId(request), request.params.id, request.body.asset);
    return { deposit: result, guild: await detail(request, userId(request)) };
  });

  app.post("/api/guilds/:id/evidence", { onRequest: guard.requireUser, schema: { params: idParam, body: evidenceSchema } }, async (request) => {
    await submitGuildEvidence(deps, userId(request), request.params.id, request.body);
    return detail(request, userId(request));
  });

  app.post("/api/guilds/:id/dispute", { onRequest: guard.requireUser, schema: { params: idParam, body: disputeSchema } }, async (request) => {
    await raiseDispute(deps, userId(request), request.params.id, request.body);
    return detail(request, userId(request));
  });

  app.post(
    "/api/disputes/:id/resolve",
    { onRequest: guard.requireUser, schema: { params: idParam, body: resolveDisputeSchema } },
    async (request, reply) => {
      await resolveDispute(deps, userId(request), request.params.id, request.body);
      return reply.status(204).send();
    },
  );
}
