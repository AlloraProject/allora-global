# Allora Global

Allora Global turns the [Allora Network](https://www.allora.network/)'s self-improving inference synthesis into a coordination product. People post private, expiring **intents** ("I can play five-a-side on Saturday near Riverside"). A formation engine proposes small groups, called **guilds**, that satisfy everyone's hard boundaries. A **formation topic** predicts whether each guild will reach its quorum, and a deterministic **decision policy** decides whether to invite anyone. Every participant then consents explicitly; nobody is committed by a prediction. Paid guilds hold deposits in a **Guild Vault**. Outcomes are scored after a truth lag and feed the next round of predictions.

The design follows the project's research paper, *Allora Global: Context-Aware Inference Synthesis for Real-World Coordination* (v1.0, bundled at [`client/public/papers`](client/public/papers/Allora_Global_Research_Paper_v1.0.pdf)), and Kruijssen et al., *Allora: a Self-Improving, Decentralized Machine Intelligence Network* (2024, [doi:10.70235/allora.0x10001](https://doi.org/10.70235/allora.0x10001)).

> Allora Global is a product of Allora Labs, built on the Allora Network.

## Configuration

- [`.env.example`](.env.example): every server setting, with local defaults. Copy it to `.env` to override values. The browser only receives the subset returned by `GET /api/config/public`.
- [`client/.env.example`](client/.env.example): `API_ORIGIN` and `CSP_CONNECT_SRC` for the Next.js server. Both are read per request, so one client build can be deployed to any environment.
- With `NODE_ENV=production`, the API refuses to start with development env, a non-https `APP_ORIGIN`, or any simulation or development env enabled.

## Project layout

```
src/                     Fastify API, organised by the paper's planes
  participant/           profiles, intents and the intent parser, ownership proofs
  application/           territory, formation engine, decision policy, guild lifecycle, simulation
  intelligence/          features, worker models, formation topic runtime, scoring, Allora REST adapter
  execution/             Guild Vault, outcomes and disputes, ALLO operations
  platform/              config, database, HTTP app, auth, scheduler
packages/shared/         synthesis maths, domain vocabulary, request schemas and DTOs, FundTopic codec
client/                  Next.js 16 app, installed separately into client/node_modules
drizzle/                 SQL migrations
data/research/           benchmark artifacts from the research paper (CC BY-SA 4.0)
scripts/                 local PostgreSQL manager, simulation lab, inspection
tests/                   integration (PostgreSQL) and live (testnet) suites
e2e/                     Playwright suite
docs/                    architecture, research map, integrations, limitations
```

## Quick start

Requirements: Node.js 22.12 or newer (developed with Node 26 and npm 11). 

```bash
npm install

# Navigate to the client folder and install its dependencies
cd client
npm install

# Start the development server
npm run dev
```

To use your own PostgreSQL server, set `DATABASE_URL` in `.env`, create that database and a second one with the same name plus `_test`, then run `npm run db:migrate && npm run db:seed`.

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
| `npm run lab` | Run synthetic formation epochs from the command line |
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

## Documentation

- [Architecture and decision records](docs/ARCHITECTURE.md)
- [Research-to-implementation map](docs/RESEARCH_MAP.md)
- [Enabling live integrations](docs/INTEGRATIONS.md)
- [Known limitations](docs/LIMITATIONS.md)

## Licence and attribution

The files in `data/research/` derive from N.Schwitter, *Offline Meetups on the German-Language Wikipedia* (2023), [doi:10.17605/OSF.IO/EHA4R](https://doi.org/10.17605/OSF.IO/EHA4R), and are shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The Allora whitepaper is cited, not redistributed. 
