import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { cursorQuerySchema, operationRejectedSchema, operationSubmittedSchema, simulationLabSchema, topicFundSchema } from "@allora-global/shared/contracts";
import {
  getOperation,
  listOperations,
  markAwaitingSignature,
  prepareTopicFund,
  reportRejected,
  reportSubmitted,
} from "../../../execution/operations";
import { runSimulationLab } from "../../../application/simulation";
import { errors } from "../../errors";
import { idempotencyKey } from "../idempotency";
import { userId } from "../requestContext";
import { typed, type RouteContext } from "./context";

const idParam = z.object({ id: z.string().min(1).max(64) });

export async function executionRoutes(instance: FastifyInstance, { deps, guard }: RouteContext) {
  const app = typed(instance);

  app.get("/api/operations", { onRequest: guard.requireUser, schema: { querystring: cursorQuerySchema } }, async (request) =>
    listOperations(deps, userId(request), request.query.cursor, request.query.limit),
  );

  app.get("/api/operations/:id", { onRequest: guard.requireUser, schema: { params: idParam } }, async (request) =>
    getOperation(deps, userId(request), request.params.id),
  );

  app.post("/api/operations/topic-fund", { onRequest: guard.requireWallet, schema: { body: topicFundSchema } }, async (request, reply) => {
    const key = idempotencyKey(request, true) as string;
    const op = await prepareTopicFund(deps, userId(request), request.body, key);
    return reply.status(201).send(op);
  });

  app.post("/api/operations/:id/signing", { onRequest: guard.requireWallet, schema: { params: idParam } }, async (request) =>
    markAwaitingSignature(deps, userId(request), request.params.id),
  );

  app.post("/api/operations/:id/submitted", { onRequest: guard.requireWallet, schema: { params: idParam, body: operationSubmittedSchema } }, async (request) =>
    reportSubmitted(deps, userId(request), request.params.id, request.body.txHash),
  );

  app.post("/api/operations/:id/rejected", { onRequest: guard.requireUser, schema: { params: idParam, body: operationRejectedSchema } }, async (request) =>
    reportRejected(deps, userId(request), request.params.id, request.body),
  );

  app.post(
    "/api/simulation/lab",
    {
      onRequest: guard.requireUser,
      schema: { body: simulationLabSchema },
      config: { rateLimit: { max: 3, timeWindow: "1 minute" } },
    },
    async (request) => {
      if (!deps.config.SIMULATION_LAB_ENABLED) throw errors.featureDisabled("The simulation lab");
      return runSimulationLab(deps, request.body.epochs);
    },
  );
}
