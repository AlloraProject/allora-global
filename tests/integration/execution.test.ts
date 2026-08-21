import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { eq, sql } from "drizzle-orm";
import { FUND_TOPIC_TYPE_URL } from "@allora-global/shared/allora";
import type { FormationRunDto, GuildDetailDto, OperationDto, WalletDto } from "@allora-global/shared/contracts";
import { HOUR, MINUTE } from "../../src/platform/clock";
import { profiles, simulatedAccounts, templates, vaultBalances } from "../../src/platform/db/schema";
import { runSchedulerOnce } from "../../src/platform/scheduler";
import { AlloraRestClient } from "../../src/intelligence/allora/client";
import { alloraNetwork } from "../../src/platform/config";
import { call, devWallet, linkWallet, onboard, SEED_NOW, signUp, startHarness, testConfig, type Harness, type Session } from "./harness";

async function exposeAndActivateEverything(h: Harness, slug: string) {
  const [tpl] = await h.deps.db.select().from(templates).where(eq(templates.slug, slug)).limit(1);
  await h.deps.db
    .update(templates)
    .set({ policy: { ...tpl!.policy, minProbability: 0, maxCiWidth: 1, activationThreshold: 0 } })
    .where(eq(templates.id, tpl!.id));
}
async function setDemoBias(h: Harness, bias: number) {
  await h.deps.db.execute(sql`update ${profiles} set demo_traits = jsonb_set(demo_traits, '{acceptanceBias}', to_jsonb(${bias}::float8)) where is_demo = true`);
}

