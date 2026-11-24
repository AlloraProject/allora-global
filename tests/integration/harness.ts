/**
 * Integration harness: real PostgreSQL (the `_test` database), the real Fastify app via inject(),
 * a manual clock for deadlines, and real ADR-036 signatures from throwaway keys.
 */
import { sql } from "drizzle-orm";
import { Secp256k1HdWallet } from "@cosmjs/amino";
import { Bip39, Random } from "@cosmjs/crypto";
import type { FastifyInstance } from "fastify";
import type { PlaceInput } from "@allora-global/shared/contracts";
import { findCity } from "../../src/places/cities";
import { loadConfig, type AppConfig } from "../../src/platform/config";
import { ManualClock } from "../../src/platform/clock";
import { buildDeps } from "../../src/platform/bootstrap";
import type { AppDeps, Logger } from "../../src/platform/context";
import { buildApp } from "../../src/platform/http/app";
import { runMigrations } from "../../src/platform/db/migrate";
import { seed } from "../../src/platform/db/seed";
import { adr36SignDoc } from "../../src/participant/wallets";

export const APP_ORIGIN = "http://localhost:3000";
export const SEED_NOW = new Date("2026-10-12T14:00:00.000Z");

const silent: Logger = { info: () => undefined, warn: () => undefined, error: () => undefined, debug: () => undefined };

export function testConfig(overrides: Record<string, string> = {}): AppConfig {
  const devUrl = process.env.DATABASE_URL ?? "postgres://allora:allora_dev_password@127.0.0.1:54329/allora_global";
  return loadConfig({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    DATABASE_URL: process.env.TEST_DATABASE_URL ?? `${devUrl}_test`,
    APP_ORIGIN,
    SCHEDULER_ENABLED: "false",
    DEMO_PARTICIPANT_SIMULATION: "true",
    DEMO_SHORT_WINDOWS: "true",
    SIMULATION_LAB_ENABLED: "true",
    DEV_WALLET_ENABLED: "true",
    STEWARD_EMAILS: "steward@example.com",
    ...overrides,
  });
}

export interface Harness {
  app: FastifyInstance;
  deps: AppDeps;
  clock: ManualClock;
  close(): Promise<void>;
}

export async function startHarness(overrides: Record<string, string> = {}, depOverrides: Partial<AppDeps> = {}): Promise<Harness> {
  const config = testConfig(overrides);
  await runMigrations(config.DATABASE_URL);
  const clock = new ManualClock(SEED_NOW);
  const { deps, database } = buildDeps(config, silent, { clock, ...depOverrides });
  await resetDatabase(deps);
  await seed(deps.db, { now: SEED_NOW });
  const { app } = await buildApp(deps);
  await app.ready();
  return {
    app,
    deps,
    clock,
    async close() {
      await app.close();
      await database.close();
    },
  };
}

/** Empty every application table (keeps the migrations journal) so each suite starts from the seed. */
export async function resetDatabase(deps: AppDeps): Promise<void> {
  const current = await deps.db.execute<{ name: string }>(sql`select current_database() as name`);
  const name = current.rows[0]?.name ?? "";
  if (!name.endsWith("_test")) throw new Error(`Refusing to truncate "${name}": integration tests only run against a *_test database`);
  const result = await deps.db.execute<{ tablename: string }>(
    sql`select tablename from pg_tables where schemaname = 'public' and tablename <> '__drizzle_migrations'`,
  );
  const tables = result.rows.map((r) => `"${r.tablename}"`).join(", ");
  if (tables) await deps.db.execute(sql.raw(`truncate table ${tables} restart identity cascade`));
}

export interface Session {
  cookie: string;
  userId: string;
  email: string;
}

type Method = "GET" | "POST" | "PUT" | "DELETE";

export async function call<T = unknown>(
  h: Harness,
  method: Method,
  url: string,
  options: { session?: Session; body?: unknown; headers?: Record<string, string> } = {},
): Promise<{ status: number; body: T; headers: Record<string, unknown> }> {
  const response = await h.app.inject({
    method,
    url,
    headers: {
      origin: APP_ORIGIN,
      ...(options.body !== undefined ? { "content-type": "application/json" } : {}),
      ...(options.session ? { cookie: options.session.cookie } : {}),
      ...options.headers,
    },
    payload: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = response.body;
  return { status: response.statusCode, body: (text ? JSON.parse(text) : null) as T, headers: response.headers };
}

export async function signUp(h: Harness, email: string, password = "correct-horse-42"): Promise<Session> {
  const response = await h.app.inject({
    method: "POST",
    url: "/api/auth/sign-up/email",
    headers: { origin: APP_ORIGIN, "content-type": "application/json" },
    payload: JSON.stringify({ name: email.split("@")[0], email, password }),
  });
  if (response.statusCode !== 200) throw new Error(`sign-up failed: ${response.statusCode} ${response.body}`);
  const setCookie = response.headers["set-cookie"];
  const cookies = (Array.isArray(setCookie) ? setCookie : [setCookie ?? ""]).map((c) => c.split(";")[0]).join("; ");
  const body = JSON.parse(response.body) as { user: { id: string } };
  return { cookie: cookies, userId: body.user.id, email };
}

/** A real city from the bundled list, as the place picker would submit it. */
export function cityPlace(name: string, state: string, street: string | null = null): PlaceInput {
  const city = findCity(name, state);
  if (!city) throw new Error(`${name}, ${state} is not in the bundled city list`);
  return { state: city.state, city: city.name, street, lat: city.lat, lon: city.lon };
}

export const AUSTIN = cityPlace("Austin", "TX");

/** Profile, location, matching preferences and roles: everything AI matching needs. */
export async function onboard(h: Harness, session: Session, opts: { handle: string; place?: PlaceInput; roles: string[]; maxRiskTier?: "low" | "moderate" }) {
  const steps: Array<[string, unknown]> = [
    ["/api/me/identity", { displayName: opts.handle, handle: opts.handle, ageConfirmed: true }],
    ["/api/me/place", opts.place ?? AUSTIN],
    ["/api/me/matching", { travelRadiusKm: 4, maxRiskTier: opts.maxRiskTier ?? "moderate" }],
    ["/api/me/roles", { roles: opts.roles }],
  ];
  for (const [url, body] of steps) {
    const response = await call(h, "PUT", url, { session, body });
    if (response.status !== 200) throw new Error(`${url} failed: ${JSON.stringify(response.body)}`);
  }
}

/** A throwaway allo1 key that produces real ADR-036 signatures. */
export async function devWallet() {
  const wallet = await Secp256k1HdWallet.fromMnemonic(Bip39.encode(Random.getBytes(16)).toString(), { prefix: "allo" });
  const [account] = await wallet.getAccounts();
  const address = account!.address;
  return {
    address,
    async sign(data: string) {
      const { signature } = await wallet.signAmino(address, adr36SignDoc(address, data));
      return { pubKey: signature.pub_key.value as string, signature: signature.signature, address };
    },
  };
}

export async function linkWallet(h: Harness, session: Session) {
  const wallet = await devWallet();
  const challenge = await call<{ challengeId: string; message: string }>(h, "POST", "/api/wallet/challenge", {
    session,
    body: { address: wallet.address, provider: "dev" },
  });
  const proof = await wallet.sign(challenge.body.message);
  const verified = await call(h, "POST", "/api/wallet/verify", {
    session,
    body: { challengeId: challenge.body.challengeId, pubKey: proof.pubKey, signature: proof.signature },
  });
  if (verified.status !== 200) throw new Error(`wallet verify failed: ${JSON.stringify(verified.body)}`);
  return wallet;
}
