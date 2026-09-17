import { liveDesk } from "../../../intelligence/liveEvents";
import { typed, type RouteContext } from "./context";
import type { FastifyInstance } from "fastify";

export async function newsRoutes(instance: FastifyInstance, { deps }: RouteContext) {
  const app = typed(instance);
  app.get("/api/news/live", async () => liveDesk(deps.db, deps.clock.now().getTime()));
}
