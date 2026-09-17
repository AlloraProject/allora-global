import assert from "node:assert/strict";
import test from "node:test";
import { deskFromPosts, type FeedEvent } from "./liveEvents";

function event(partial: Partial<FeedEvent> & Pick<FeedEvent, "id" | "state" | "at">): FeedEvent {
  return {
    body: "Saturday courts are open. Two seats left.",
    city: "Austin",
    personId: "field-andre",
    name: "Andre Blake",
    hosting: false,
    lat: 30.27,
    lon: -97.74,
    ...partial,
  };
}

test("state desk keeps US feed posts and drops everywhere else", () => {
  const desk = deskFromPosts([
    event({ id: "ca", state: "California", at: 1_000, hosting: true, name: "Mina Cho", city: "San Francisco", personId: "field-mina" }),
    event({ id: "ocean", state: "Mid-Atlantic Ridge", at: 1_500, city: "Sea", name: "Buoy" }),
    event({ id: "tx", state: "Texas", at: 2_000, name: "Andre Blake", city: "Austin", personId: "field-andre" }),
    event({ id: "ny", state: "New York", at: 20_000, name: "Leila Haddad", city: "Brooklyn", personId: "field-leila" }),
  ]);
  assert.deepEqual(
    desk.stories.map((story) => story.id),
    ["ny", "tx", "ca"],
  );
  assert.equal(desk.stories.find((story) => story.id === "ca")?.source, "Hosting");
  assert.equal(desk.stories.find((story) => story.id === "ny")?.source, "Activity");
  assert.equal(desk.stories[0]?.place, "Leila Haddad · Brooklyn, New York");
  assert.equal(desk.error, null);
  assert.notEqual(desk.stories[0]?.dwellMs, desk.stories[1]?.dwellMs);
});

test("an empty state feed says so", () => {
  const desk = deskFromPosts([event({ id: "x", state: "Ontario", at: 1 })]);
  assert.equal(desk.stories.length, 0);
  assert.match(desk.error ?? "", /state/i);
});