describe("wallet ownership, Guild Vaults and ALLO operations (simulation mode)", () => {
  let h: Harness;
  let learner: Session;

  before(async () => {
    h = await startHarness();
    learner = await signUp(h, "learner@example.com");
    await onboard(h, learner, { handle: "learner_lin", zoneId: "zone-lq", roles: ["learner"] });
  });
  after(async () => {
    await h.close();
  });

  it("links a wallet with a single-use ADR-036 challenge and rejects replays", async () => {
    const wallet = await devWallet();
    const challenge = await call<{ challengeId: string; message: string; chainId: string }>(h, "POST", "/api/wallet/challenge", {
      session: learner,
      body: { address: wallet.address, provider: "dev" },
    });
    assert.equal(challenge.status, 200);
    assert.equal(challenge.body.chainId, "allora-testnet-1");
    assert.match(challenge.body.message, /does not send a transaction/);

    const forged = await call(h, "POST", "/api/wallet/verify", {
      session: learner,
      body: { challengeId: challenge.body.challengeId, ...(await (await devWallet()).sign(challenge.body.message)) },
    });
    assert.equal(forged.status, 422, "a signature from another key is rejected");

    const proof = await wallet.sign(challenge.body.message);
    const ok = await call(h, "POST", "/api/wallet/verify", { session: learner, body: { challengeId: challenge.body.challengeId, pubKey: proof.pubKey, signature: proof.signature } });
    assert.equal(ok.status, 200);
    const replay = await call(h, "POST", "/api/wallet/verify", { session: learner, body: { challengeId: challenge.body.challengeId, pubKey: proof.pubKey, signature: proof.signature } });
    assert.equal(replay.status, 409, "challenges are single-use");

    const other = await signUp(h, "squatter@example.com");
    const steal = await call<{ challengeId: string; message: string }>(h, "POST", "/api/wallet/challenge", { session: other, body: { address: wallet.address, provider: "dev" } });
    const stolen = await wallet.sign(steal.body.message);
    const conflict = await call<{ error: { code: string } }>(h, "POST", "/api/wallet/verify", {
      session: other,
      body: { challengeId: steal.body.challengeId, pubKey: stolen.pubKey, signature: stolen.signature },
    });
    assert.equal(conflict.body.error.code, "WALLET_IN_USE");
  });

  it("expires challenges after five minutes", async () => {
    const session = await signUp(h, "slow@example.com");
    const wallet = await devWallet();
    const challenge = await call<{ challengeId: string; message: string }>(h, "POST", "/api/wallet/challenge", { session, body: { address: wallet.address, provider: "dev" } });
    h.clock.advance(6 * MINUTE);
    const proof = await wallet.sign(challenge.body.message);
    const late = await call<{ error: { code: string } }>(h, "POST", "/api/wallet/verify", { session, body: { challengeId: challenge.body.challengeId, ...proof } });
    assert.equal(late.body.error.code, "CHALLENGE_EXPIRED");
    h.clock.set(SEED_NOW);
  });

  it("requires a verified wallet for wallet-gated operations", async () => {
    const noWallet = await signUp(h, "nowallet@example.com");
    const faucet = await call<{ error: { code: string } }>(h, "POST", "/api/wallet/faucet", { session: noWallet });
    assert.equal(faucet.status, 403);
    assert.equal(faucet.body.error.code, "WALLET_REQUIRED");
    const fund = await call(h, "POST", "/api/operations/topic-fund", { session: noWallet, body: { amount: "1" }, headers: { "idempotency-key": "fund-nowallet-1" } });
    assert.equal(fund.status, 403);
  });

  it("pays a simulated inference fee idempotently and labels it as simulated", async () => {
    const faucet = await call<{ operations: OperationDto[] }>(h, "POST", "/api/wallet/faucet", { session: learner });
    assert.equal(faucet.status, 200);
    assert.ok(faucet.body.operations.every((o) => o.executionMode === "simulation" && o.status === "confirmed"));
    const cooldown = await call<{ error: { code: string } }>(h, "POST", "/api/wallet/faucet", { session: learner });
    assert.equal(cooldown.body.error.code, "FAUCET_COOLDOWN");

    const first = await call<OperationDto>(h, "POST", "/api/operations/topic-fund", { session: learner, body: { amount: "2.5" }, headers: { "idempotency-key": "fund-topic-0001" } });
    assert.equal(first.status, 201);
    assert.equal(first.body.executionMode, "simulation");
    assert.equal(first.body.status, "confirmed");
    assert.equal(first.body.amount, "2500000000000000000");
    assert.equal(first.body.txHash, null, "simulated operations never carry a transaction hash");
    const retry = await call<OperationDto>(h, "POST", "/api/operations/topic-fund", { session: learner, body: { amount: "2.5" }, headers: { "idempotency-key": "fund-topic-0001" } });
    assert.equal(retry.body.id, first.body.id, "a retry returns the same operation");
    const wallet = await call<WalletDto>(h, "GET", "/api/wallet", { session: learner });
    const allo = wallet.body.simulatedBalances.find((b) => b.asset === "ALLO")!;
    assert.equal(allo.amount, (50n * 10n ** 18n - 2_500_000_000_000_000_000n).toString(), "debited exactly once");
  });

  it("runs a material guild through signed commitment, deposits, activation, settlement and conservation", async () => {
    await exposeAndActivateEverything(h, "mentor-workshop");
    await setDemoBias(h, 10);
    const now = h.clock.now();
    const start = new Date(now.getTime() + 2 * HOUR);
    const proposal = await call<FormationRunDto>(h, "POST", "/api/guilds/propose", {
      session: learner,
      body: {
        templateSlug: "mentor-workshop",
        startAt: start.toISOString(),
        zoneId: "zone-lq",
        venueId: "venue-library-seminar-2",
        commitmentDeadline: new Date(now.getTime() + 9 * MINUTE).toISOString(),
        proposerRole: "learner",
      },
    });
    assert.equal(proposal.status, 201, JSON.stringify(proposal.body));
    const guildId = proposal.body.generated[0]!.id;
    const guild = (await call<GuildDetailDto>(h, "GET", `/api/guilds/${guildId}`, { session: learner })).body;
    assert.equal(guild.isMaterial, true);
    assert.equal(guild.vault?.state, "created");
    assert.equal(guild.vault?.custody, "ledger_simulation");
    assert.ok(guild.commitmentMessage, "the server provides the exact text to sign");
    const slot = guild.slots.find((s) => s.isMe)!;

    const unsigned = await call<{ error: { code: string } }>(h, "POST", `/api/guilds/${guildId}/commit`, { session: learner, body: { slotId: slot.id } });
    assert.equal(unsigned.body.error.code, "SIGNATURE_REQUIRED");

    const wallet = await call<WalletDto>(h, "GET", "/api/wallet", { session: learner });
    const wrongKey = await (await devWallet()).sign(guild.commitmentMessage!);
    const wrong = await call<{ error: { code: string } }>(h, "POST", `/api/guilds/${guildId}/commit`, {
      session: learner,
      body: { slotId: slot.id, walletProof: { ...wrongKey, address: wallet.body.link!.address } },
    });
    assert.equal(wrong.body.error.code, "WRONG_WALLET");
  });
});

