import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { config } from "../config";
import { projectPath } from "../paths";
import { createDatabase } from "./client";
import { resolveDatabaseUrl, stopEmbeddedDatabase } from "./embedded";

const MIGRATIONS_DIR = projectPath("drizzle");

/** Apply pending SQL migrations from ./drizzle in order; already-applied migrations are skipped. */
export async function runMigrations(connectionString: string): Promise<void> {
  const handle = createDatabase(connectionString, 1);
  try {
    await migrate(handle.db, { migrationsFolder: MIGRATIONS_DIR });
  } finally {
    await handle.close();
  }
}

const isEntrypoint = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  const configured = process.env.MIGRATE_DATABASE_URL ?? config().DATABASE_URL;
  const url = await resolveDatabaseUrl(configured);
  if (url === null) process.exit(0);
  runMigrations(url)
    .then(() => {
      console.log(configured === url ? `Migrations applied to ${new URL(url).pathname.slice(1)}` : "Migrations applied to the built-in database");
    })
    .catch((error: unknown) => {
      console.error("Migration failed:", error);
      process.exitCode = 1;
    })
    .finally(() => stopEmbeddedDatabase());
}
