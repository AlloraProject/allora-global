import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { APP_ORIGIN, call, signUp, startHarness, type Harness } from "./harness";

describe("authentication and protected access", () => {
  let h: Harness;
  before(async () => {
    h = await startHarness();
  });
  after(async () => {
    await h.close();
  });

  it("rejects weak passwords and invalid registrations on the server", async () => {
    const weak = await h.app.inject({
      method: "POST",
      url: "/api/auth/sign-up/email",
      headers: { origin: APP_ORIGIN, "content-type": "application/json" },
      payload: JSON.stringify({ name: "Weak", email: "weak@example.com", password: "short" }),
    });
    assert.equal(weak.statusCode, 400);
    const noDigit = await h.app.inject({
      method: "POST",
      url: "/api/auth/sign-up/email",
      headers: { origin: APP_ORIGIN, "content-type": "application/json" },
      payload: JSON.stringify({ name: "Letters", email: "letters@example.com", password: "onlyletterspassword" }),
    });
    assert.equal(noDigit.statusCode, 400);
    const tooShort = await h.app.inject({
      method: "POST",
      url: "/api/auth/sign-up/email",
      headers: { origin: APP_ORIGIN, "content-type": "application/json" },
      payload: JSON.stringify({ name: "Seven", email: "seven@example.com", password: "abc1234" }),
    });
    assert.equal(tooShort.statusCode, 400);
    const eight = await h.app.inject({
      method: "POST",
      url: "/api/auth/sign-up/email",
      headers: { origin: APP_ORIGIN, "content-type": "application/json" },
      payload: JSON.stringify({ name: "Eight", email: "eight@example.com", password: "abc12345" }),
    });
    assert.equal(eight.statusCode, 200);
  });

  it("registers, keeps a session, and returns the account on /api/me", async () => {
    const session = await signUp(h, "ada@example.com");
    assert.match(session.cookie, /better-auth\.session_token=/);
    const me = await call<{ user: { email: string }; onboarded: boolean }>(h, "GET", "/api/me", { session });
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, "ada@example.com");
    assert.equal(me.body.onboarded, false);
  });

  it("refuses duplicate emails and wrong passwords", async () => {
    await signUp(h, "grace@example.com");
    await assert.rejects(signUp(h, "grace@example.com"));
    const wrong = await h.app.inject({
      method: "POST",
      url: "/api/auth/sign-in/email",
      headers: { origin: APP_ORIGIN, "content-type": "application/json" },
      payload: JSON.stringify({ email: "grace@example.com", password: "wrong-password-1" }),
    });
    assert.equal(wrong.statusCode, 401);
  });

  it("signs out and invalidates the session server-side", async () => {
    const session = await signUp(h, "linus@example.com");
    const out = await h.app.inject({ method: "POST", url: "/api/auth/sign-out", headers: { origin: APP_ORIGIN, cookie: session.cookie, "content-type": "application/json" }, payload: "{}" });
    assert.equal(out.statusCode, 200);
    const me = await call(h, "GET", "/api/me", { session });
    assert.equal(me.status, 401);
  });

  it("guards protected routes before validating bodies", async () => {
    assert.equal((await call(h, "GET", "/api/me")).status, 401);
    assert.equal((await call(h, "POST", "/api/intents", { body: { nonsense: true } })).status, 401);
    const session = await signUp(h, "barbara@example.com");
    const notOnboarded = await call<{ error: { code: string } }>(h, "POST", "/api/intents", { session, body: { nonsense: true } });
    assert.equal(notOnboarded.status, 403);
    assert.equal(notOnboarded.body.error.code, "ONBOARDING_REQUIRED");
  });

  it("rejects state-changing requests from untrusted or cross-site origins", async () => {
    const session = await signUp(h, "margaret@example.com");
    const noOrigin = await h.app.inject({ method: "PUT", url: "/api/me/roles", headers: { cookie: session.cookie, "content-type": "application/json" }, payload: '{"roles":["player"]}' });
    assert.equal(noOrigin.statusCode, 403);
    const evil = await call(h, "PUT", "/api/me/roles", { session, body: { roles: ["player"] }, headers: { origin: "https://evil.example" } });
    assert.equal(evil.status, 403);
    const crossSite = await call(h, "PUT", "/api/me/roles", { session, body: { roles: ["player"] }, headers: { "sec-fetch-site": "cross-site" } });
    assert.equal(crossSite.status, 403);
    const textPlain = await h.app.inject({ method: "PUT", url: "/api/me/roles", headers: { origin: APP_ORIGIN, cookie: session.cookie, "content-type": "text/plain" }, payload: '{"roles":["player"]}' });
    assert.equal(textPlain.statusCode, 415);
    const polluted = await h.app.inject({
      method: "PUT",
      url: "/api/me/roles",
      headers: { origin: APP_ORIGIN, cookie: session.cookie, "content-type": "application/json" },
      payload: '{"roles":["player"],"__proto__":{"admin":true}}',
    });
    assert.equal(polluted.statusCode, 400);
  });

  it("exposes only browser-safe configuration", async () => {
    const config = await call<Record<string, unknown>>(h, "GET", "/api/config/public");
    const text = JSON.stringify(config.body);
    assert.equal(config.status, 200);
    assert.ok(!text.includes("dev-only-better-auth-secret"));
    assert.ok(!text.includes("dev-only-runtime-signing-secret"));
    assert.ok(!text.includes("allora_dev_password"));
  });
});
