/**
 * Built-in database for machines that only have Node.js. PGlite is PostgreSQL compiled to
 * WebAssembly; the socket server speaks the normal Postgres protocol, so the rest of the app
 * keeps using `pg` and the existing SQL migrations. Set DATABASE_URL to a postgres:// URL to
 * use a standalone PostgreSQL server instead.
 */
import { mkdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { projectPath } from "../paths";

export function isEmbeddedDatabaseUrl(url: string): boolean {
  return url === "pglite" || url.startsWith("pglite:");
}

interface Embedded {
  url: string;
  stop: () => Promise<void>;
}

let embedded: Embedded | null = null;

function dataDir(url: string): string {
  const specified = url.startsWith("pglite:") ? url.slice("pglite:".length) : "";
  return projectPath(specified || ".data/pglite");
}

/** Start the built-in database if needed and return a postgres:// URL the pool can use. */
export async function resolveDatabaseUrl(url: string): Promise<string> {
  if (!isEmbeddedDatabaseUrl(url)) return url;
  if (embedded) return embedded.url;
  const dir = dataDir(url);
  mkdirSync(dir, { recursive: true });
  const db = await PGlite.create(dir);
  const server = new PGLiteSocketServer({ db, host: "127.0.0.1", port: 0, maxConnections: 20 });
  await server.start();
  const port = Number(server.getServerConn().split(":").at(-1));
  if (!Number.isInteger(port) || port <= 0) throw new Error("The built-in database did not report a port");
  const connectionString = `postgres://postgres:postgres@127.0.0.1:${port}/postgres`;
  embedded = {
    url: connectionString,
    async stop() {
      await server.stop();
      await db.close();
    },
  };
  return connectionString;
}

export async function stopEmbeddedDatabase(): Promise<void> {
  const current = embedded;
  embedded = null;
  await current?.stop();
}
