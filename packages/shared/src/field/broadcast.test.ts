import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { broadcastDwells, refreshAfterMs } from "./broadcast";

describe("live desk timing", () => {
  it("holds a story longer when the real gap before it was longer", () => {
    const start = Date.parse("2026-11-10T00:00:00.000Z");
    const times = [start, start + 60_000, start + 60_000 + 10 * 60_000];
    const dwells = broadcastDwells(times);
    assert.equal(dwells.length, 3);
    assert.ok(dwells[2]! > dwells[1]!, `${dwells[2]} should outlast ${dwells[1]}`);
  });

  it("keeps equal real gaps on the same hold", () => {
    const start = Date.parse("2026-11-10T00:00:00.000Z");
    const times = [0, 1, 2, 3].map((step) => start + step * 4 * 60_000);
    const dwells = broadcastDwells(times);
    assert.equal(new Set(dwells).size, 1);
  });

  it("asks again sooner when events are arriving close together", () => {
    const start = Date.parse("2026-11-10T00:00:00.000Z");
    const burst = [0, 1, 2].map((step) => start + step * 2 * 60_000);
    const quiet = [0, 1].map((step) => start + step * 3 * 60 * 60_000);
    assert.ok(refreshAfterMs(burst) < refreshAfterMs(quiet));
  });
});
