/**
 * Built-in database for machines that only have Node.js. PGlite is PostgreSQL compiled to
 * WebAssembly and runs in a child process. The socket server speaks the normal Postgres protocol,
 * so the rest of the app keeps using `pg` and the existing SQL migrations. Set DATABASE_URL to a
 * postgres:// URL to use a standalone PostgreSQL server instead.
 *
 * A killed PGlite process can leave a data directory that Postgres cannot recover. Startup then
 * moves that directory aside and creates a new one, instead of aborting `npm run dev` or `npm start`.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { projectPath } from "../paths";

export function isEmbeddedDatabaseUrl(url: string): boolean {
  return url === "pglite" || url.startsWith("pglite:");
}

/** Postgres panicked or the WASM runtime aborted. The data directory cannot be opened again. */
export function isUnrecoverablePgliteFailure(output: string): boolean {
  return /Aborted\(\)|PANIC:|could not locate a valid checkpoint|invalid resource manager ID in checkpoint record/i.test(output);
}

export function isLiveProcess(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** A lock file left by a database host whose API process is still running. */
export function lockDescribesLiveApi(lockText: string, alive: (pid: number) => boolean = isLiveProcess): boolean {
  const parts = lockText.trim().split(/\s+/);
  const hostPid = Number(parts[0]);
  const apiPid = Number(parts[1]);
  if (!alive(hostPid)) return false;
  if (!Number.isInteger(apiPid) || apiPid <= 0) return true;
  return alive(apiPid);
}

/** Host output that means an API process still owns the built-in database. */
export function busyOutputIsLiveApi(output: string, alive: (pid: number) => boolean = isLiveProcess): boolean {
  const line = output
    .split(/\r?\n/)
    .map((entry) => entry.trim())
    .filter((entry) => entry.startsWith("PGLITE_BUSY"))
    .at(-1);
  if (!line) return false;
  const match = /^PGLITE_BUSY(?: (\d+))?(?: (\d+))?$/.exec(line);
  if (!match?.[1]) return true;
  const apiPid = match[2] === undefined ? undefined : Number(match[2]);
  if (apiPid === undefined) return true;
  return alive(apiPid);
}

/** True when another API process already holds the built-in database. A postgres:// URL is never held here. */
export function embeddedDatabaseHeldByLiveApi(url: string, alive: (pid: number) => boolean = isLiveProcess): boolean {
  if (!isEmbeddedDatabaseUrl(url)) return false;
  try {
    return lockDescribesLiveApi(readFileSync(`${dataDir(url)}.lock`, "utf8"), alive);
  } catch {
    return false;
  }
}

interface Embedded {
  url: string;
  stop: () => Promise<void>;
}

interface HostReady {
  ok: true;
  url: string;
  stop: () => Promise<void>;
}

interface HostFailed {
  ok: false;
  code: number | null;
  output: string;
}

let embedded: Embedded | null = null;

function dataDir(url: string): string {
  const specified = url.startsWith("pglite:") ? url.slice("pglite:".length) : "";
  return projectPath(specified || ".data/pglite");
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function renameWithRetry(from: string, to: string): Promise<void> {
  let last: unknown;
  for (let attempt = 0; attempt < 25; attempt += 1) {
    try {
      renameSync(from, to);
      return;
    } catch (error) {
      last = error;
      await delay(200);
    }
  }
  throw last;
}

/** Move a damaged data directory out of the way. Keeps the newest backup and removes older ones. */
export async function quarantineEmbeddedDataDir(dir: string): Promise<string> {
  const folder = dirname(dir);
  const base = basename(dir);
  const dest = join(folder, `${base}.corrupt-${Date.now()}`);
  await renameWithRetry(dir, dest);
  for (const entry of readdirSync(folder)) {
    const path = join(folder, entry);
    if (path === dest || !entry.startsWith(`${base}.corrupt-`)) continue;
    try {
      rmSync(path, { recursive: true, force: true });
    } catch {
      // An old backup that is still locked does not block the new database.
    }
  }
  return dest;
}

function failureSummary(output: string): string {
  const lines = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const interesting = lines.filter((line) => /PANIC|FATAL|Aborted|Error|PGLITE_|could not locate|invalid resource manager/i.test(line));
  return (interesting.length > 0 ? interesting : lines).slice(-12).join("\n");
}

function stopHost(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => child.kill(), 10_000);
    child.once("close", () => {
      clearTimeout(timer);
      resolve();
    });
    if (child.stdin && !child.stdin.destroyed) {
      child.stdin.write("stop\n");
      child.stdin.end();
    } else {
      child.kill();
    }
  });
}

function runHost(dir: string): Promise<HostReady | HostFailed> {
  const child = spawn(process.execPath, [projectPath("scripts/pglite-host.mjs"), dir, String(process.pid)], {
    cwd: projectPath(),
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
  let output = "";
  let settled = false;

  return new Promise((resolve) => {
    const finish = (result: HostReady | HostFailed) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      child.kill();
      finish({ ok: false, code: null, output: `${output}\nThe built-in database timed out while starting.` });
    }, 120_000);

    const take = (chunk: Buffer) => {
      output += chunk.toString();
      const url = output.match(/^PGLITE_READY (\S+)/m)?.[1];
      if (!url) return;
      finish({ ok: true, url, stop: () => stopHost(child) });
    };
    child.stdout.on("data", take);
    child.stderr.on("data", take);
    child.on("error", (error) => finish({ ok: false, code: null, output: `${output}\n${error.message}` }));
    child.on("close", (code) => finish({ ok: false, code, output }));
  });
}

async function startHost(dir: string): Promise<HostReady | HostFailed> {
  let result = await runHost(dir);
  for (let attempt = 0; attempt < 20 && !result.ok && result.code === 2 && !busyOutputIsLiveApi(result.output); attempt += 1) {
    await delay(500);
    result = await runHost(dir);
  }
  return result;
}

/**
 * Start the built-in database if needed and return a postgres:// URL the pool can use.
 * Returns null when another live API already owns it; the caller should exit without starting a second one.
 */
export async function resolveDatabaseUrl(url: string): Promise<string | null> {
  if (!isEmbeddedDatabaseUrl(url)) return url;
  if (embedded) return embedded.url;
  if (embeddedDatabaseHeldByLiveApi(url)) return null;
  const dir = dataDir(url);
  mkdirSync(dir, { recursive: true });
  let host = await startHost(dir);
  if (!host.ok && host.code === 2) return null;
  if (!host.ok && isUnrecoverablePgliteFailure(host.output)) {
    const backup = await quarantineEmbeddedDataDir(dir);
    process.stderr.write(
      `Built-in database at ${dir} could not start because its files are damaged. Moved them to ${backup} and created a new database.\n`,
    );
    mkdirSync(dir, { recursive: true });
    host = await startHost(dir);
  }
  if (!host.ok && host.code === 2) return null;
  if (!host.ok) {
    throw new Error(`The built-in database failed to start.\n${failureSummary(host.output)}`);
  }
  embedded = { url: host.url, stop: host.stop };
  return host.url;
}

export async function stopEmbeddedDatabase(): Promise<void> {
  const current = embedded;
  embedded = null;
  await current?.stop();
}
