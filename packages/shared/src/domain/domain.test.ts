import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatUnits, parseUnits } from "./money";
import { VAULT_TRANSITIONS, canTransition, isConserved } from "./vault";

describe("money", () => {
  it("parses and formats ALLO at 18 decimals without floating point error", () => {
    assert.equal(parseUnits("1", 18), 10n ** 18n);
    assert.equal(parseUnits("0.000000000000000001", 18), 1n);
    assert.equal(parseUnits("12.5", 6), 12_500_000n);
    assert.equal(formatUnits(10n ** 18n, 18), "1");
    assert.equal(formatUnits("1234500000000000000", 18), "1.2345");
    assert.equal(formatUnits(1n, 18, 4), "0");
  });

  it("rejects malformed or over-precise amounts", () => {
    assert.throws(() => parseUnits("-1", 18));
    assert.throws(() => parseUnits("1e3", 18));
    assert.throws(() => parseUnits("0.1234567", 6));
  });
});

describe("guild vault transitions (paper Eqs. 7.1–7.2)", () => {
  it("allows only declared transitions", () => {
    assert.ok(canTransition("created", "funded"));
    assert.ok(canTransition("submitted", "disputed"));
    assert.ok(canTransition("disputed", "refunded"));
    assert.ok(!canTransition("created", "active"));
    assert.ok(!canTransition("settled", "refunded"));
    assert.deepEqual(VAULT_TRANSITIONS.settled, []);
  });

  it("checks asset conservation (Eq. 7.3)", () => {
    assert.ok(isConserved({ deposits: 100n, payouts: 60n, refunds: 20n, fees: 5n, balance: 15n }));
    assert.ok(!isConserved({ deposits: 100n, payouts: 60n, refunds: 20n, fees: 5n, balance: 10n }));
    assert.ok(!isConserved({ deposits: 0n, payouts: 0n, refunds: 0n, fees: 0n, balance: -1n }));
  });
});
