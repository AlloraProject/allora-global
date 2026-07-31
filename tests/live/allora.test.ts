/**
 * Opt-in checks against the public allora-testnet-1 endpoints (npm run test:live). Nothing is
 * broadcast and no funds are used: the FundTopic transaction is signed with a throwaway key and
 * only decoded by the chain's own codec.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Bip39, Random } from "@cosmjs/crypto";
import { toBase64 } from "@cosmjs/encoding";
import { DirectSecp256k1HdWallet, Registry } from "@cosmjs/proto-signing";
import { SigningStargateClient, defaultRegistryTypes } from "@cosmjs/stargate";
import { TxRaw } from "cosmjs-types/cosmos/tx/v1beta1/tx";
import { FUND_TOPIC_TYPE_URL, FundTopicRequestType } from "@allora-global/shared/allora";
import { AlloraRestClient, mapBundle } from "../../src/intelligence/allora/client";
import { alloraNetwork, loadConfig } from "../../src/platform/config";

const enabled = process.env.LIVE_NETWORK_TESTS === "1";
const network = alloraNetwork(loadConfig({ NODE_ENV: "test" }), "testnet");
const client = new AlloraRestClient(network, "v10", 15_000);

describe("allora-testnet-1 (live, read-only)", { skip: !enabled && "set LIVE_NETWORK_TESTS=1" }, () => {
  it("serves the latest block for the expected chain", async () => {
    const block = await client.latestBlock();
    assert.equal(block.chainId, "allora-testnet-1");
    assert.ok(block.height > 0);
  });

  it("returns topic metadata and a labelled network-inference bundle", async () => {
    const topic = await client.topic(69);
    assert.equal(topic.id, 69);
    const bundle = mapBundle(await client.latestNetworkInferences(69), "y");
    assert.ok(bundle.combined !== null && Number.isFinite(bundle.combined));
    assert.ok(bundle.inferers.length > 0);
  });

  // The official testnet REST gateway refuses POST requests (HTTP 401), so on-chain decoding needs a
  // node that allows /cosmos/tx/v1beta1/decode, e.g. your own: LIVE_DECODE_REST_URL=http://127.0.0.1:1317
  it("decodes our FundTopicRequest bytes with the chain's own codec", { skip: !process.env.LIVE_DECODE_REST_URL && "set LIVE_DECODE_REST_URL" }, async () => {
    const decoder = new AlloraRestClient({ ...network, restUrl: process.env.LIVE_DECODE_REST_URL as string }, "v10", 15_000);
    const wallet = await DirectSecp256k1HdWallet.fromMnemonic(Bip39.encode(Random.getBytes(16)).toString(), { prefix: "allo" });
    const [account] = await wallet.getAccounts();
    const registry = new Registry([...defaultRegistryTypes, [FUND_TOPIC_TYPE_URL, FundTopicRequestType]]);
    const signer = await SigningStargateClient.offline(wallet, { registry });
    const message = { typeUrl: FUND_TOPIC_TYPE_URL, value: { sender: account!.address, topicId: 69n, amount: "1000000000000000000" } };
    const raw = await signer.sign(
      account!.address,
      [message],
      { amount: [{ denom: "uallo", amount: "2000000" }], gas: "200000" },
      "allora-global:op:live-test",
      { accountNumber: 0n, sequence: 0, chainId: network.chainId },
    );
    const decoded = await decoder.decodeTx(toBase64(TxRaw.encode(raw).finish()));
    const msg = decoded.tx.body.messages[0]!;
    assert.equal(msg["@type"], FUND_TOPIC_TYPE_URL);
    assert.equal(msg.sender, account!.address);
    assert.equal(String(msg.topic_id), "69");
    assert.equal(msg.amount, "1000000000000000000");
    assert.equal(decoded.tx.body.memo, "allora-global:op:live-test");
  });
});
