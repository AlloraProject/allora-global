import type { FastifyInstance } from "fastify";
import { AppError } from "../errors";

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function originOf(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/**
 * CSRF defence for cookie-authenticated requests: every state-changing API call must come from a
 * trusted origin (Origin, or Referer when Origin is absent) and must not be a cross-site fetch.
 * Combined with SameSite cookies and JSON-only bodies this blocks form-based and simple-request CSRF.
 */
export function registerOriginGuard(app: FastifyInstance, trustedOrigins: string[]): void {
  const trusted = new Set(trustedOrigins.map((o) => new URL(o).origin));
  app.addHook("onRequest", async (request) => {
    if (!MUTATING.has(request.method) || !request.url.startsWith("/api/")) return;
    const fetchSite = request.headers["sec-fetch-site"];
    if (fetchSite === "cross-site") throw new AppError("CSRF_REJECTED", 403, "Cross-site requests are not allowed");
    const origin = originOf(request.headers.origin) ?? originOf(request.headers.referer);
    if (!origin || !trusted.has(origin)) throw new AppError("CSRF_REJECTED", 403, "Request origin is not trusted");
  });
}
