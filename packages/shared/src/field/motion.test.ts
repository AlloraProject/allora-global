import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_REVEAL_SPAN_DEGREES,
  MOTION_EPOCH_MS,
  ROAD_ZOOM,
  WALK_MPS,
  haversineMeters,
  measurePath,
  motionIsRevealed,
  positionAtTime,
  type LngLat,
} from "./motion";

const NORTH: LngLat[] = [
  [-122.4, 37.7],
  [-122.4, 37.709],
];

describe("road motion", () => {
  it("measures a northbound kilometre", () => {
    const metric = measurePath(NORTH);
    assert.ok(metric.total > 900 && metric.total < 1_100, `expected about 1 km, got ${metric.total}`);
  });

  it("starts at the first corner when the clock is at the epoch", () => {
    const point = positionAtTime(NORTH, WALK_MPS, MOTION_EPOCH_MS);
    assert.equal(point[0], NORTH[0]![0]);
    assert.equal(point[1], NORTH[0]![1]);
  });

  it("walks north at about 1.4 metres per second and then loops", () => {
    const metric = measurePath(NORTH);
    const after = positionAtTime(NORTH, WALK_MPS, MOTION_EPOCH_MS + 100_000);
    const moved = haversineMeters(NORTH[0]!, after);
    assert.ok(Math.abs(moved - 142) < 2, `expected about 142 m, got ${moved}`);
    assert.ok(after[1] > NORTH[0]![1]);

    const looped = positionAtTime(NORTH, metric.total, MOTION_EPOCH_MS + 1_000);
    assert.ok(Math.abs(looped[1] - NORTH[0]![1]) < 1e-9);
    assert.ok(Math.abs(looped[0] - NORTH[0]![0]) < 1e-9);
  });

  it("hides movement until the map is at street zoom and the view is a neighborhood", () => {
    assert.equal(motionIsRevealed(ROAD_ZOOM - 0.1, 0.02), false);
    assert.equal(motionIsRevealed(ROAD_ZOOM, 0.02), true);
    assert.equal(motionIsRevealed(18, MAX_REVEAL_SPAN_DEGREES + 0.01), false);
    assert.equal(motionIsRevealed(16, 0), false);
  });
});
