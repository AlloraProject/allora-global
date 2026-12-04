import Fastify, { type FastifyBaseLogger, type FastifyInstance } from "fastify";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import cors from "@fastify/cors";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { fromNodeHeaders } from "better-auth/node";
import secureJson from "secure-json-parse";
import type { AppDeps } from "../context";
import { uuidv7 } from "../ids";
import { createAuth, type Auth } from "./auth";
import { registerErrorHandler } from "./errorHandler";
import { registerOriginGuard } from "./security";
import { guards } from "./requestContext";
import { publicRoutes } from "./routes/public";
import { participantRoutes } from "./routes/participant";
import { guildRoutes } from "./routes/guilds";
import { executionRoutes } from "./routes/execution";
import { communityRoutes } from "./routes/community";
import { fieldRoutes } from "./routes/field";
import { messageRoutes } from "./routes/messages";
import { newsRoutes } from "./routes/news";
import { socialRoutes } from "./routes/social";
import { placeRoutes } from "./routes/places";
import { accessRoutes } from "./routes/access";
import { devEntryRoutes } from "./routes/devEntry";

export interface BuildAppOptions {
  loggerInstance?: FastifyBaseLogger;
  /** Additional browser origins allowed to call the API directly (normally empty: the client proxies /api). */
  corsOrigins?: string[];
}

export async function buildApp(deps: AppDeps, options: BuildAppOptions = {}): Promise<{ app: FastifyInstance; auth: Auth }> {
  const app = Fastify({
    loggerInstance: options.loggerInstance,
    logger: options.loggerInstance ? undefined : false,
    trustProxy: deps.config.TRUST_PROXY === "true" ? true : deps.config.TRUST_PROXY,
    bodyLimit: 64 * 1024,
    requestIdHeader: "x-request-id",
    genReqId: () => uuidv7(),
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  // JSON is the only accepted body type: blocks form/text-plain CSRF payloads. Empty JSON bodies are
  // allowed for actions without a payload; prototype-poisoning keys are rejected.
  app.removeContentTypeParser(["application/json", "text/plain"]);
  app.addContentTypeParser("application/json", { parseAs: "string" }, (_request, body, done) => {
    const text = (body as string).trim();
    if (text === "") return done(null, undefined);
    try {
      done(null, secureJson.parse(text, undefined, { protoAction: "error", constructorAction: "error" }));
    } catch {
      done(Object.assign(new Error("Malformed JSON body"), { statusCode: 400, code: "INVALID_JSON" }), undefined);
    }
  });

  app.addHook("onSend", async (request, reply) => {
    reply.header("x-request-id", request.id);
    if (request.url.startsWith("/api/") && !reply.hasHeader("cache-control")) reply.header("cache-control", "no-store");
  });

  await app.register(helmet, { contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } } });
  await app.register(rateLimit, {
    global: true,
    max: deps.config.NODE_ENV === "test" ? 10_000 : 300,
    timeWindow: "1 minute",
    keyGenerator: (request) => request.ip,
  });
  if (options.corsOrigins && options.corsOrigins.length > 0) {
    await app.register(cors, { origin: options.corsOrigins, credentials: true, methods: ["GET", "POST", "PUT", "DELETE"] });
  }

  registerErrorHandler(app);
  registerOriginGuard(app, deps.config.trustedOrigins);

  const auth = createAuth(deps);
  app.route({
    method: ["GET", "POST"],
    url: "/api/auth/*",
    config: { rateLimit: { max: deps.config.NODE_ENV === "test" ? 10_000 : 60, timeWindow: "1 minute" } },
    async handler(request, reply) {
      const url = new URL(request.url, deps.config.APP_ORIGIN);
      const req = new Request(url.toString(), {
        method: request.method,
        headers: fromNodeHeaders(request.headers),
        ...(request.body !== undefined && request.method !== "GET" ? { body: JSON.stringify(request.body) } : {}),
      });
      const response = await auth.handler(req);
      reply.status(response.status);
      response.headers.forEach((value, key) => {
        if (key.toLowerCase() !== "set-cookie") reply.header(key, value);
      });
      const cookies = response.headers.getSetCookie();
      if (cookies.length > 0) reply.header("set-cookie", cookies);
      return reply.send(response.body ? await response.text() : null);
    },
  });

  const context = { deps, auth, guard: guards(auth, deps) };
  await app.register(async (scope) => publicRoutes(scope, context));
  await app.register(async (scope) => participantRoutes(scope, context));
  await app.register(async (scope) => guildRoutes(scope, context));
  await app.register(async (scope) => executionRoutes(scope, context));
  await app.register(async (scope) => communityRoutes(scope, context));
  await app.register(async (scope) => fieldRoutes(scope, context));
  await app.register(async (scope) => messageRoutes(scope, context));
  await app.register(async (scope) => newsRoutes(scope, context));
  await app.register(async (scope) => socialRoutes(scope, context));
  await app.register(async (scope) => placeRoutes(scope, deps));
  await app.register(async (scope) => accessRoutes(scope, context));
  await app.register(async (scope) => devEntryRoutes(scope, context));

  return { app, auth };
}
