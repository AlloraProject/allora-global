/**
 * Email/password authentication with Better Auth: scrypt password hashing, database-backed
 * sessions in httpOnly cookies, origin and Fetch-Metadata CSRF checks against trusted origins, and
 * per-route rate limits. The registration rules shared with the client are enforced here as well.
 */
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { registerSchema } from "@allora-global/shared/contracts";
import type { AppDeps } from "../context";
import { account, session, user, verification } from "../db/schema";
import { uuidv7 } from "../ids";
import { recordActivity } from "../../application/activity";

export function createAuth(deps: AppDeps) {
  const cfg = deps.config;
  return betterAuth({
    appName: "Allora Global",
    baseURL: cfg.APP_ORIGIN,
    basePath: "/api/auth",
    secret: cfg.BETTER_AUTH_SECRET,
    trustedOrigins: cfg.trustedOrigins,
    database: drizzleAdapter(deps.db, { provider: "pg", schema: { user, session, account, verification } }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      autoSignIn: true,
    },
    session: {
      expiresIn: cfg.SESSION_TTL_DAYS * 24 * 60 * 60,
      updateAge: 24 * 60 * 60,
    },
    rateLimit: {
      enabled: cfg.NODE_ENV !== "test",
      window: 60,
      max: 120,
      storage: "memory",
      customRules: {
        "/sign-in/email": { window: 60, max: 10 },
        "/sign-up/email": { window: 60, max: 5 },
      },
    },
    advanced: {
      useSecureCookies: cfg.NODE_ENV === "production",
      database: { generateId: () => uuidv7() },
      ipAddress: { ipAddressHeaders: ["x-forwarded-for"] },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-up/email") return;
        const parsed = registerSchema.safeParse(ctx.body);
        if (!parsed.success) {
          throw new APIError("BAD_REQUEST", { message: parsed.error.issues[0]?.message ?? "Invalid registration details" });
        }
      }),
    },
    databaseHooks: {
      user: {
        create: {
          after: async (created) => {
            await recordActivity(deps.db, { userId: created.id, type: "account.created", subjectType: "user", subjectId: created.id });
          },
        },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
