/**
 * Starts the API watcher. If another API already holds the built-in database, exit immediately
 * so repeated `npm run dev:api` does not sit on a watcher or print a startup error.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { embeddedDatabaseHeldByLiveApi } from "../src/platform/db/embedded";

const envFile = resolve(process.cwd(), ".env");
if (existsSync(envFile) && !process.env.ALLORA_GLOBAL_SKIP_ENV_FILE) process.loadEnvFile(envFile);
if (embeddedDatabaseHeldByLiveApi(process.env.DATABASE_URL ?? "pglite")) process.exit(0);

const child = spawn(
  process.execPath,
  [resolve("node_modules/tsx/dist/cli.mjs"), "watch", "--clear-screen=false", "src/server.ts"],
  { stdio: "inherit" },
);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    if (!child.killed) child.kill(signal);
  });
}

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
