import { existsSync } from "node:fs";
import { resolve } from "node:path";
import pino from "pino";
import { embeddedDatabaseHeldByLiveApi, resolveDatabaseUrl, stopEmbeddedDatabase } from "./platform/db/embedded";

const envFile = resolve(process.cwd(), ".env");
if (existsSync(envFile) && !process.env.ALLORA_GLOBAL_SKIP_ENV_FILE) process.loadEnvFile(envFile);
if (embeddedDatabaseHeldByLiveApi(process.env.DATABASE_URL ?? "pglite")) process.exit(0);

const { config } = await import("./platform/config");
const { buildDeps } = await import("./platform/bootstrap");
const { runMigrations } = await import("./platform/db/migrate");
const { seed } = await import("./platform/db/seed");
const { buildApp } = await import("./platform/http/app");
const { startScheduler } = await import("./platform/scheduler");
const { trustSystemCertificates } = await import("./platform/trust");

trustSystemCertificates();
const cfg = config();
const embedded = cfg.databaseDriver === "embedded";
const resolvedDatabaseUrl = embedded ? await resolveDatabaseUrl(cfg.DATABASE_URL) : cfg.DATABASE_URL;
if (resolvedDatabaseUrl === null) process.exit(0);
const databaseUrl = resolvedDatabaseUrl;
if (embedded) await runMigrations(databaseUrl);
const runtime = { ...cfg, DATABASE_URL: databaseUrl };
const logger = pino({
  level: cfg.LOG_LEVEL,
  redact: {
    paths: ["req.headers.cookie", "req.headers.authorization", "res.headers['set-cookie']", "*.password", "*.signature", "*.apiKey"],
    censor: "[redacted]",
  },
  ...(cfg.NODE_ENV === "development" && process.stdout.isTTY
    ? { transport: { target: "pino-pretty", options: { translateTime: "HH:MM:ss", ignore: "pid,hostname" } } }
    : {}),
});

const { deps, database } = buildDeps(runtime, logger);
if (embedded) await seed(deps.db);
const { app } = await buildApp(deps, { loggerInstance: logger });
const scheduler = cfg.SCHEDULER_ENABLED ? startScheduler(deps) : null;

if (cfg.usingDevSecrets) {
}


const listenLevel = app.log.level;
app.log.level = "silent";
try {
  await app.listen({ host: cfg.API_HOST, port: cfg.API_PORT });
} finally {
  app.log.level = listenLevel;
}

let closing = false;
async function shutdown(signal: string) {
  if (closing) return;
  closing = true;
  logger.info({ signal }, "shutting down");
  await scheduler?.stop();
  await app.close();
  await database.close();
  await stopEmbeddedDatabase();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
