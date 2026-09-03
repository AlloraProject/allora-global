import pino from "pino";
import { config } from "./platform/config";
import { buildDeps } from "./platform/bootstrap";
import { resolveDatabaseUrl, stopEmbeddedDatabase } from "./platform/db/embedded";
import { runMigrations } from "./platform/db/migrate";
import { seed } from "./platform/db/seed";
import { buildApp } from "./platform/http/app";
import { startScheduler } from "./platform/scheduler";

const cfg = config();
const embedded = cfg.databaseDriver === "embedded";
const databaseUrl = embedded ? await resolveDatabaseUrl(cfg.DATABASE_URL) : cfg.DATABASE_URL;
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
  logger.warn("Using development secrets for BETTER_AUTH_SECRET/RUNTIME_SIGNING_SECRET; set real values outside local development");
}
logger.info(
  {
    executionMode: cfg.ALLORA_EXECUTION_MODE,
    inference: deps.inference.kind,
    intentParser: deps.intentParser.kind,
    demoParticipants: cfg.DEMO_PARTICIPANT_SIMULATION,
    databaseDriver: cfg.databaseDriver,
  },
  "Allora Global API starting",
);

await app.listen({ host: cfg.API_HOST, port: cfg.API_PORT });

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
