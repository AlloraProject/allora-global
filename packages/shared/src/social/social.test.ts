import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { COVERS, imageSrc, isImageKey } from "./art";
import { callPoints, forecastMeetup, type MeetupSignals } from "./forecast";
import { coverFor, INTEREST_CATEGORIES, INTERESTS } from "./interests";
import { coarsen } from "./privacy";
import { BADGES, levelForXp, levelProgress, xpForLevel } from "./progress";
import { zoneForState, zoneOffsetMinutes } from "./time";

const signals: MeetupSignals = { going: 2, maybe: 1, minGoing: 4, capacity: 8, hoursOpen: 6, hoursLeft: 30, hostHosted: 3, hostHappened: 2, baseRate: 0.6, calls: [] };

describe("levels", () => {
  it("needs 100, 300, 600 XP for levels 2, 3, 4", () => {
    assert.deepEqual([1, 2, 3, 4].map(xpForLevel), [0, 100, 300, 600]);
    assert.equal(levelForXp(99), 1);
    assert.equal(levelForXp(100), 2);
    assert.equal(levelForXp(599), 3);
  });

  it("reports progress inside the current level", () => {
    const progress = levelProgress(150);
    assert.equal(progress.level, 2);
    assert.equal(progress.intoLevel, 50);
    assert.equal(progress.forNext, 200);
  });
});

describe("foresight", () => {
  it("rewards beating the network and charges for missing", () => {
    assert.ok(callPoints(0.9, 0.5, true) > 0);
    assert.ok(callPoints(0.9, 0.5, false) < 0);
    assert.equal(callPoints(0.5, 0.5, true), 0);
  });
});

describe("meetup forecast", () => {
  it("rises as people commit", () => {
    const low = forecastMeetup(signals).probability;
    const high = forecastMeetup({ ...signals, going: 3 }).probability;
    assert.ok(high > low);
  });

  it("is near certain once the minimum is met", () => {
    assert.ok(forecastMeetup({ ...signals, going: 4 }).probability > 0.8);
  });

  it("settles at the deadline", () => {
    assert.equal(forecastMeetup({ ...signals, hoursLeft: 0 }).probability, 0);
    assert.equal(forecastMeetup({ ...signals, going: 5, hoursLeft: 0 }).probability, 1);
  });

  it("listens to confident crowd calls", () => {
    const quiet = forecastMeetup(signals).probability;
    const crowd = forecastMeetup({ ...signals, calls: [0.9, 0.85, 0.95, 0.9, 0.8, 0.9, 0.92, 0.88, 0.9] }).probability;
    assert.ok(crowd > quiet);
  });

  it("gives more weight to the worker with lower loss", () => {
    const forecast = forecastMeetup(signals, { momentum: { loss: 0.2, count: 50 }, track: { loss: 15, count: 50 } });
    const momentum = forecast.workers.find((w) => w.key === "momentum")!;
    const track = forecast.workers.find((w) => w.key === "track")!;
    assert.ok(momentum.weight > track.weight);
    assert.ok(Math.abs(forecast.workers.reduce((sum, w) => sum + w.weight, 0) - 1) < 1e-9);
  });
});

describe("time zones", () => {
  it("maps states to zones and follows daylight saving", () => {
    assert.equal(zoneForState("Hawaii"), "Pacific/Honolulu");
    assert.equal(zoneForState("Narnia"), null);
    assert.equal(zoneForState(null), null);
    assert.equal(zoneOffsetMinutes("America/New_York", new Date("2026-11-10T12:00:00Z")), -300);
    assert.equal(zoneOffsetMinutes("America/New_York", new Date("2026-07-10T12:00:00Z")), -240);
    assert.equal(zoneOffsetMinutes("America/Phoenix", new Date("2026-07-10T12:00:00Z")), -420);
    assert.equal(zoneOffsetMinutes("Pacific/Honolulu", new Date("2026-01-10T12:00:00Z")), -600);
  });
});

describe("catalogs", () => {
  it("has unique interests in known categories with real covers", () => {
    const slugs = new Set(INTERESTS.map((i) => i.slug));
    assert.equal(slugs.size, INTERESTS.length);
    const categories = new Set<string>(INTEREST_CATEGORIES.map((c) => c.slug));
    for (const interest of INTERESTS) {
      assert.ok(categories.has(interest.category), interest.slug);
      assert.ok(interest.cover in COVERS, interest.slug);
    }
    assert.equal(coverFor(["unknown", "chess"], "work"), "chess");
    assert.equal(coverFor([], "build"), "makerspace");
  });

  it("resolves preset and uploaded image keys", () => {
    assert.equal(imageSrc("aurora"), "/art/banners/aurora.jpg");
    assert.equal(imageSrc("media:0193a6b2-0000-7000-8000-000000000000"), "/api/media/0193a6b2-0000-7000-8000-000000000000");
    assert.equal(imageSrc("nope", "/fallback.jpg"), "/fallback.jpg");
    assert.ok(isImageKey("chess"));
    assert.ok(!isImageKey("media:../etc"));
  });

  it("has unique badges", () => {
    assert.equal(new Set(BADGES.map((b) => b.slug)).size, BADGES.length);
  });

  it("rounds coordinates to the chosen precision", () => {
    assert.equal(coarsen(40.7128, -74.006, "hidden"), null);
    const city = coarsen(40.7128, -74.006, "city")!;
    assert.ok(Math.abs(city.lat - 40.7) < 1e-9);
  });
});
