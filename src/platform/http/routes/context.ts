import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { AppDeps } from "../../context";
import type { Auth } from "../auth";
import type { guards } from "../requestContext";

export interface RouteContext {
  deps: AppDeps;
  auth: Auth;
  guard: ReturnType<typeof guards>;
}

export const typed = (app: FastifyInstance) => app.withTypeProvider<ZodTypeProvider>();
