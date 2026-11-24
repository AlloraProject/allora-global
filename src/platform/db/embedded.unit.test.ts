import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { busyOutputIsLiveApi, isUnrecoverablePgliteFailure, lockDescribesLiveApi, quarantineEmbeddedDataDir } from "./embedded";

describe("built-in database recovery", () => {
  it("recognises a damaged PGlite cluster and ignores an ordinary startup failure", () => {
    const panic = [
      "database system was interrupted; last known up at 2026-11-30 18:09:55 GMT",
      "invalid resource manager ID in checkpoint record",
      "PANIC:  could not locate a valid checkpoint record at 0/1BA8D10",
      "RuntimeError: Aborted(). Build with -sASSERTIONS for more info.",
    ].join("\n");
    assert.equal(isUnrecoverablePgliteFailure(panic), true);
    assert.equal(isUnrecoverablePgliteFailure("PGLITE_BUSY 4821"), false);
    assert.equal(isUnrecoverablePgliteFailure("connect ECONNREFUSED 127.0.0.1:5432"), false);
  });

  it("treats a live API lock as already running and a dead owner as free to replace", () => {
    const alive = (pid: number) => pid === 20 || pid === 10;
    assert.equal(lockDescribesLiveApi("10 20\n", alive), true);
    assert.equal(lockDescribesLiveApi("10 99", (pid) => pid === 10), false);
    assert.equal(lockDescribesLiveApi("10", alive), true);
    assert.equal(busyOutputIsLiveApi("PGLITE_BUSY 10 20", alive), true);
    assert.equal(busyOutputIsLiveApi("PGLITE_BUSY 10 99", (pid) => pid === 10), false);
    assert.equal(busyOutputIsLiveApi("PGLITE_BUSY locked", alive), true);
  });

  it("moves a damaged data directory aside and keeps only the newest backup", async () => {
    const root = mkdtempSync(join(tmpdir(), "pglite-quarantine-"));
    const dir = join(root, "pglite");
    mkdirSync(dir);
    writeFileSync(join(dir, "marker.txt"), "keep");
    const oldBackup = join(root, "pglite.corrupt-1");
    mkdirSync(oldBackup);
    writeFileSync(join(oldBackup, "old.txt"), "old");

    const dest = await quarantineEmbeddedDataDir(dir);

    assert.equal(existsSync(dir), false);
    assert.equal(existsSync(oldBackup), false);
    assert.equal(readFileSync(join(dest, "marker.txt"), "utf8"), "keep");
  });
});
