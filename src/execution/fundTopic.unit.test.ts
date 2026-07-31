/**
 * Cross-checks the hand-written FundTopicRequest codec with an independent protobuf implementation
 * (cosmjs-types' BinaryReader) against the field layout in allora-chain v0.17.0
 * x/emissions/proto/emissions/v10/tx.proto, and checks the message survives CosmJS transaction signing.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Bip39, Random } from "@cosmjs/crypto";
import { DirectSecp256k1HdWallet, Registry } from "@cosmjs/proto-signing";
import { SigningStargateClient, defaultRegistryTypes } from "@cosmjs/stargate";
import { BinaryReader } from "cosmjs-types/binary";
import { TxBody } from "cosmjs-types/cosmos/tx/v1beta1/tx";
import { FUND_TOPIC_TYPE_URL, FundTopicRequestType, encodeFundTopicRequest } from "@allora-global/shared/allora";

/** message FundTopicRequest { string sender = 1; uint64 topic_id = 2; string amount = 3; } */
function decodeWithReferenceReader(bytes: Uint8Array) {
  const reader = new BinaryReader(bytes);
  const out = { sender: "", topicId: 0n, amount: "" };
  while (reader.pos < reader.len) {
    const tag = reader.uint32();
    switch (tag >>> 3) {
      case 1:
        out.sender = reader.string();
        break;
      case 2:
        out.topicId = reader.uint64();
        break;
      case 3:
        out.amount = reader.string();
        break;
      default:
        reader.skipType(tag & 7);
    }
  }
  return out;
}

describe("FundTopicRequest wire format", () => {
  const message = { sender: "allo1qqqsyqcyq5rqwzqfpg9scrgwpugpzysn7ruj9l", topicId: 69n, amount: "1000000000000000000" };

  it("is read identically by an independent protobuf reader", () => {
    for (const topicId of [1n, 69n, 300n, 2n ** 33n]) {
      assert.deepEqual(decodeWithReferenceReader(encodeFundTopicRequest({ ...message, topicId })), { ...message, topicId });
    }
  });

  it("is carried under /emissions.v10.FundTopicRequest in a CosmJS-signed transaction", async () => {
    const wallet = await DirectSecp256k1HdWallet.fromMnemonic(Bip39.encode(Random.getBytes(16)).toString(), { prefix: "allo" });
    const [account] = await wallet.getAccounts();
    const registry = new Registry([...defaultRegistryTypes, [FUND_TOPIC_TYPE_URL, FundTopicRequestType]]);
    const signer = await SigningStargateClient.offline(wallet, { registry });
    const raw = await signer.sign(
      account!.address,
      [{ typeUrl: FUND_TOPIC_TYPE_URL, value: { ...message, sender: account!.address } }],
      { amount: [{ denom: "uallo", amount: "2000000" }], gas: "200000" },
      "allora-global:op:test",
      { accountNumber: 0n, sequence: 0, chainId: "allora-testnet-1" },
    );
    const body = TxBody.decode(raw.bodyBytes);
    assert.equal(body.memo, "allora-global:op:test");
    assert.equal(body.messages[0]!.typeUrl, FUND_TOPIC_TYPE_URL);
    assert.deepEqual(decodeWithReferenceReader(body.messages[0]!.value), { ...message, sender: account!.address });
    assert.equal(raw.signatures[0]!.length, 64);
  });
});
