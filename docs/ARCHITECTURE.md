# Architecture

Allora Global is a TypeScript monorepo with three parts: a Fastify API at the root, a Next.js
client in `client/`, and a shared package (`packages/shared`) holding the maths, domain rules
and API contracts that both sides use. PostgreSQL is the only stateful dependency. With no `DATABASE_URL`, the API runs that
PostgreSQL inside the process (PGlite) and migrates and seeds it on startup. A `postgres://`
URL uses a standalone server instead.

```mermaid
flowchart LR
  subgraph Browser
    UI["Next.js pages<br/>React, R3F scenes"]
    W["Keplr / Leap<br/>(or dev wallet)"]
  end
  subgraph Web["Next.js server"]
    P["proxy.ts<br/>/api/* to API_ORIGIN, CSP"]
  end
  subgraph API["Fastify API"]
    H["HTTP layer<br/>origin guard, auth guards, zod"]
    S["Services by plane"]
    J["Scheduler"]
  end
  DB[(PostgreSQL)]
  LCD["Allora REST API<br/>(read-only)"]
  RPC["Allora RPC"]

  UI -- same-origin /api --> P --> H --> S --> DB
  J --> S
  S -- blocks, topics, inferences, balances, tx lookup --> LCD
  UI -- ADR-036 sign / sign tx --> W
  W -. testnet FundTopic broadcast .-> RPC
```

The browser only ever talks to the web origin. `proxy.ts` forwards `/api/*` to the API, so
session cookies stay first-party and no CORS is needed. The one direct connection from the
browser to the chain is broadcasting a wallet-signed `FundTopic` transaction in testnet or
mainnet mode. The server then verifies that transaction itself before marking it confirmed.

## Planes

The backend is organised by the authority split in the research paper (section 6.1): the
formation engine proposes, the topic predicts, the policy decides, participants consent, the
vault executes, and evidence settles. No step performs another's role.

| Plane | Directory | Responsibilities |
| --- | --- | --- |
| Participant | `src/participant` | Profiles and hard boundaries, roles, blocks, intents and the intent parser, wallet ownership proofs |
| Application | `src/application` | Territory and local liquidity, formation engine, decision policy, guild lifecycle and views, participant simulation |
| Intelligence | `src/intelligence` | Feature extraction, worker models, the formation topic runtime, signed inference records, scoring, the Allora REST adapter |
| Execution | `src/execution` | Guild Vault state machine and ledger, outcomes and disputes, ALLO operations |
| Platform | `src/platform` | Configuration, database and migrations, HTTP app, authentication, security, scheduler |

`packages/shared` exports four entry points: `synthesis` (Allora inference synthesis, the
context-aware pool, scoring and coordination maths), `domain` (vocabulary, money, vault
transitions), `contracts` (zod request schemas and response DTOs) and `allora` (the `FundTopic`
protobuf codec).

## Request pipeline

Every API request passes through the same steps in order:

1. **Body parsing.** Only `application/json` is accepted, parsed with `secure-json-parse`, which
   rejects `__proto__` and `constructor` keys. The `text/plain` parser is removed, so simple
   cross-site form posts cannot reach handlers.
2. **Headers and rate limits.** Helmet sets security headers. Rate limits apply per client IP;
   `TRUST_PROXY=loopback` trusts the forwarded address from the local Next.js server only.
3. **Origin guard.** Every state-changing request must carry a trusted `Origin` (or `Referer`),
   and requests marked `Sec-Fetch-Site: cross-site` are refused (`src/platform/http/security.ts`).
4. **Auth guards.** `requireUser`, `requireOnboarded` and `requireWallet` run as `onRequest`
   hooks, before body validation, so anonymous callers never learn anything from validation
   errors (`src/platform/http/requestContext.ts`).
5. **Validation.** Request bodies, params and queries are validated against the shared zod
   schemas through `fastify-type-provider-zod`.
6. **Service call.** Operations that create things or move value take an `Idempotency-Key`
   header. Keys are scoped to the user and endpoint: a retry with the same body returns the
   stored response, and reusing a key for a different body is refused with a conflict.
7. **Errors.** Failures map to `{ "error": { "code", "message" } }` with a stable code.

Authentication uses Better Auth with email and password and database sessions, mounted at
`/api/auth/*`. The API never trusts permissions, balances, ownership, or transaction status from
the browser. Each of these is derived from the database or the chain.

