import assert from "node:assert/strict";
import { once } from "node:events";
import { describe, it } from "node:test";
import { createDatabase } from "../../src/platform/db/client";
import { testConfig } from "./harness";

describe("database connection resilience", () => {
  it("reports a terminated idle connection instead of crashing, then reconnects", async () => {
    const url = testConfig().DATABASE_URL;
    const reported: Error[] = [];
    const handle = createDatabase(url, 2, (error) => reported.push(error));
    const admin = createDatabase(url, 1);
    try {
      const client = await handle.pool.connect();
      const { rows } = await client.query<{ pid: number }>("select pg_backend_pid() as pid");
      client.release();

      const lost = once(handle.pool, "error", { signal: AbortSignal.timeout(10_000) });
      await admin.pool.query("select pg_terminate_backend($1)", [rows[0]!.pid]);
      await lost;
      assert.equal(reported.length, 1, "the idle-client error reaches the handler");

      const after = await handle.pool.query<{ ok: number }>("select 1 as ok");
      assert.equal(after.rows[0]?.ok, 1, "the pool opens a fresh connection for the next query");
    } finally {
      await admin.close();
      await handle.close();
    }
  });
});
