import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { feedScore } from "./rank";

describe("feed ranking", () => {
  it("ranks a fresh post above an older post with the same response", () => {
    const fresh = feedScore({ likes: 2, comments: 1, ageHours: 1 });
    const older = feedScore({ likes: 2, comments: 1, ageHours: 30 });
    assert.ok(fresh > older);
  });

  it("lets replies count more than a single like", () => {
    const discussed = feedScore({ likes: 0, comments: 3, ageHours: 4 });
    const liked = feedScore({ likes: 3, comments: 0, ageHours: 4 });
    assert.ok(discussed > liked);
  });

  it("stays finite for a brand new post with no response", () => {
    const score = feedScore({ likes: 0, comments: 0, ageHours: 0 });
    assert.ok(score > 0 && Number.isFinite(score));
  });
});
