import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { config } from "../config";
import { createDatabase } from "./client";

const MIGRATIONS_DIR = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../drizzle");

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
  const url = process.env.MIGRATE_DATABASE_URL ?? config().DATABASE_URL;
  runMigrations(url)
    .then(() => {
      console.log(`Migrations applied to ${new URL(url).pathname.slice(1)}`);
    })
    .catch((error: unknown) => {
      console.error("Migration failed:", error);
      process.exitCode = 1;
    });
}
