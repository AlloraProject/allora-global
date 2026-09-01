/**
 * Local PostgreSQL for development without Docker or a system install.
 *
 * Uses the PostgreSQL binaries shipped by the `embedded-postgres` npm packages and runs them as a
 * normal background server through `pg_ctl`, so the database survives between commands. Connection
 * details are read from DATABASE_URL; set an external DATABASE_URL to skip this entirely.
 *
 *   npm run db:start   initialise (first run) and start the cluster, create databases
 *   npm run db:stop    stop the cluster
 *   npm run db:status  report cluster status
 */
import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { arch, platform, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import pg from "pg";
import { config } from "../src/platform/config";
import { isEmbeddedDatabaseUrl } from "../src/platform/db/embedded";

const run = promisify(execFile);
const DATA_DIR = resolve(process.env.EMBEDDED_PG_DATA_DIR ?? ".data/postgres");
const LOG_FILE = resolve(DATA_DIR, "..", "postgres.log");

interface Binaries {
  pg_ctl: string;
  initdb: string;
}

async function binaries(): Promise<Binaries> {
  const key = `${platform()}-${arch()}`;
  const packages: Record<string, string> = {
    "win32-x64": "@embedded-postgres/windows-x64",
    "linux-x64": "@embedded-postgres/linux-x64",
    "linux-arm64": "@embedded-postgres/linux-arm64",
    "darwin-x64": "@embedded-postgres/darwin-x64",
    "darwin-arm64": "@embedded-postgres/darwin-arm64",
  };
  const name = packages[key];
  if (!name) throw new Error(`No embedded PostgreSQL binaries for ${key}; set DATABASE_URL to an existing server.`);
  const mod = (await import(name)) as Binaries;
  return { pg_ctl: mod.pg_ctl, initdb: mod.initdb };
}

function target() {
  const url = new URL(config().DATABASE_URL);
  const host = url.hostname;
  if (!["127.0.0.1", "localhost", "::1"].includes(host)) {
    throw new Error(`DATABASE_URL points to ${host}; the embedded cluster only manages local databases.`);
  }
  const database = decodeURIComponent(url.pathname.slice(1));
  return {
    port: Number(url.port || 5432),
    user: decodeURIComponent(url.username || "postgres"),
    password: decodeURIComponent(url.password || ""),
    databases: [database, `${database}_test`],
  };
}

async function isRunning(bin: Binaries): Promise<boolean> {
  if (!existsSync(join(DATA_DIR, "PG_VERSION"))) return false;
  try {
    await run(bin.pg_ctl, ["status", "-D", DATA_DIR]);
    return true;
  } catch {
    return false;
  }
}

async function initialise(bin: Binaries, user: string, password: string) {
  mkdirSync(DATA_DIR, { recursive: true });
  const pwfile = join(tmpdir(), `allora-pg-${process.pid}.pw`);
  writeFileSync(pwfile, password, { mode: 0o600 });
  try {
    await run(bin.initdb, [
      "-D",
      DATA_DIR,
      "-U",
      user,
      `--pwfile=${pwfile}`,
      "--auth=scram-sha-256",
      "--encoding=UTF8",
      "--no-locale",
    ]);
  } finally {
    rmSync(pwfile, { force: true });
  }
  console.log(`Initialised PostgreSQL cluster in ${DATA_DIR}`);
}

async function ensureDatabases(port: number, user: string, password: string, databases: string[]) {
  const client = new pg.Client({ host: "127.0.0.1", port, user, password, database: "postgres" });
  await client.connect();
  try {
    for (const name of databases) {
      const exists = await client.query("select 1 from pg_database where datname = $1", [name]);
      if (exists.rowCount === 0) {
        await client.query(`create database "${name.replace(/"/g, '""')}"`);
        console.log(`Created database ${name}`);
      }
    }
  } finally {
    await client.end();
  }
}

/**
 * The server outlives pg_ctl and would inherit captured stdio pipes, which keeps execFile waiting
 * forever on Windows. Output goes to the log file instead, and only pg_ctl's exit code is awaited.
 *
 * On Windows pg_ctl runs the server through cmd.exe. A detached pg_ctl has no console, so cmd.exe
 * would open a new console window, and closing that window or pressing Ctrl+C in it stops the
 * database. Not detached, `windowsHide` with ignored stdio gives pg_ctl a console without a window,
 * which the server inherits. Elsewhere `detached` starts a new session, away from terminal signals.
 */
function pgCtlStart(bin: Binaries, port: number): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(
      bin.pg_ctl,
      ["start", "-D", DATA_DIR, "-l", LOG_FILE, "-w", "-t", "60", "-o", `-p ${port} -h 127.0.0.1`],
      { stdio: "ignore", detached: platform() !== "win32", windowsHide: true },
    );
    child.once("error", reject);
    child.once("exit", (code) =>
      code === 0 ? resolvePromise() : reject(new Error(`pg_ctl start exited with code ${code}; see ${LOG_FILE}`)),
    );
  });
}

function embeddedNotice(action: string): boolean {
  if (!isEmbeddedDatabaseUrl(config().DATABASE_URL)) return false;
  console.log(`DATABASE_URL uses the built-in database, so "${action}" is not needed. npm run dev creates it. Set DATABASE_URL to a postgres:// address to manage a separate PostgreSQL server.`);
  return true;
}

async function start() {
  if (embeddedNotice("db:start")) return;
  const bin = await binaries();
  const { port, user, password, databases } = target();
  if (!existsSync(join(DATA_DIR, "PG_VERSION"))) await initialise(bin, user, password);
  if (await isRunning(bin)) {
    console.log(`PostgreSQL already running (data: ${DATA_DIR})`);
  } else {
    await pgCtlStart(bin, port);
    console.log(`PostgreSQL started on 127.0.0.1:${port} (log: ${LOG_FILE})`);
  }
  await ensureDatabases(port, user, password, databases);
}

async function stop() {
  if (embeddedNotice("db:stop")) return;
  const bin = await binaries();
  if (!(await isRunning(bin))) {
    console.log("PostgreSQL is not running");
    return;
  }
  await run(bin.pg_ctl, ["stop", "-D", DATA_DIR, "-m", "fast", "-w"]);
  console.log("PostgreSQL stopped");
}

async function status() {
  if (embeddedNotice("db:status")) return;
  const bin = await binaries();
  console.log((await isRunning(bin)) ? `PostgreSQL running (data: ${DATA_DIR})` : "PostgreSQL is not running");
}

const command = process.argv[2];
const actions: Record<string, () => Promise<void>> = { start, stop, status };
const action = command ? actions[command] : undefined;
if (!action) {
  console.error("Usage: tsx scripts/postgres.ts <start|stop|status>");
  process.exitCode = 1;
} else {
  action().catch((error: unknown) => {
    const err = error as { stderr?: string; message?: string };
    console.error(err.stderr?.trim() || err.message || error);
    process.exitCode = 1;
  });
}
