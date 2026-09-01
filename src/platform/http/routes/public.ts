import type { FastifyInstance } from "fastify";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { publicConfig } from "../../publicConfig";
import { computeTerritoryDto } from "../../../application/territory";
import { listTemplates } from "../../../application/templates";
import { listRoles } from "../../../participant/profiles";
import { topicDto } from "../../../intelligence/topicView";
import { networkInference, networkStatus } from "../../../intelligence/allora/networkView";
import { loadBenchmark } from "../../../intelligence/benchmark";
import { typed, type RouteContext } from "./context";

export async function publicRoutes(instance: FastifyInstance, { deps }: RouteContext) {
  const app = typed(instance);

  app.get("/api/health", async () => {
    let database = "ok";
    try {
      await deps.db.execute(sql`select 1`);
    } catch {
      database = "unavailable";
    }
    return { status: database === "ok" ? "ok" : "degraded", database, executionMode: deps.config.ALLORA_EXECUTION_MODE, time: deps.clock.now().toISOString() };
  });

  app.get("/api/config/public", async () => publicConfig(deps.config));

  app.get("/api/territory", async () => computeTerritoryDto(deps.db, undefined, deps.clock.now()));

  app.get("/api/templates", async () => listTemplates(deps.db));

  app.get("/api/roles", async () => listRoles(deps.db));

  app.get(
    "/api/topics/formation",
    { schema: { querystring: z.object({ scope: z.enum(["all", "participant", "simulated"]).default("all") }) } },
    async (request) => topicDto(deps, request.query.scope),
  );

  app.get(
    "/api/network/status",
    { schema: { querystring: z.object({ network: z.enum(["testnet", "mainnet"]).optional() }) } },
    async (request) => networkStatus(deps, request.query.network),
  );

  app.get(
    "/api/network/inference",
    { schema: { querystring: z.object({ topicId: z.coerce.number().int().positive().optional() }) } },
    async (request) => networkInference(deps, request.query.topicId ?? deps.config.ALLORA_SHOWCASE_TOPIC_ID),
  );

  app.get("/api/research/benchmark", async (_request, reply) => {
    reply.header("cache-control", "public, max-age=3600");
    return loadBenchmark();
  });
}
