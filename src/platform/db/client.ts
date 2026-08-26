import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;
/** A database handle or an open transaction; services accept either so they compose inside transactions. */
export type DbExecutor = Database | Parameters<Parameters<Database["transaction"]>[0]>[0];

// numeric(78,0) amounts must stay exact: keep them as strings and convert with BigInt in code.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (value) => value);
pg.types.setTypeParser(pg.types.builtins.INT8, (value) => Number(value));

export interface DatabaseHandle {
  db: Database;
  pool: pg.Pool;
  close(): Promise<void>;
}

/**
 * pg-pool re-emits errors from idle clients (server restart, killed backend, network reset) on the
 * pool, and an EventEmitter without an `error` listener throws, which would take the process down.
 * The broken client is already discarded and the next query opens a fresh connection.
 */
export function createDatabase(
  connectionString: string,
  max = 10,
  onIdleClientError: (error: Error) => void = (error) => process.emitWarning(`PostgreSQL idle client error: ${error.message}`),
): DatabaseHandle {
  const pool = new pg.Pool({ connectionString, max, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 5_000 });
  pool.on("error", onIdleClientError);
  const db = drizzle(pool, { schema });
  return { db, pool, close: () => pool.end() };
}

export { schema };
