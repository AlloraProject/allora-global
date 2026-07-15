import type { FastifyError, FastifyInstance } from "fastify";
import { hasZodFastifySchemaValidationErrors } from "fastify-type-provider-zod";
import { ZodError } from "zod";
import type { ApiErrorBody } from "@allora-global/shared/contracts";
import { AppError } from "../errors";

/** One JSON error shape for every failure; internal details are logged, never returned. */
export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((error: FastifyError | AppError | ZodError | Error, request, reply) => {
    const send = (status: number, body: ApiErrorBody["error"]) => reply.status(status).send({ error: body, requestId: request.id } satisfies ApiErrorBody);

    if (error instanceof AppError) {
      if (error.status >= 500) request.log.error({ err: error }, error.message);
      return send(error.status, { code: error.code, message: error.message, details: error.details });
    }
    if (hasZodFastifySchemaValidationErrors(error)) {
      return send(400, {
        code: "VALIDATION_ERROR",
        message: error.validation[0]?.message ?? "Invalid request",
        details: error.validation.map((v) => ({ path: v.instancePath, message: v.message })),
      });
    }
    if (error instanceof ZodError) {
      return send(400, { code: "VALIDATION_ERROR", message: error.issues[0]?.message ?? "Invalid request", details: error.issues });
    }
    const fastifyError = error as FastifyError;
    if (fastifyError.statusCode === 429) {
      return send(429, { code: "RATE_LIMITED", message: "Too many requests; slow down and retry shortly" });
    }
    if (fastifyError.statusCode && fastifyError.statusCode >= 400 && fastifyError.statusCode < 500) {
      return send(fastifyError.statusCode, { code: fastifyError.code ?? "BAD_REQUEST", message: fastifyError.message });
    }
    request.log.error({ err: error }, "unhandled error");
    return send(500, { code: "INTERNAL_ERROR", message: "Something went wrong on our side. The error has been logged." });
  });

  app.setNotFoundHandler((request, reply) =>
    reply.status(404).send({ error: { code: "NOT_FOUND", message: `No route for ${request.method} ${request.url.split("?")[0]}` }, requestId: request.id }),
  );
}