## Data model

35 tables, created by `drizzle/0000_init.sql`; `0001` widens floating-point columns to double
precision.

| Area | Tables |
| --- | --- |
| Auth (Better Auth) | `user`, `session`, `account`, `verification` |
| Participant | `profiles`, `participant_roles`, `blocks`, `intents`, `wallet_challenges`, `wallet_links` |
| Application | `territories`, `zones`, `venues`, `roles`, `templates`, `candidates`, `candidate_slots`, `decisions`, `generation_logs`, `activity_events`, `idempotency_keys` |
| Intelligence | `topics`, `topic_workers`, `inference_records`, `topic_scores`, `worker_context_stats` |
| Execution | `vaults`, `vault_entries`, `vault_balances`, `vault_transitions`, `outcomes`, `disputes`, `operations`, `simulated_accounts`, `topic_funding` |

Money is stored as `numeric(78,0)` in base units (`uallo` for ALLO, 18 decimals) and handled as
strings and `BigInt`, never as floating point.

## The formation loop

```mermaid
sequenceDiagram
  participant U as Participant
  participant F as Formation engine
  participant T as Formation topic
  participant P as Decision policy
  participant V as Guild Vault
  participant S as Scheduler

  U->>F: post intent (window, zone, radius, roles, budget)
  F->>F: enumerate template x venue x time, apply hard constraints, keep diverse candidates
  F->>T: request inference per candidate (features from permitted context only)
  T-->>F: signed inference record (value, confidence band, worker weights)
  F->>P: candidate + verified record
  P-->>F: reject / expose / explore / hold, with reasons and logged propensity
  F-->>U: invitations for exposed and explored candidates
  U->>F: commit (signed commitment message for paid guilds) or decline
  U->>V: deposit cost share or bond (paid guilds)
  S->>F: deadline: formed (quorum met) or not formed
  S->>V: fund, activate, settle or refund
  S->>T: after truth lag and dispute window: final outcome, scores, regret update
```

- **Formation engine** (`src/application/formation.ts`). It considers every template, venue and
  time combination for an intent or proposal and rejects any combination that breaks a hard
  constraint: time window, travel radius, risk tier, budget, interests, double booking, blocks,
  capacity or role coverage. Each rejection reason is logged and counted, and those counts are
  shown in the UI.
- **Inference record** (`src/intelligence/runtime.ts`). Built from canonical JSON, hashed, and
  signed with an Ed25519 key derived by HKDF from `RUNTIME_SIGNING_SECRET`. The hash and
  signature are checked again in three places: before the policy decides (a failure makes the
  `inference_integrity` predicate fail and the candidate is rejected), before a funded vault
  activates, and whenever the guild page shows the record.
- **Decision policy** (`src/application/policy.ts`, version `formation-policy-v1`). Hard
  predicates come first and are never traded against expected value. A candidate is exposed
  only when its probability meets the template minimum, the activation score
  `S = E[ΔU] − λ_R · CVaR_α` is at least 0, and the confidence band is narrow enough. Otherwise a
  draw seeded by the candidate's content hash either explores it (propensity ε, logged for
  off-policy evaluation) or holds it.
- **Consent.** Nobody is committed until they accept. For guilds that involve money, the
  commitment must be signed with the linked wallet over the exact text the server provides.

## Integrity and honesty mechanisms

- **Execution modes.** `simulation` (default), `testnet` or `mainnet`. Mainnet also requires
  `ALLORA_ALLOW_MAINNET=true`. The mode is shown in a site-wide banner and stored on every
  operation.
- **Simulated data is flagged.** Inference records, candidates, vault custody, operations and
  activity events carry `isSimulated` or an execution mode. The UI renders them with a striped
  "Simulated" tag.
- **Wallet proofs** (`src/participant/wallets.ts`). The server issues a challenge naming the
  address, account, chain, origin, a random nonce, and issue and expiry times (five minutes).
  The wallet signs it with ADR-036 `signArbitrary`; this moves no funds and costs no gas. The
  server checks the secp256k1 signature, that the public key derives the address, and that the
  nonce is unused and unexpired. It then consumes the nonce.
