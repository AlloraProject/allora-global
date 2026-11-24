import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { eq, sql } from "drizzle-orm";
import type { FormationRunDto, GuildDetailDto, TopicDto } from "@allora-global/shared/contracts";
import { MINUTE, HOUR } from "../../src/platform/clock";
import { profiles, templates, topicScores, topicWorkers } from "../../src/platform/db/schema";
import { runSchedulerOnce } from "../../src/platform/scheduler";
import { AUSTIN, call, onboard, SEED_NOW, signUp, startHarness, type Harness, type Session } from "./harness";

/** Pin demo-participant behaviour so the lifecycle is deterministic: +10 always accepts, −10 always declines. */
async function setDemoBias(h: Harness, bias: number) {
  await h.deps.db.execute(sql`update ${profiles} set demo_traits = jsonb_set(demo_traits, '{acceptanceBias}', to_jsonb(${bias}::float8)) where is_demo = true`);
}

/** Test governance: expose every eligible candidate so the lifecycle can be driven end to end. */
async function exposeEverything(h: Harness, slug: string) {
  const [tpl] = await h.deps.db.select().from(templates).where(eq(templates.slug, slug)).limit(1);
  await h.deps.db
    .update(templates)
    .set({ policy: { ...tpl!.policy, minProbability: 0, maxCiWidth: 1, activationThreshold: 0 } })
    .where(eq(templates.id, tpl!.id));
}

