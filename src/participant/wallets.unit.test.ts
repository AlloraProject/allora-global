import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { Secp256k1HdWallet } from "@cosmjs/amino";
import { adr36SignDoc, addressFromPubKey, challengeMessage, verifyAdr36 } from "./wallets";

// BIP-39 test vector (all-zero entropy); never used for real funds.
const TEST_MNEMONIC = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";

describe("ADR-036 wallet ownership proofs", () => {
  let address = "";
  let sign: (data: string, signer?: string) => Promise<{ pubKey: string; signature: string }>;

  before(async () => {
    const wallet = await Secp256k1HdWallet.fromMnemonic(TEST_MNEMONIC, { prefix: "allo" });
    const [account] = await wallet.getAccounts();
    address = account!.address;
    sign = async (data, signer = address) => {
      const { signature } = await wallet.signAmino(address, adr36SignDoc(signer, data));
      return { pubKey: signature.pub_key.value as string, signature: signature.signature };
    };
  });

  const message = () =>
    challengeMessage({
      address,
      userId: "user-1",
      chainId: "allora-testnet-1",
      nonce: "00112233445566778899aabbccddeeff",
      issuedAt: new Date("2026-10-09T06:00:00Z"),
      expiresAt: new Date("2026-10-09T06:05:00Z"),
      origin: "http://localhost:3000",
    });

  it("derives allo1 addresses from the signing public key", async () => {
    const { pubKey } = await sign("x");
    assert.equal(addressFromPubKey(pubKey), address);
    assert.match(address, /^allo1/);
  });

  it("accepts a valid signature over the exact challenge", async () => {
    const proof = await sign(message());
    assert.equal(await verifyAdr36({ address, ...proof }, message()), true);
  });

  it("rejects a signature over a different message (replay with another nonce)", async () => {
    const proof = await sign(message());
    assert.equal(await verifyAdr36({ address, ...proof }, message().replace("0011", "ffff")), false);
  });

  it("rejects a proof claiming a different address", async () => {
    const proof = await sign(message());
    assert.equal(await verifyAdr36({ address: "allo1qqqsyqcyq5rqwzqfpg9scrgwpugpzysn7ruj9l", ...proof }, message()), false);
  });

  it("rejects malformed signatures without throwing", async () => {
    const { pubKey } = await sign(message());
    assert.equal(await verifyAdr36({ address, pubKey, signature: "bm90LWEtc2lnbmF0dXJl" }, message()), false);
    assert.equal(await verifyAdr36({ address, pubKey: "AAAA", signature: "AAAA" }, message()), false);
  });
});
