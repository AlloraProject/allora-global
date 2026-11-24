/**
 * Owns the built-in PGlite process. The API starts this as a child so a damaged data directory
 * can be moved aside after this process exits, and so the database is closed when the API exits.
 */
import { closeSync, openSync, readFileSync, unlinkSync, writeSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const dir = process.argv[2];
const parentPid = Number(process.argv[3]);

if (!dir) {
  console.error("PGLITE_FAILED missing data directory");
  process.exit(1);
}

function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

const lockPath = `${dir}.lock`;
let lockFd = null;

function releaseLock() {
  if (lockFd === null) return;
  const fd = lockFd;
  lockFd = null;
  try {
    closeSync(fd);
  } catch {
    // The descriptor is already closed.
  }
  try {
    unlinkSync(lockPath);
  } catch {
    // Another start already removed the stale lock.
  }
}

function acquireLock() {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const fd = openSync(lockPath, "wx");
      writeSync(fd, `${process.pid} ${parentPid}\n`);
      lockFd = fd;
      return;
    } catch (error) {
      if (error?.code !== "EEXIST") throw error;
      let hostPid = NaN;
      let apiPid = NaN;
      try {
        const parts = readFileSync(lockPath, "utf8").trim().split(/\s+/);
        hostPid = Number(parts[0]);
        apiPid = Number(parts[1]);
      } catch {
        console.error("PGLITE_BUSY locked");
        process.exit(2);
      }
      if (isAlive(hostPid)) {
        const owner = Number.isInteger(apiPid) && apiPid > 0 ? `${hostPid} ${apiPid}` : String(hostPid);
        console.error(`PGLITE_BUSY ${owner}`);
        process.exit(2);
      }
      try {
        unlinkSync(lockPath);
      } catch {
        // The stale lock was removed by the process that holds it.
      }
    }
  }
  console.error("PGLITE_BUSY lock");
  process.exit(2);
}

let db = null;
let server = null;
let closing = false;

const parentWatch = setInterval(() => {
  if (Number.isInteger(parentPid) && parentPid > 0 && !isAlive(parentPid)) void shutdown(0);
}, 500);

async function shutdown(code) {
  if (closing) return;
  closing = true;
  clearInterval(parentWatch);
  try {
    await server?.stop();
    await db?.close();
  } catch (error) {
    console.error(error);
    if (code === 0) code = 1;
  } finally {
    releaseLock();
    process.exit(code);
  }
}

process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  if (chunk.includes("stop")) void shutdown(0);
});
process.on("SIGINT", () => void shutdown(0));
process.on("SIGTERM", () => void shutdown(0));

try {
  acquireLock();
  db = await PGlite.create(dir);
  if (closing) {
    await shutdown(0);
  } else {
    server = new PGLiteSocketServer({ db, host: "127.0.0.1", port: 0, maxConnections: 20 });
    await server.start();
    const port = Number(server.getServerConn().split(":").at(-1));
    if (!Number.isInteger(port) || port <= 0) throw new Error("The built-in database did not report a port");
    if (closing) {
      await shutdown(0);
    } else {
      const handle = process.stdout._handle;
      if (handle && typeof handle.setBlocking === "function") handle.setBlocking(true);
      process.stdout.write(`PGLITE_READY postgres://postgres:postgres@127.0.0.1:${port}/postgres\n`);
    }
  }
} catch (error) {
  console.error(error instanceof Error ? (error.stack ?? error.message) : error);
  console.error("PGLITE_FAILED");
  clearInterval(parentWatch);
  releaseLock();
  process.exit(1);
}