describe("guild lifecycle: formation → prediction → decision → consent → outcome → scoring", () => {
  let h: Harness;
  let host: Session;

  before(async () => {
    h = await startHarness();
    host = await signUp(h, "host@example.com");
    await onboard(h, host, { handle: "host_ada", roles: ["host", "player"] });
  });
  after(async () => {
    await h.close();
  });

  it("generates candidates from an intent and records a signed inference and a decision for each", async () => {
    const intent = await call<{ id: string }>(h, "POST", "/api/intents", {
      session: host,
      body: {
        mode: "play",
        rolesOffered: ["host", "player"],
        windowStart: new Date(SEED_NOW.getTime() + 30 * MINUTE).toISOString(),
        windowEnd: new Date(SEED_NOW.getTime() + 30 * HOUR).toISOString(),
        place: AUSTIN,
        radiusKm: 4,
        budget: { asset: "USDC_SIM", amount: "10" },
      },
    });
    assert.equal(intent.status, 201);
    const run = await call<FormationRunDto>(h, "POST", `/api/intents/${intent.body.id}/form`, { session: host });
    assert.equal(run.status, 200);
    assert.ok(run.body.considered > 0, "the engine considered combinations");
    assert.ok(run.body.generated.length > 0, `expected candidates, rejections: ${JSON.stringify(run.body.rejections)}`);
    for (const g of run.body.generated) {
      assert.ok(["open", "held", "rejected"].includes(g.status));
      assert.ok(g.probability !== null && g.probability > 0 && g.probability < 1);
      const detail = await call<GuildDetailDto>(h, "GET", `/api/guilds/${g.id}`, { session: host });
      assert.equal(detail.status, 200);
      assert.equal(detail.body.inference?.provider, "simulated_runtime");
      assert.equal(detail.body.inference?.isSimulated, true);
      assert.equal(detail.body.inference?.signatureValid, true);
      assert.equal(detail.body.inference?.inferers.length, 6);
      assert.equal(detail.body.inference?.forecasters.length, 3);
      assert.ok(detail.body.decision, "decision recorded");
      assert.ok(detail.body.decision!.propensity > 0 && detail.body.decision!.propensity <= 1);
      assert.ok(detail.body.decision!.eligibility.every((c) => c.passed) || detail.body.decision!.action === "reject");
    }
  });

  it("forms a proposed guild once every mandatory role commits, then scores it after the truth lag", async () => {
    await exposeEverything(h, "tabletop-night");
    await setDemoBias(h, 10);
    const start = new Date(SEED_NOW.getTime() + 3 * HOUR);

    // A second real member asks to play in the same city, so the engine can invite them too.
    const guest = await signUp(h, "guest@example.com");
    await onboard(h, guest, { handle: "guest_bo", roles: ["player"] });
    const ask = await call(h, "POST", "/api/intents", {
      session: guest,
      body: {
        mode: "play",
        rolesOffered: ["player"],
        windowStart: new Date(SEED_NOW.getTime() + 30 * MINUTE).toISOString(),
        windowEnd: new Date(SEED_NOW.getTime() + 30 * HOUR).toISOString(),
        place: AUSTIN,
        radiusKm: 4,
      },
    });
    assert.equal(ask.status, 201, JSON.stringify(ask.body));

    const body = {
      templateSlug: "tabletop-night",
      startAt: start.toISOString(),
      place: { ...AUSTIN, street: "Congress Ave" },
      commitmentDeadline: new Date(SEED_NOW.getTime() + 9 * MINUTE).toISOString(),
      proposerRole: "host",
    };
    const proposal = await call<FormationRunDto>(h, "POST", "/api/guilds/propose", { session: host, body, headers: { "idempotency-key": "propose-tabletop-0001" } });
    assert.equal(proposal.status, 201, JSON.stringify(proposal.body));
    const guildId = proposal.body.generated[0]!.id;
    assert.equal(proposal.body.generated[0]!.placeLabel, "Austin, Texas", "cards only ever name the city");

    const replay = await call<FormationRunDto>(h, "POST", "/api/guilds/propose", { session: host, body, headers: { "idempotency-key": "propose-tabletop-0001" } });
    assert.equal(replay.headers["idempotent-replay"], "true");
    assert.equal(replay.body.generated[0]!.id, guildId, "a retried proposal does not create a second guild");

    const view = async (session: Session) => (await call<GuildDetailDto>(h, "GET", `/api/guilds/${guildId}`, { session })).body;
    let guild = await view(host);
    assert.equal(guild.status, "open");
    assert.equal(guild.place.label, "Austin, Texas");
    assert.equal(guild.place.meetingPoint, "Congress Ave, Austin, Texas", "the organiser sees the spot they chose");
    let invited = await view(guest);
    assert.equal(invited.mySlotStatus, "invited", "the nearby member was invited");
    assert.equal(invited.place.meetingPoint, null, "the exact spot is hidden before the group forms");
    assert.equal(invited.place.meetingPointSet, true, "but they can see that one has been chosen");

    const mySlot = guild.slots.find((s) => s.isMe)!;
    const committed = await call<GuildDetailDto>(h, "POST", `/api/guilds/${guildId}/commit`, { session: host, body: { slotId: mySlot.id } });
    assert.equal(committed.status, 200);
    assert.equal(committed.body.mySlotStatus, "accepted");
    const joined = await call<GuildDetailDto>(h, "POST", `/api/guilds/${guildId}/commit`, { session: guest, body: { slotId: invited.slots.find((s) => s.isMe)!.id } });
    assert.equal(joined.status, 200, JSON.stringify(joined.body));

    h.clock.advance(2 * MINUTE);
    await runSchedulerOnce(h.deps);
    guild = await view(host);
    assert.equal(guild.status, "formed", JSON.stringify(guild.slots.map((s) => [s.handle, s.status])));
    assert.ok(guild.slots.filter((s) => s.responseSource === "simulated_participant").length > 0, "demo responses are labelled simulated");
    invited = await view(guest);
    assert.equal(invited.place.meetingPoint, "Congress Ave, Austin, Texas", "the spot is shared with committed members once the group forms");

    const spot = { meetingPoint: "Zilker Park, by the big oak near the kite field" };
    const denied = await call(h, "PUT", `/api/guilds/${guildId}/meeting-point`, { session: guest, body: spot });
    assert.equal(denied.status, 403, "only the organiser chooses where to meet");
    const moved = await call<GuildDetailDto>(h, "PUT", `/api/guilds/${guildId}/meeting-point`, { session: host, body: spot });
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    assert.equal((await view(guest)).place.meetingPoint, spot.meetingPoint);
    assert.equal(guild.outcome?.value, 1);
    assert.equal(guild.outcome?.status, "provisional");
    assert.equal(guild.outcome?.containsSimulatedEvidence, true);

    const regretsBefore = await h.deps.db.select({ key: topicWorkers.key, regret: topicWorkers.regret }).from(topicWorkers);
    h.clock.advance(15 * MINUTE);
    await runSchedulerOnce(h.deps);
    guild = (await call<GuildDetailDto>(h, "GET", `/api/guilds/${guildId}`, { session: host })).body;
    assert.equal(guild.outcome?.status, "final");
    assert.ok(guild.outcome?.score, "the reputer step scored the inference");
    const scores = await h.deps.db.select().from(topicScores);
    assert.ok(scores.some((s) => s.candidateId === guildId));
    const regretsAfter = await h.deps.db.select({ key: topicWorkers.key, regret: topicWorkers.regret }).from(topicWorkers);
    assert.ok(
      regretsAfter.some((r) => r.regret !== regretsBefore.find((b) => b.key === r.key)?.regret),
      "worker regrets update after scoring (Allora whitepaper Eq. 15)",
    );
    const topic = await call<TopicDto>(h, "GET", "/api/topics/formation?scope=simulated");
    assert.ok((topic.body.scoreboard.methods.find((m) => m.key === "network")?.n ?? 0) >= 1);

    h.clock.set(new Date(start.getTime() + 10 * MINUTE));
    const attendance = guild.slots.filter((s) => s.status === "accepted").map((s) => ({ slotId: s.id, attended: true }));
    const evidence = await call<GuildDetailDto>(h, "POST", `/api/guilds/${guildId}/evidence`, { session: host, body: { attendance } });
    assert.equal(evidence.status, 200, JSON.stringify(evidence.body));
    assert.equal(evidence.body.status, "completed");
    const reputation = await call<Array<{ roleSlug: string; successes: number }>>(h, "GET", "/api/me/reputation", { session: host });
    assert.equal(reputation.body.find((r) => r.roleSlug === "host")?.successes, 1);
  });

  it("fails a guild at its deadline when quorum is not reached and records F = 0", async () => {
    await setDemoBias(h, -10);
    h.clock.set(new Date(SEED_NOW.getTime() + 20 * MINUTE));
    const now = h.clock.now();
    const proposal = await call<FormationRunDto>(h, "POST", "/api/guilds/propose", {
      session: host,
      body: {
        templateSlug: "tabletop-night",
        startAt: new Date(now.getTime() + 4 * HOUR).toISOString(),
        place: AUSTIN,
        commitmentDeadline: new Date(now.getTime() + 5 * MINUTE).toISOString(),
        proposerRole: "host",
      },
    });
    assert.equal(proposal.status, 201, JSON.stringify(proposal.body));
    const guildId = proposal.body.generated[0]!.id;
    h.clock.advance(2 * MINUTE);
    await runSchedulerOnce(h.deps);
    h.clock.advance(4 * MINUTE);
    await runSchedulerOnce(h.deps);
    const guild = (await call<GuildDetailDto>(h, "GET", `/api/guilds/${guildId}`, { session: host })).body;
    assert.equal(guild.status, "failed");
    assert.equal(guild.outcome?.value, 0);
    assert.ok(guild.slots.every((s) => s.status !== "invited"), "unanswered invitations expire");
  });

  it("keeps candidates private to their participants", async () => {
    const outsider = await signUp(h, "outsider@example.com");
    const list = await call<Array<{ id: string }>>(h, "GET", "/api/guilds?view=all", { session: host });
    const someGuild = list.body[0]!.id;
    const peek = await call(h, "GET", `/api/guilds/${someGuild}`, { session: outsider });
    assert.equal(peek.status, 404);
  });
});
