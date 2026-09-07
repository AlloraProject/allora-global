/**
 * Published field directory and the zoom-gated presence used by the state map.
 * Routes are returned only for a street-level neighborhood. A wide view never receives them.
 */
import { z } from "zod";
import { INDIVIDUAL_ZOOM } from "@allora-global/shared/field";
import { fieldPresence, listFieldPeople } from "../../../application/field/presence";
import { errors } from "../../errors";
import { typed, type RouteContext } from "./context";
import type { FastifyInstance } from "fastify";

const peopleQuery = z.object({
  state: z.string().trim().min(2).max(40).optional(),
});

const presenceQuery = z
  .object({
    west: z.coerce.number().gte(-180).lte(180),
    south: z.coerce.number().gte(-90).lte(90),
    east: z.coerce.number().gte(-180).lte(180),
    north: z.coerce.number().gte(-90).lte(90),
    zoom: z.coerce.number().gte(0).lte(22),
  })
  .refine((box) => box.south < box.north && box.west <= box.east, { message: "Bounds do not cover an area" });

export async function fieldRoutes(instance: FastifyInstance, { deps }: RouteContext) {
  const app = typed(instance);

  app.get("/api/field/people", { schema: { querystring: peopleQuery } }, async (request) => {
    const items = await listFieldPeople(deps.db, request.query.state);
    return { items };
  });

  app.get("/api/field/presence", { schema: { querystring: presenceQuery } }, async (request) => {
    const box = request.query;
    if (box.zoom >= INDIVIDUAL_ZOOM && box.north - box.south > 40) {
      throw errors.validation("Zoom in before asking for individual people");
    }
    return fieldPresence(deps.db, box, deps.clock.now());
  });
}
