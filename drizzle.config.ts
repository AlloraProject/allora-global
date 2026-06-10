import { defineConfig } from "drizzle-kit";
import { config } from "./src/platform/config";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/platform/db/schema/index.ts",
  out: "./drizzle",
  dbCredentials: { url: config().DATABASE_URL },
  strict: true,
  verbose: false,
});
