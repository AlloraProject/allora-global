import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { placeSchema } from "@allora-global/shared/contracts";
import { destinationPoint, findState, haversineKm, placeLabel, placeShort } from "@allora-global/shared/social";
import { cityCount, cityInText, findCity, nearestCity, searchCities } from "./cities";
import { resolvePlace } from "./resolve";
import { createStreetSearch } from "./streets";

describe("real places", () => {
  it("bundles every state and a deep list of cities", () => {
    assert.ok(cityCount > 15_000, `only ${cityCount} cities`);
    assert.equal(findState("ny")?.name, "New York");
    assert.equal(findState("New York")?.code, "NY");
    assert.equal(findState("Atlantis"), null);
  });

  it("suggests cities as the member types, biggest first, inside the chosen state", () => {
    const texas = searchCities({ q: "aus", state: "Texas", limit: 5 });
    assert.equal(texas[0]?.name, "Austin");
    assert.ok(texas.every((city) => city.stateCode === "TX"));
    const anywhere = searchCities({ q: "spring", limit: 8 });
    assert.ok(anywhere.length > 3);
    assert.ok(anywhere.every((city) => city.name.toLowerCase().includes("spring")));
    assert.ok(searchCities({ state: "CA", limit: 3 }).length === 3, "an empty query lists the state's biggest cities");
  });

  it("finds an exact city and the nearest one to a device fix", () => {
    const brooklyn = findCity("brooklyn", "NY");
    assert.ok(brooklyn);
    const near = nearestCity(30.2672, -97.7431);
    assert.equal(near?.name, "Austin");
    assert.ok((near?.distanceKm ?? 99) < 5);
    assert.equal(nearestCity(0, 0), null, "the middle of the ocean is not a city");
  });

  it("spots a city named in a sentence, preferring the member's own state", () => {
    assert.equal(cityInText("board games this weekend in Denver", null)?.name, "Denver");
    assert.equal(cityInText("coffee near Springfield tomorrow", "Illinois")?.stateCode, "IL");
    assert.equal(cityInText("coffee near Springfield tomorrow", "Missouri")?.stateCode, "MO");
    assert.equal(cityInText("anyone up for chess tonight", "Texas"), null);
  });

  it("accepts a listed city and rejects made-up or misplaced ones", () => {
    const austin = findCity("Austin", "TX")!;
    const place = resolvePlace({ state: "tx", city: "austin", street: "Congress Ave", lat: austin.lat, lon: austin.lon });
    assert.deepEqual({ state: place.state, city: place.city, street: place.street }, { state: "Texas", city: "Austin", street: "Congress Ave" });
    assert.equal(placeLabel(place), "Congress Ave, Austin, Texas");
    assert.equal(placeLabel(place, "city"), "Austin, Texas");
    assert.equal(placeShort(place), "Austin, TX");
    assert.throws(() => resolvePlace({ state: "Texas", city: "Studio Row", street: null, lat: austin.lat, lon: austin.lon }));
    assert.throws(() => resolvePlace({ state: "Narnia", city: "Austin", street: null, lat: austin.lat, lon: austin.lon }));
    assert.throws(() => resolvePlace({ state: "Texas", city: "Austin", street: null, lat: 47.6, lon: -122.3 }), "Seattle's coordinates are not in Austin");
  });

  it("validates coordinates before anything else", () => {
    assert.equal(placeSchema.safeParse({ state: "New York", city: "Brooklyn", lat: 40.65, lon: -73.95 }).success, true);
    assert.equal(placeSchema.safeParse({ state: "New York", city: "Brooklyn", lat: 120, lon: -73.95 }).success, false);
    assert.equal(placeSchema.safeParse({ state: "New York", city: " ", lat: 40, lon: -74 }).success, false);
  });

  it("measures distance and travel along a bearing consistently", () => {
    const start = { lat: 40.6782, lon: -73.9442 };
    const moved = destinationPoint(start.lat, start.lon, 90, 5);
    assert.ok(Math.abs(haversineKm(start.lat, start.lon, moved.lat, moved.lon) - 5) < 0.01);
    assert.ok(moved.lon > start.lon, "due east increases longitude");
  });

  it("street search switched off answers honestly instead of inventing streets", async () => {
    const off = createStreetSearch({ baseUrl: null });
    assert.deepEqual(await off.search({ q: "main", city: "Austin", state: "Texas", lat: 30.27, lon: -97.74 }), { items: [], available: false });
    assert.equal(await off.reverse(30.27, -97.74), null);
  });
});
