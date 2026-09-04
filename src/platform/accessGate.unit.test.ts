import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { Secp256k1HdWallet } from "@cosmjs/amino";
import { toBase64, toUtf8 } from "@cosmjs/encoding";
import { accessStatement, evaluateAccessCredential, type AccountLookup } from "./accessGate";
import { adr36SignDoc } from "../participant/wallets";

const MNEMONIC = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";

function credential(value: string): string {
  return toBase64(toUtf8(value));
}

describe("identity access credentials", () => {
  let address = "";
  let signed = "";

  before(async () => {
    const wallet = await Secp256k1HdWallet.fromMnemonic(MNEMONIC, { prefix: "allo" });
    const [account] = await wallet.getAccounts();
    address = account!.address;
    const { signature } = await wallet.signAmino(address, adr36SignDoc(address, accessStatement(address)));
    signed = credential(JSON.stringify({ address, pubKey: signature.pub_key.value, signature: signature.signature }));
  });

  const found: AccountLookup = async () => "found";
  const missing: AccountLookup = async () => "missing";
  const down: AccountLookup = async () => "unreachable";

  it("rejects values that are not a recognized credential", async () => {
    for (const value of ["", "not-base64", credential("hello"), credential("{}" ), credential(JSON.stringify({ address: "allo1x", pubKey: "aa", signature: "bb" }))]) {
      const decision = await evaluateAccessCredential(value, true, found);
      assert.equal(decision.authorized, false, value);
    }
  });

  it("accepts the local development credential only when simulation is enabled, and labels it simulation", async () => {
    const allowed = await evaluateAccessCredential(credential("simulation"), true, down);
    const refused = await evaluateAccessCredential(credential("simulation"), false, found);
    assert.deepEqual(allowed, { authorized: true, mode: "simulation", address: null });
    assert.equal(refused.authorized, false);
  });

  it("accepts a signed credential only after mainnet reports the account", async () => {
    const ok = await evaluateAccessCredential(signed, false, found);
    const absent = await evaluateAccessCredential(signed, true, missing);
    const offline = await evaluateAccessCredential(signed, true, down);
    assert.deepEqual(ok, { authorized: true, mode: "mainnet", address });
    assert.equal(absent.authorized, false);
    assert.equal(offline.authorized, false);
  });

  it("does not treat a mainnet outage as simulation access", async () => {
    const decision = await evaluateAccessCredential(signed, true, down);
    assert.equal(decision.authorized, false);
  });
});