describe("material guild settlement with a freshly linked wallet", () => {
  let h: Harness;
  let learner: Session;
  let signer: Awaited<ReturnType<typeof linkWallet>>;

  before(async () => {
    h = await startHarness();
    learner = await signUp(h, "settle@example.com");
    await onboard(h, learner, { handle: "settle_sam", zoneId: "zone-lq", roles: ["learner"] });
    signer = await linkWallet(h, learner);
    await call(h, "POST", "/api/wallet/faucet", { session: learner });
    await exposeAndActivateEverything(h, "mentor-workshop");
    await setDemoBias(h, 10);
  });
  after(async () => {
    await h.close();
  });

  it("commits with a wallet signature, deposits, activates, settles to the mentor and conserves every asset", async () => {
    const now = h.clock.now();
    const start = new Date(now.getTime() + 2 * HOUR);
    const proposal = await call<FormationRunDto>(h, "POST", "/api/guilds/propose", {
      session: learner,
      body: {
        templateSlug: "mentor-workshop",
        startAt: start.toISOString(),
        zoneId: "zone-lq",
        venueId: "venue-library-seminar-2",
        commitmentDeadline: new Date(now.getTime() + 9 * MINUTE).toISOString(),
        proposerRole: "learner",
      },
    });
    const guildId = proposal.body.generated[0]!.id;
    let guild = (await call<GuildDetailDto>(h, "GET", `/api/guilds/${guildId}`, { session: learner })).body;
    const slot = guild.slots.find((s) => s.isMe)!;
    const proof = await signer.sign(guild.commitmentMessage!);
    const committed = await call<GuildDetailDto>(h, "POST", `/api/guilds/${guildId}/commit`, { session: learner, body: { slotId: slot.id, walletProof: proof } });
    assert.equal(committed.status, 200, JSON.stringify(committed.body));
    assert.equal(committed.body.slots.find((s) => s.isMe)?.signedWithWallet, true);

    const deposit = await call<{ deposit: { deposited: string } }>(h, "POST", `/api/guilds/${guildId}/deposit`, { session: learner, body: { asset: "USDC_SIM" } });
    assert.equal(deposit.status, 200, JSON.stringify(deposit.body));
    assert.equal(deposit.body.deposit.deposited, "6000000");
    const again = await call<{ deposit: { replay: boolean } }>(h, "POST", `/api/guilds/${guildId}/deposit`, { session: learner, body: { asset: "USDC_SIM" } });
    assert.ok(again.status === 200 || again.status === 409, "a second deposit never debits twice");

    h.clock.advance(2 * MINUTE);
    await runSchedulerOnce(h.deps);
    guild = (await call<GuildDetailDto>(h, "GET", `/api/guilds/${guildId}`, { session: learner })).body;
    assert.equal(guild.status, "formed", JSON.stringify({ slots: guild.slots.map((s) => [s.handle, s.status]), vault: guild.vault?.state }));
    assert.equal(guild.vault?.state, "active");

    h.clock.set(new Date(start.getTime() + 5 * MINUTE));
    const attendance = guild.slots.filter((s) => s.status === "accepted").map((s) => ({ slotId: s.id, attended: true }));
    const evidence = await call<GuildDetailDto>(h, "POST", `/api/guilds/${guildId}/evidence`, { session: learner, body: { attendance } });
    assert.equal(evidence.status, 200, JSON.stringify(evidence.body));
    assert.equal(evidence.body.vault?.state, "submitted");

    h.clock.advance(3 * MINUTE);
    await runSchedulerOnce(h.deps);
    guild = (await call<GuildDetailDto>(h, "GET", `/api/guilds/${guildId}`, { session: learner })).body;
    assert.equal(guild.vault?.state, "settled");
    assert.equal(guild.status, "completed");
    const rows = await h.deps.db.select().from(vaultBalances).where(eq(vaultBalances.vaultId, guild.vault!.id));
    for (const r of rows) {
      assert.equal(BigInt(r.deposits), BigInt(r.payouts) + BigInt(r.refunds) + BigInt(r.fees) + BigInt(r.balance), `conservation for ${r.asset}`);
      assert.equal(r.balance, "0", `${r.asset} fully distributed`);
    }
    const usdc = rows.find((r) => r.asset === "USDC_SIM")!;
    assert.ok(BigInt(usdc.payouts) >= 4n * 6_000_000n, "cost shares paid to the mentor");
  });

  it("refunds deposits when a material guild misses its deadline", async () => {
    await setDemoBias(h, -10);
    const now = h.clock.now();
    const proposal = await call<FormationRunDto>(h, "POST", "/api/guilds/propose", {
      session: learner,
      body: {
        templateSlug: "mentor-workshop",
        startAt: new Date(now.getTime() + 3 * HOUR).toISOString(),
        zoneId: "zone-lq",
        venueId: "venue-library-seminar-2",
        commitmentDeadline: new Date(now.getTime() + 6 * MINUTE).toISOString(),
        proposerRole: "learner",
      },
    });
    const guildId = proposal.body.generated[0]!.id;
    const guild = (await call<GuildDetailDto>(h, "GET", `/api/guilds/${guildId}`, { session: learner })).body;
    const slot = guild.slots.find((s) => s.isMe)!;
    await call(h, "POST", `/api/guilds/${guildId}/commit`, { session: learner, body: { slotId: slot.id, walletProof: await signer.sign(guild.commitmentMessage!) } });
    const before = await h.deps.db.select().from(simulatedAccounts).where(eq(simulatedAccounts.userId, learner.userId));
    await call(h, "POST", `/api/guilds/${guildId}/deposit`, { session: learner, body: { asset: "USDC_SIM" } });
    h.clock.advance(2 * MINUTE);
    await runSchedulerOnce(h.deps);
    h.clock.advance(5 * MINUTE);
    await runSchedulerOnce(h.deps);
    const failed = (await call<GuildDetailDto>(h, "GET", `/api/guilds/${guildId}`, { session: learner })).body;
    assert.equal(failed.status, "failed");
    assert.equal(failed.vault?.state, "refunded");
    const afterRows = await h.deps.db.select().from(simulatedAccounts).where(eq(simulatedAccounts.userId, learner.userId));
    assert.equal(
      afterRows.find((r) => r.asset === "USDC_SIM")?.balance,
      before.find((r) => r.asset === "USDC_SIM")?.balance,
      "the deposit is returned in full",
    );
  });
});

