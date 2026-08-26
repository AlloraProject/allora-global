/**
 * API process for the Playwright suite: the `_test` database reset and seeded at the real current
 * time (the browser runs on the real clock), the scheduler on a short interval, and the E2E web
 * server as the trusted browser origin.
 */
import pino from "pino";
import { buildDeps } from "../src/platform/bootstrap";
import { buildApp } from "../src/platform/http/app";
import { runMigrations } from "../src/platform/db/migrate";
import { seed } from "../src/platform/db/seed";
import { startScheduler } from "../src/platform/scheduler";
import { resetDatabase, testConfig } from "../tests/integration/harness";

const config = testConfig({
  API_PORT: process.env.E2E_API_PORT ?? "4300",
  APP_ORIGIN: process.env.E2E_WEB_ORIGIN ?? "http://localhost:3300",
  SCHEDULER_ENABLED: "true",
  SCHEDULER_INTERVAL_MS: "1000",
  LOG_LEVEL: "warn",
});
const logger = pino({ level: config.LOG_LEVEL });

await runMigrations(config.DATABASE_URL);
const { deps, database } = buildDeps(config, logger);
await resetDatabase(deps);
await seed(deps.db, { now: new Date() });

const { app } = await buildApp(deps, { loggerInstance: logger });
const scheduler = startScheduler(deps);
await app.listen({ host: config.API_HOST, port: config.API_PORT });

async function shutdown() {
  await scheduler.stop();
  await app.close();
  await database.close();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
