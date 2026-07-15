import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/server.ts", "src/platform/db/migrate.ts", "src/platform/db/seed.ts"],
  format: ["esm"],
  platform: "node",
  target: "node22",
  outDir: "dist",
  clean: true,
  sourcemap: true,
  splitting: true,
  // The shared workspace package ships TypeScript sources, so it is bundled rather than imported at runtime.
  noExternal: ["@allora-global/shared"],
});