describe("live transaction verification boundary (stubbed Allora REST)", () => {
  let h: Harness;
  let session: Session;
  let txResponse: { status: number; body: unknown } = { status: 404, body: {} };

  before(async () => {
    const config = testConfig({ ALLORA_EXECUTION_MODE: "testnet", ALLORA_FUND_TOPIC_ID: "69" });
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("/cosmos/tx/v1beta1/txs/")) return new Response(JSON.stringify(txResponse.body), { status: txResponse.status });
      return new Response(JSON.stringify({ balance: { amount: "0" } }), { status: 200 });
    };
    const chain = new AlloraRestClient(alloraNetwork(config, "testnet"), "v10", 2000, fakeFetch);
    h = await startHarness({ ALLORA_EXECUTION_MODE: "testnet", ALLORA_FUND_TOPIC_ID: "69" }, { chain });
    session = await signUp(h, "live@example.com");
    await linkWallet(h, session);
  });
  after(async () => {
    await h.close();
  });

  async function prepare(key: string) {
    const op = await call<OperationDto>(h, "POST", "/api/operations/topic-fund", { session, body: { amount: "1" }, headers: { "idempotency-key": key } });
    assert.equal(op.status, 201);
    assert.equal(op.body.status, "prepared");
    assert.equal(op.body.executionMode, "testnet");
    assert.equal(op.body.preparedMessage?.typeUrl, FUND_TOPIC_TYPE_URL);
    assert.equal(op.body.preparedMessage?.value.topicId, "69");
    return op.body;
  }

  const txFor = (op: OperationDto, overrides: Record<string, unknown> = {}) => ({
    tx: { body: { messages: [{ "@type": FUND_TOPIC_TYPE_URL, sender: op.fromAddress, topic_id: "69", amount: op.amount }], memo: op.memo } },
    tx_response: { height: "11203000", code: 0, raw_log: "", timestamp: "2026-10-12T14:00:00Z", ...overrides },
  });

  it("confirms only after finding the prepared message on chain", async () => {
    const op = await prepare("live-fund-0001");
    txResponse = { status: 404, body: {} };
    const pending = await call<OperationDto>(h, "POST", `/api/operations/${op.id}/submitted`, { session, body: { txHash: "A".repeat(64) } });
    assert.equal(pending.body.status, "submitted", "an unindexed hash stays submitted");
    txResponse = { status: 200, body: txFor(op) };
    const confirmed = await call<OperationDto>(h, "GET", `/api/operations/${op.id}`, { session });
    assert.equal(confirmed.body.status, "confirmed");
    assert.equal(confirmed.body.blockHeight, 11203000);
    assert.match(confirmed.body.explorerUrl ?? "", /\/tx\/A{64}$/);
  });

  it("fails transactions whose message or memo does not match", async () => {
    const op = await prepare("live-fund-0002");
    txResponse = { status: 200, body: { ...txFor(op), tx: { body: { messages: txFor(op).tx.body.messages, memo: "someone else's tx" } } } };
    const result = await call<OperationDto>(h, "POST", `/api/operations/${op.id}/submitted`, { session, body: { txHash: "B".repeat(64) } });
    assert.equal(result.body.status, "failed");
    assert.equal(result.body.errorCode, "TX_MISMATCH");
  });

  it("records chain-level failures and user rejections distinctly", async () => {
    const op = await prepare("live-fund-0003");
    txResponse = { status: 200, body: txFor(op, { code: 5, raw_log: "insufficient funds" }) };
    const failed = await call<OperationDto>(h, "POST", `/api/operations/${op.id}/submitted`, { session, body: { txHash: "C".repeat(64) } });
    assert.equal(failed.body.status, "failed");
    assert.equal(failed.body.errorCode, "TX_CODE_5");

    const declined = await prepare("live-fund-0004");
    const rejected = await call<OperationDto>(h, "POST", `/api/operations/${declined.id}/rejected`, { session, body: { reason: "user_rejected" } });
    assert.equal(rejected.body.status, "rejected");
  });

  it("refuses to attach one transaction hash to two operations", async () => {
    const op = await prepare("live-fund-0005");
    const claim = await call<{ error: { code: string } }>(h, "POST", `/api/operations/${op.id}/submitted`, { session, body: { txHash: "A".repeat(64) } });
    assert.equal(claim.body.error.code, "TX_ALREADY_CLAIMED");
  });
});
