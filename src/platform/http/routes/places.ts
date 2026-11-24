import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { findState, US_STATE_LIST } from "@allora-global/shared/social";
import type { AppDeps } from "../../context";
import { nearestCity, searchCities } from "../../../places/cities";

const coordinate = { lat: z.coerce.number().gte(-90).lte(90), lon: z.coerce.number().gte(-180).lte(180) };

/** Real places for the State / City / Street picker. States and cities are served from the bundled list. */
export async function placeRoutes(fastify: FastifyInstance, deps: AppDeps): Promise<void> {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  app.get("/api/places/states", async (_request, reply) => {
    reply.header("cache-control", "public, max-age=86400");
    return { items: US_STATE_LIST };
  });

  app.get(
    "/api/places/cities",
    { schema: { querystring: z.object({ q: z.string().trim().max(60).optional(), state: z.string().trim().max(40).optional(), limit: z.coerce.number().int().min(1).max(50).optional() }) } },
    async (request) => ({ items: searchCities(request.query) }),
  );

  app.get(
    "/api/places/streets",
    {
      config: { rateLimit: { max: deps.config.NODE_ENV === "test" ? 10_000 : 90, timeWindow: "1 minute" } },
      schema: { querystring: z.object({ q: z.string().trim().min(1).max(80), city: z.string().trim().min(1).max(80), state: z.string().trim().min(2).max(40), ...coordinate }) },
    },
    async (request) => deps.streets.search(request.query),
  );

  /** Device coordinates to the nearest listed city, plus the street when the street search answers. */
  app.get("/api/places/locate", { schema: { querystring: z.object(coordinate) } }, async (request) => {
    const { lat, lon } = request.query;
    const city = nearestCity(lat, lon);
    if (!city) return { place: null };
    const street = await deps.streets.reverse(lat, lon);
    return { place: { state: findState(city.stateCode)!.name, city: city.name, street, lat, lon } };
  });
}
