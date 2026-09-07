# Known limitations

What this build does not do, does only in simulation, or has not been verified to do. Each item
says what would close it.

## Simulated by design

- **Formation predictions come from a local runtime.** There is no Allora Global topic on-chain,
  no external worker produces formation probabilities, and nothing serves candidate features to
  external workers. The runtime uses the published synthesis equations, signs every record, and
  labels it simulated. The live adapter exists ([guide](INTEGRATIONS.md#live-formation-topic)).
- **Demo participants are simulated.** They accept or decline invitations through an acceptance
  model (`src/application/simulation.ts`) driven by budget fit, preferred hours and reciprocal
  scores. Guilds that form among them say nothing about real behaviour. The Intelligence page
  scores participant outcomes and simulated outcomes separately.
- **Guild Vault custody is a ledger.** No funds are held anywhere. `USDC_SIM` is not a real
  asset, and venue or mentor payouts are ledger entries only.
- **The territory is fictional.** "Meridian Campus District" is demo data, not a real place.
- **The US field is published presence.** Profiles, portraits, standing, posts, and road routes are stored. Movement is drawn only at street zoom. It is not a private location feed.
- **Soulbound credentials are registry records.** They cannot be transferred, and they are not Allora chain NFTs. A session marked simulated was not confirmed on mainnet.

## Evidence

- The benchmark on the Evidence page is retrospective and not preregistered. It uses one dataset
  of realised German-language Wikipedia meetups. It does not measure failed proposals, invitation
  exposure, verified attendance, welfare, safety or the causal effect of recommendations.
- Context-aware weighting improved the Brier score by about 2.7% over equal weighting on 360
  evaluation events. The multiplicity-adjusted test is not significant, and context weighting did
  worse for sparse geography.
- The in-app scoreboard is computed from a handful of local outcomes and is monitoring, not
  evidence.

## Live paths verified only in part

- **Testnet payments.**
  - Verified: the `FundTopic` encoding against an independent protobuf decoder, the server's
    transaction verification against a stubbed REST API (confirmation, mismatch, chain failure,
    rejection and duplicate-hash cases), and read-only access to allora-testnet-1.
  - Not yet run: a payment end to end with a funded wallet on allora-testnet-1. The official
    endpoint refuses `POST /cosmos/tx/v1beta1/decode` (401), so the live decode test runs only
    when `LIVE_DECODE_REST_URL` points at an endpoint that allows it.
- **Live formation provider.** Unit tests cover label mapping, pending states and multi-output
  bundles against stubbed responses. It has not run against a real labelled topic, because none
  exists yet.
- **Keplr and Leap have not been exercised in this environment.** No wallet extension was
  available. The automated tests and the E2E suite use the development wallet, which signs with
  CosmJS directly instead of through the extension's `signArbitrary`. The server's ADR-036
  verification is the same for both, but the extension connection, chain suggestion and signing
  prompts still need a manual check.
- **Ledger hardware wallets** cannot sign `FundTopic`, which has no amino encoding.

## Accounts and security

- **Email and password only.** There is no email verification, password reset, or multi-factor
  authentication. Adding them needs an email sender.
- **The CSP allows inline scripts** (`script-src 'self' 'unsafe-inline'`), which Next.js App
  Router hydration needs. A nonce-based policy would remove that, but every page would then have
  to render dynamically.
- **Rate limits are kept in process memory**, both for the API and for Better Auth. With more than
  one API instance, each counts separately; a shared store such as Redis fixes this.
- **Dispute resolution is manual.** Stewards listed in `STEWARD_EMAILS` resolve disputes, and
  never ones in guilds they belong to. There is no appeal flow.
- **The development wallet keeps its mnemonic in `localStorage`.** It exists for local testing
  and must be disabled in production; the API refuses to start in production otherwise.

## Field, feed, and identity

- The state map is OpenStreetMap. Published profiles have fixed cities. A few follow stored road geometry at walking, cycling, or urban driving speed, and that motion is sent to the browser only when the requested view is at street zoom. A browser location is shown only after the map's location control is used, only in that browser, and is not uploaded.
- Portraits are photographs from randomuser.me, chosen from a fixed library. They are not verified photos of the account holder.
- Soulbound tokens saved from the identity page are simulated records. The database rejects a row that claims to be a real token. Allora mainnet does not issue them. A value in the URL is discarded and is not treated as authorization. Mainnet reachability on that page is a real REST read, separate from the animation.

## Operations

- **The scheduler runs inside each API process.** Tasks are idempotent and use row locks, so
  several instances stay correct but repeat work. A leader lock or a separate worker process
  would avoid the repetition.
- **One region and one database.** There are no read replicas, no background queue and no
  object storage.
- **Next.js runs with webpack.** Turbopack crashed with an illegal-instruction error on the
  development machine, so builds are slower than they could be.

## Interface

- English only. Times use the browser's locale and time zone.
- There are no component-level UI tests. The Playwright suite covers the main journeys and fails
  on any browser console error.
- Some behaviours have no dedicated automated test:
  - cancellation counted as non-formation;
  - topic version pinning;
  - the 3D scenes, beyond rendering without errors.
