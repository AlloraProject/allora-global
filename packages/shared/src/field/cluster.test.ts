import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CLUSTER_LIMIT, groupPoints, type GeoPoint } from "./cluster";

function crowd(count: number, lon = -122.42, lat = 37.77): GeoPoint[] {
  return Array.from({ length: count }, (_, index) => ({
    lon: lon + (index % 4) * 0.0015,
    lat: lat + Math.floor(index / 4) * 0.0012,
  }));
}

describe("point groups", () => {
  it("leaves ten people on one point as separate markers", () => {
    const groups = groupPoints(crowd(CLUSTER_LIMIT), 3);
    assert.equal(groups.length, CLUSTER_LIMIT);
    assert.equal(groups.every((group) => !group.clustered), true);
  });

  it("groups the eleventh person on that point while the map is zoomed out", () => {
    const groups = groupPoints(crowd(CLUSTER_LIMIT + 1), 3);
    assert.equal(groups.length, 1);
    assert.equal(groups[0]?.clustered, true);
    assert.equal(groups[0]?.items.length, CLUSTER_LIMIT + 1);
  });

  it("separates that crowd again at street zoom", () => {
    const groups = groupPoints(crowd(CLUSTER_LIMIT + 2), 16);
    assert.equal(groups.some((group) => group.clustered), false);
    assert.equal(groups.length, CLUSTER_LIMIT + 2);
  });
});