- **ALLO operations** (`src/execution/operations.ts`). Statuses run `prepared` →
  `awaiting_signature` → `submitted` → `confirmed` or `failed`, with `rejected` (declined in the
  wallet) and `expired`. The client can report that it submitted a hash or that the user
  rejected the request, but only the server's chain lookup confirms. It confirms only when the
  transaction succeeded and contains the prepared `FundTopic` message (same sender, topic and
  amount) and the operation's own memo. One transaction hash can never be attached to two
  operations.
- **Guild Vault** (`src/execution/vaults.ts`). The vault is a versioned state machine:
  `created`, `funded`, `active`, `submitted`, `settled`, plus refund and dispute branches. Its
  per-asset ledger is idempotent. Each vault row is locked during changes, and a database
  check constraint enforces Σ deposits = Σ payouts + Σ refunds + fees + balance with
  balance ≥ 0. Custody is labelled `ledger_simulation`.

## Background work

`src/platform/scheduler.ts` runs these tasks every `SCHEDULER_INTERVAL_MS`:

- simulated responses from demo participants;
- commitment deadlines (formed or not formed);
- outcome finalisation after the dispute window;
- vault timers;
- verification of submitted transactions and expiry of stale ones;
- intent expiry;
- with the live formation provider, re-polling inferences that were still pending.

Each task is idempotent and runs inside its own transactions with row locks and state checks. A
failing task is logged and does not stop the others.

## Client

- Next.js 16 App Router with React 19, Tailwind CSS 4 tokens in `client/app/globals.css`,
  TanStack Query for server state, and `better-auth/react` for sign-in.
- `proxy.ts` makes an optimistic redirect for signed-out visitors on `/app/*`; the API still
  authorises every request. It also sets the production Content Security Policy.
- 3D scenes (`client/components/three`) use React Three Fiber. Each scene is loaded on demand,
  checks for WebGL first and falls back to an SVG rendering when it is unavailable. Scenes honour
  `prefers-reduced-motion` and stop animating when scrolled out of view. Hover labels are DOM
  elements outside the WebGL tree.
- All graphics are hand-written SVG or procedural geometry.

## Decision records

**1. The browser talks only to the web origin.** `/api/*` is proxied by the Next.js server to
the API. Cookies stay first-party, there is no CORS surface, and the API can listen on loopback
only. The proxy reads `API_ORIGIN` and `CSP_CONNECT_SRC` per request rather than from
`next.config`, because Next.js writes config rewrites and headers into the build manifest.

**2. The formation topic is simulated by default.** No Allora Global topic exists on-chain yet,
and a live topic also needs external workers. The simulated runtime uses six local worker models
and three forecasters combined with the published synthesis equations, and its records are signed
and flagged simulated. The live adapter maps each candidate to a label on a multi-output topic.
The record stays `pending_network` until the network publishes a value, and in the meantime the
policy makes no decision.

**3. Vault custody is a simulated ledger.** allora-chain provides the emissions and token
modules but no general-purpose contract runtime that could hold escrow. Rather than imply custody
that does not exist, the vault is a ledger with database-enforced conservation and is labelled
simulated. A production vault needs a custody adapter on a chain or service that can hold funds.

**4. Wallet ownership uses ADR-036 off-chain signatures.** Linking a wallet and signing a
commitment prove control of the address without a transaction or gas. Challenges are single-use
and expire after five minutes.

**5. Sessions live in the database.** Better Auth with database sessions makes server-side
sign-out and revocation immediate. Production refuses to start with the development secret.

**6. Exact numbers and stable hashes.** Money uses `numeric` and `BigInt`. Floating-point
columns use double precision, because single precision changed values on the round trip and broke
the inference record hashes.

**7. Next.js with webpack, never Vite.** Turbopack crashed with an illegal-instruction error on
the development machine, so `dev` and `build` pass `--webpack`.

**8. Local PostgreSQL without Docker.** `scripts/postgres.ts` runs the `embedded-postgres`
binaries through `pg_ctl`, so the database survives between commands. On Windows it gives the
server a console without a window. This prevents a stray console window from being closed or
receiving Ctrl+C, which would otherwise stop the database. The API also keeps a pool error
handler, so a dropped connection is logged and replaced instead of crashing the process.

**9. Tests run on Node's built-in runner.** `tsx --test` runs unit and integration suites.
Integration tests use the real Fastify app through `inject()` against a real `_test` database;
Playwright covers the browser journeys against the production client build.
