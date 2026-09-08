import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { earthPosition, zoomForEarthDistance } from "./earth";

function length(point: [number, number, number]): number {
  return Math.hypot(point[0], point[1], point[2]);
}

describe("earth position", () => {
  it("puts the north pole on the top of the sphere", () => {
    const pole = earthPosition(90, 0, 2);
    assert.ok(Math.abs(pole[1] - 2) < 1e-9);
    assert.ok(Math.abs(pole[0]) < 1e-9 && Math.abs(pole[2]) < 1e-9);
  });

  it("keeps every region on the surface", () => {
    for (const [lat, lon] of [
      [37.77, -122.42],
      [40.71, -74.0],
      [61.22, -149.9],
      [21.31, -157.86],
      [-33.87, 151.21],
    ] as const) {
      assert.ok(Math.abs(length(earthPosition(lat, lon, 1)) - 1) < 1e-9);
    }
  });

  it("faces the Americas toward a camera on the positive Z axis", () => {
    const sanFrancisco = earthPosition(37.77, -122.42);
    assert.ok(sanFrancisco[2] > 0.5);
  });

  it("uses a wider group cell when the camera is far from Earth", () => {
    assert.ok(zoomForEarthDistance(3.2) < zoomForEarthDistance(1.2));
  });
});
