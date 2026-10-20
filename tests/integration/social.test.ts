import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { GroupDetailDto, MeetupDetailDto, NotificationDto, OfferDto, ProfileViewDto } from "@allora-global/shared/contracts";
import { completeDueMeetups, resolveDueMeetups } from "../../src/application/social/meetups";
import { HOUR } from "../../src/platform/clock";
import { call, signUp, startHarness, type Harness, type Session } from "./harness";

async function identity(h: Harness, session: Session, handle: string) {
  const response = await call(h, "PUT", "/api/me/identity", {
    session,
    body: {
      displayName: handle.replace("_", " "),
      handle,
      headline: "Here for board games and long walks",
      interests: ["chess", "boardgames", "hiking"],
      avatarKey: "w12.jpg",
      ageConfirmed: true,
    },
  });
  assert.equal(response.status, 200, JSON.stringify(response.body));
}

describe("social platform", () => {
  let h: Harness;
  let host: Session;
  let guest: Session;
  let groupSlug = "";
  let meetupId = "";

  before(async () => {
    h = await startHarness();
    host = await signUp(h, "host@example.com");
    guest = await signUp(h, "guest@example.com");
    await identity(h, host, "ana_host");
    await identity(h, guest, "ben_guest");
  });
  after(async () => {
    await h.close();
  });

  it("onboards with a profile alone; matching stays optional", async () => {
    const me = await call<{ onboarded: boolean; matchingReady: boolean; profile: { interests: string[]; xp: number } }>(h, "GET", "/api/me", { session: host });
    assert.equal(me.body.onboarded, true);
    assert.equal(me.body.matchingReady, false);
    assert.deepEqual(me.body.profile.interests, ["chess", "boardgames", "hiking"]);
    assert.ok(me.body.profile.xp >= 50, "a complete profile earns XP");
  });

  it("creates a group that others can join", async () => {
    const created = await call<GroupDetailDto>(h, "POST", "/api/groups", { session: host, body: { name: "Test Chess Circle", mode: "learn", interests: ["chess"], tagline: "Weekly games" } });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.myRole, "owner");
    groupSlug = created.body.slug;
    const joined = await call<GroupDetailDto>(h, "POST", `/api/groups/${groupSlug}/join`, { session: guest });
    assert.equal(joined.body.myRole, "member");
    assert.equal(joined.body.memberCount, 2);
  });

  it("hosts a meetup with a live forecast, RSVPs and calls", async () => {
    const start = new Date(h.clock.now().getTime() + 48 * HOUR);
    const created = await call<MeetupDetailDto>(h, "POST", "/api/meetups", {
      session: host,
      body: {
        title: "Rapid chess evening",
        mode: "learn",
        interests: ["chess"],
        groupSlug,
        startsAt: start.toISOString(),
        endsAt: new Date(start.getTime() + 2 * HOUR).toISOString(),
        placeLabel: "Library room, Minneapolis",
        city: "Minneapolis",
        state: "Minnesota",
        capacity: 6,
        minGoing: 2,
      },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    meetupId = created.body.id;
    assert.equal(created.body.going, 1);
    assert.ok(created.body.chance > 0 && created.body.chance < 1);
    assert.equal(created.body.forecast.length, 3, "momentum, track record and similar plans; no crowd yet");
    assert.ok(created.body.discussionId);

    const hostCall = await call(h, "POST", `/api/meetups/${meetupId}/call`, { session: host, body: { probability: 0.9 } });
    assert.equal(hostCall.status, 422, "hosts cannot call their own meetup");

    const called = await call<MeetupDetailDto>(h, "POST", `/api/meetups/${meetupId}/call`, { session: guest, body: { probability: 0.85 } });
    assert.equal(called.status, 200, JSON.stringify(called.body));
    assert.equal(called.body.myCall, 0.85);
    assert.equal(called.body.crowd.count, 1);

    const going = await call<MeetupDetailDto>(h, "POST", `/api/meetups/${meetupId}/rsvp`, { session: guest, body: { status: "going" } });
    assert.equal(going.body.going, 2);
    assert.ok(going.body.address === null || typeof going.body.address === "string");

    const inbox = await call<{ items: NotificationDto[] }>(h, "GET", "/api/notifications", { session: host });
    assert.ok(inbox.body.items.some((n) => n.kind === "rsvp"), "the host hears about the RSVP");
  });

  it("settles at the deadline and scores calls against the network", async () => {
    h.clock.advance(47 * HOUR);
    assert.ok((await resolveDueMeetups(h.deps)) >= 1);
    const detail = await call<MeetupDetailDto>(h, "GET", `/api/meetups/${meetupId}`, { session: guest });
    assert.equal(detail.body.status, "happening");
    assert.equal(detail.body.happened, true);
    assert.ok(detail.body.myCallPoints !== null);
    const profile = await call<ProfileViewDto>(h, "GET", "/api/people/ben_guest", { session: guest });
    assert.equal(profile.body.foresight, detail.body.myCallPoints);
    h.clock.advance(4 * HOUR);
    assert.ok((await completeDueMeetups(h.deps)) >= 1);
    const done = await call<MeetupDetailDto>(h, "GET", `/api/meetups/${meetupId}`, { session: guest });
    assert.equal(done.body.status, "completed");
  });

  it("follows, and shows followers on the profile", async () => {
    const followed = await call<{ following: boolean; followers: number }>(h, "POST", "/api/people/ana_host/follow", { session: guest });
    assert.equal(followed.body.following, true);
    assert.equal(followed.body.followers, 1);
    const view = await call<ProfileViewDto>(h, "GET", "/api/people/ana_host", { session: guest });
    assert.equal(view.body.following, true);
    assert.ok(view.body.badges.some((b) => b.slug === "host" && b.awardedAt));
    const self = await call(h, "POST", "/api/people/ben_guest/follow", { session: guest });
    assert.equal(self.status, 400);
  });

  it("posts offers, answers them, and opens a conversation", async () => {
    const post = await call<OfferDto>(h, "POST", "/api/offers", { session: host, body: { kind: "offer", title: "Beginner chess lessons", mode: "learn", interests: ["chess"] } });
    assert.equal(post.status, 201);
    const answered = await call<{ conversationId: string }>(h, "POST", `/api/offers/${post.body.id}/respond`, { session: guest, body: { message: "I'd love a lesson" } });
    assert.ok(answered.body.conversationId);

    const direct = await call<OfferDto>(h, "POST", "/api/offers", { session: guest, body: { kind: "request", title: "Play a rapid game Sunday?", mode: "play", toHandle: "ana_host" } });
    assert.equal(direct.status, 201, JSON.stringify(direct.body));
    const accepted = await call<OfferDto>(h, "POST", `/api/offers/${direct.body.id}/accept`, { session: host });
    assert.equal(accepted.body.status, "accepted");
    assert.ok(accepted.body.conversationId);
  });

  it("runs group discussions with replies", async () => {
    const started = await call<{ id: string }>(h, "POST", `/api/groups/${groupSlug}/discussions`, { session: guest, body: { title: "Openings to study", body: "What should beginners learn first?" } });
    assert.equal(started.status, 201);
    const replied = await call(h, "POST", `/api/discussions/${started.body.id}/replies`, { session: host, body: { body: "The Italian." } });
    assert.equal(replied.status, 201);
    const detail = await call<{ replies: unknown[] }>(h, "GET", `/api/discussions/${started.body.id}`, { session: guest });
    assert.equal(detail.body.replies.length, 1);
  });

  it("ranks forecasters and finds things by search", async () => {
    const board = await call<{ items: Array<{ person: { handle: string } }> }>(h, "GET", "/api/leaderboards/foresight", {});
    assert.ok(board.body.items.some((row) => row.person.handle === "ben_guest"));
    const found = await call<{ groups: Array<{ slug: string }> }>(h, "GET", "/api/search?q=chess", {});
    assert.ok(found.body.groups.some((g) => g.slug === groupSlug));
  });
});
