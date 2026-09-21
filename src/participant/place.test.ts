import assert from "node:assert/strict";
import test from "node:test";
import { savePlaceSchema } from "@allora-global/shared/contracts";
import { placeParts } from "./place";

test("a place label splits into a city and a state", () => {
  assert.deepEqual(placeParts("Brooklyn, New York"), { city: "Brooklyn", state: "New York" });
  assert.deepEqual(placeParts("Paris"), { city: "Paris", state: "Paris" });
});

test("device coordinates have to be on Earth", () => {
  assert.equal(savePlaceSchema.safeParse({ lat: 40.71, lon: -74.0, label: "New York, New York" }).success, true);
  assert.equal(savePlaceSchema.safeParse({ lat: 120, lon: -74, label: "Nowhere" }).success, false);
  assert.equal(savePlaceSchema.safeParse({ lat: 40, lon: -74, label: " " }).success, false);
});
