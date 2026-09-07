# Allora Global

Allora Global turns the [Allora Network](https://www.allora.network/)'s self-improving inference
synthesis into a coordination product. People post private, expiring **intents** ("I can play
five-a-side on Saturday near Riverside"). A formation engine proposes small groups, called
**guilds**, that satisfy everyone's hard boundaries. A **formation topic** predicts whether each
guild will reach its quorum, and a deterministic, risk-aware **decision policy** decides whether
to invite anyone. Every participant then consents explicitly; nobody is committed by a prediction.
Paid guilds hold deposits in a **Guild Vault**. Outcomes are scored after a truth lag and feed
the next round of predictions.

The design follows the project's research paper, *Allora Global: Context-Aware Inference
Synthesis for Real-World Coordination* (v1.0, bundled at
[`client/public/papers`](client/public/papers/Allora_Global_Research_Paper_v1.0.pdf)), and
Kruijssen et al., *Allora: a Self-Improving, Decentralized Machine Intelligence Network* (2024,
[doi:10.70235/allora.0x10001](https://doi.org/10.70235/allora.0x10001)).

> Allora Global is a product of Allora Labs, built on the Allora Network.

## What is live and what is simulated

The application runs locally without credentials for any external service. Anything simulated is
labelled as simulated in the API data and in the UI.

| Part | Default in this build | Path to live |
| --- | --- | --- |
| Accounts, sessions, permissions | Real: email and password with database sessions; every rule enforced by the API | n/a |
| Allora chain data on the Network page, wallet balances | Live, read-only, from the public Allora REST API | n/a |
| Formation topic inference | Simulated runtime: six local worker models and three forecasters combined with the Allora whitepaper's synthesis equations. Records are signed and flagged simulated. | Read labelled inferences from a real Allora topic ([guide](docs/INTEGRATIONS.md#live-formation-topic)) |
| ALLO inference-fee payments | Simulation mode: simulated balances, no transaction is created | Testnet `FundTopic` signed in Keplr or Leap and verified by the server on chain ([guide](docs/INTEGRATIONS.md#testnet-allo-payments)) |
| Guild Vault custody | Simulated ledger with enforced conservation | Requires a custody adapter, which is not built |
| Demo participants | Seeded, simulated, and labelled "demo participant" | n/a |
| Field map, portraits, feed, and messages | Live in this build: OpenStreetMap of the states, published profiles with photographs, persisted posts, replies, and direct messages | n/a |
| Intent parsing | Local deterministic parser | Any OpenAI-compatible endpoint, with automatic fallback |
| Development wallet | Throwaway in-browser key, for local testing only | Keplr or Leap |

[`docs/LIMITATIONS.md`](docs/LIMITATIONS.md) lists everything that is incomplete.

## Quick start

Requirements: Node.js 22.12 or newer (developed with Node 26 and npm 11). No Docker, Python, or
system PostgreSQL install. The default database runs inside the API process. `npm run setup`
still starts a standalone PostgreSQL 18 from the `embedded-postgres` binaries when you opt into
that.

```bash
npm install
npm run dev     # built-in database, API on http://127.0.0.1:4000, web app on http://localhost:3000
```

`npm install` installs the API at the repository root and then the client into `client/node_modules`.
`npm run dev` is enough on a machine that has only Node.js. The API creates a PostgreSQL-compatible
database in `.data/pglite` (no PostgreSQL install, Docker, or Python), applies migrations, and
seeds the demo territory. Set `DATABASE_URL` to a `postgres://` address and use `npm run setup`
when you want a standalone PostgreSQL server instead. Integration tests and the Playwright
suite use that server's `_test` database, so they still need `npm run db:start`.

Open http://localhost:3000, create an account, set your boundaries and roles, and post an intent.
The header **Connect** control opens a separate view that keeps trying to reach the Allora
Network until the API accepts a credential. With the local default `ACCESS_VERIFICATION=simulation`,
[http://localhost:3000/connect?v=c2ltdWxhdGlvbg==](http://localhost:3000/connect?v=c2ltdWxhdGlvbg==)
opens the identity space and labels that session simulated. The same value is refused when
`ACCESS_VERIFICATION=mainnet`. A value the API has not accepted never opens that space.
The seeded demo participants answer invitations through the participant simulator, so a guild
can form while you watch. With `DEMO_SHORT_WINDOWS=true` (the default locally), commitment and
dispute windows last minutes instead of days.

To use your own PostgreSQL server, set `DATABASE_URL` in `.env`, create that database and a
second one with the same name plus `_test`, then run `npm run db:migrate && npm run db:seed`.

### Environment notes

- **TLS-inspecting antivirus or proxies** (for example Avast web shield) make npm and Node fail
  with `UNABLE_TO_VERIFY_LEAF_SIGNATURE`. Set `NODE_USE_SYSTEM_CA=1` so Node trusts the
  operating system's certificate store.
- **npm 11 install scripts.** npm 11 blocks dependency install scripts unless approved.
  `package.json` approves `esbuild`, `unrs-resolver` and the Windows x64 PostgreSQL binaries. On
  macOS or Linux, approve your platform's package (for example `@embedded-postgres/linux-x64`)
  with `npm approve-scripts <package>`, then run `npm rebuild`.
- **nvm for Windows.** If `node` is not found in a new terminal, add the nvm symlink directory
  to `PATH`.
- **Next.js runs with webpack** (`next dev --webpack`, `next build --webpack`). Turbopack crashed
  with an illegal-instruction error on the development machine. The project does not use Vite.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | API (tsx watch) and web app (Next.js) together |
| `npm run setup` | `db:start`, `db:migrate`, `db:seed` |
| `npm run db:start` / `db:stop` / `db:status` | Manage the local PostgreSQL cluster in `.data/` |
| `npm run db:migrate` | Apply SQL migrations from `drizzle/` |
| `npm run db:seed` | Insert-only deterministic seed: territory, roles, templates, formation topic, demo participants; demo intents only when none are active |
| `npm run db:seed:refresh-demo` | Withdraw the demo participants' active intents and create new ones around the current time |
| `npm run db:generate` | Generate a migration from schema changes (drizzle-kit) |
| `npm run lab` | Run synthetic formation epochs from the command line (results flagged simulated) |
| `npm run build` | Bundle the API (tsup) into `dist/` and build the client |
| `npm run start` / `npm run start:web` | Serve the built API / the built client |
| `npm run typecheck` / `npm run lint` | TypeScript and ESLint across the API, shared package and client |
| `npm test` | Unit and integration tests |

## Tests

| Command | Scope |
| --- | --- |
| `npm run test:unit` | Synthesis and coordination maths, domain rules, the `FundTopic` codec, ADR-036 verification |
| `npm run test:integration` | The real Fastify app on real PostgreSQL. Uses `<database>_test`, which is emptied per suite; the harness refuses to truncate any database whose name does not end in `_test`. Needs `npm run db:start`. |
| `npm run test:live` | Read-only checks against allora-testnet-1 (needs network access) |
| `npm run test:e2e` | Builds the client, then Playwright starts its own API (port 4300, `_test` database) and web server (port 3300) and drives Chromium. Run `npx playwright install chromium` once first. |

Tests use Node's built-in test runner through `tsx`; there is no Vitest or Jest.

## Configuration

- [`.env.example`](.env.example): every server setting, with safe local defaults. Copy it to
  `.env` to override values. Secrets stay on the server. The browser only receives the subset
  returned by `GET /api/config/public`.
- [`client/.env.example`](client/.env.example): `API_ORIGIN` and `CSP_CONNECT_SRC` for the
  Next.js server. Both are read per request, so one client build can be deployed to any
  environment.
- With `NODE_ENV=production`, the API refuses to start with development secrets, a non-https
  `APP_ORIGIN`, or any simulation or development flag enabled.

## Project layout

```
src/                     Fastify API, organised by the paper's planes
  participant/           profiles, intents and the intent parser, wallet ownership proofs
  application/           territory, formation engine, decision policy, guild lifecycle, simulation
  intelligence/          features, worker models, formation topic runtime, scoring, Allora REST adapter
  execution/             Guild Vault, outcomes and disputes, ALLO operations
  platform/              config, database, HTTP app, auth, security, scheduler
packages/shared/         synthesis maths, domain vocabulary, request schemas and DTOs, FundTopic codec
client/                  Next.js 16 app, installed separately into client/node_modules
drizzle/                 SQL migrations
data/research/           benchmark artifacts from the research paper (CC BY-SA 4.0)
scripts/                 local PostgreSQL manager, simulation lab, inspection
tests/                   integration (PostgreSQL) and live (testnet) suites
e2e/                     Playwright suite
docs/                    architecture, research map, integrations, limitations
```

## Documentation

- [Architecture and decision records](docs/ARCHITECTURE.md)
- [Research-to-implementation map](docs/RESEARCH_MAP.md)
- [Enabling live integrations](docs/INTEGRATIONS.md)
- [Known limitations](docs/LIMITATIONS.md)

## Licence and attribution

The application code is private (`UNLICENSED`). The files in `data/research/` derive from N.
Schwitter, *Offline Meetups on the German-Language Wikipedia* (2023),
[doi:10.17605/OSF.IO/EHA4R](https://doi.org/10.17605/OSF.IO/EHA4R), and are shared under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The Allora whitepaper is cited,
not redistributed. Portrait photographs are from [randomuser.me](https://randomuser.me/). The field map uses © OpenStreetMap contributors via [OpenFreeMap](https://openfreemap.org/). Other interface graphics are hand-built SVG or procedural Three.js geometry.
