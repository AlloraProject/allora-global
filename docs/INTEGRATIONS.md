# Enabling live integrations

Every external integration sits behind an adapter with a local default, so the app runs without
credentials. This guide covers what each default does, what the live path needs, and how to
check that the live path works.

| Integration | Default (no credentials) | Live implementation | Switch |
| --- | --- | --- | --- |
| ALLO inference fees | Simulated balances; no transaction | Wallet-signed `FundTopic` on allora-testnet-1 or allora-mainnet-1, verified by the server | `ALLORA_EXECUTION_MODE` |
| Formation topic | `SimulatedTopicRuntime` (`src/intelligence/runtime.ts`) | `AlloraNetworkProvider` (`src/intelligence/allora/provider.ts`) reads labelled network inferences | `FORMATION_INFERENCE_PROVIDER` |
| Intent parsing | `LocalIntentParser` (deterministic rules) | `OpenAiIntentParser`: any OpenAI-compatible chat-completions API | `INTENT_PARSER` |
| Guild Vault custody | Simulated ledger (`src/execution/vaults.ts`) | Not built; see [Vault custody](#vault-custody) | n/a |
| Chain reads | Always live and read-only (REST API) | n/a | `ALLORA_*_REST_URL` |
| Identity space | Local simulation credential, labeled simulated | A signed credential plus a live Allora mainnet account read | `ACCESS_VERIFICATION` |

## Identity space

`/connect` stays on the connection view until `POST /api/access/verify` accepts a credential.
The browser forwards the `v` query value and does not interpret it.

`ACCESS_VERIFICATION=simulation` (the local default) accepts the development value documented
in the README and records the session as simulation. `ACCESS_VERIFICATION=mainnet` (required in
production) ignores that value.

A mainnet credential is base64-encoded JSON `{ "address", "pubKey", "signature" }`. The signature
is ADR-036 over this exact text, with the address filled in:

```
Allora Labs identity access
Address: <allo1… address>
```

The API then reads `GET /cosmos/auth/v1beta1/accounts/<address>` on `ALLORA_MAINNET_REST_URL`.
The identity space opens only when the signature verifies and that account read includes the
address. A missing account, a bad signature, or an unreachable mainnet all leave the connection
view in place. An outage is never treated as a successful or simulated check.

## Testnet ALLO payments

In testnet mode the Wallet page's "Pay inference fee" sends a real
`/emissions.v10.FundTopicRequest` to allora-testnet-1.

1. Install Keplr or Leap, or use the development wallet while `DEV_WALLET_ENABLED=true`. The
   development wallet keeps a throwaway key in browser storage; never send real funds to it.
2. Fund the address from the official faucet (`ALLORA_TESTNET_FAUCET_URL`).
3. Choose the topic that receives the fees. Use your formation topic once it exists; any
   existing testnet topic works for integration testing.
4. Set in `.env` and restart the API:

   ```bash
   ALLORA_EXECUTION_MODE=testnet
   ALLORA_FUND_TOPIC_ID=<topic id>
   ```

5. If your RPC endpoint is not under `*.allora.network`, add its origin to `CSP_CONNECT_SRC`
   for the Next.js server. Otherwise the browser cannot broadcast in production mode.

What happens on each payment:

| Step | Who | Status |
| --- | --- | --- |
| Builds the exact message (sender, topic, amount in `uallo`), the memo `allora-global:op:<operation id>` and the gas price | API | `prepared` |
| Tells the API it is asking the wallet | Browser | `awaiting_signature` |
| User approves in the wallet; the transaction is signed and broadcast to the RPC endpoint | Wallet | — |
| Reports the transaction hash | Browser | `submitted` |
| Looks the transaction up through the REST API. It confirms only if the chain reports success and the transaction contains the prepared `FundTopic` message (same sender, topic and amount) with the operation's memo. | API scheduler | `confirmed` or `failed` |

A declined request becomes `rejected`, and unsigned operations past their expiry become
`expired`. Failures keep a reason code: `TX_MISMATCH`, `TX_CODE_<n>`, or `TX_NOT_FOUND` after
repeated lookups. A transaction hash can only belong to one operation. In the operation history,
every live operation that has a transaction hash links to the block explorer.

Ledger devices are refused for this flow: `FundTopic` has no amino encoding, so Ledger cannot
sign it. Ownership proofs (ADR-036) are unaffected.

**Mainnet** uses real ALLO and needs two settings, so it cannot be enabled by accident:

```bash
ALLORA_EXECUTION_MODE=mainnet
ALLORA_ALLOW_MAINNET=true
ALLORA_FUND_TOPIC_ID=<mainnet topic id>
```

The default mainnet gas price is the chain registry's "low" price (`500000000uallo`).

## Live formation topic

The live provider replaces the local runtime with a real Allora topic:

```bash
FORMATION_INFERENCE_PROVIDER=allora
FORMATION_ALLORA_TOPIC_ID=<topic id>
```

How it maps candidates to the network:

- Each candidate has a stable label, `g-` plus the first 16 hex characters of its content hash.
- The provider reads `latest_network_inferences` for the topic and takes the labelled bundle for
  that candidate: the combined and naive values, each worker's value, and the one-out and one-in
  values.
- Until the network publishes a value, the record stays `pending_network`, the scheduler polls
  again, and the policy makes no decision. Candidates are never invited on a missing prediction.
- Network records are hash-checked like local ones. They carry no runtime signature, so the
  integrity predicate reports "network record without runtime signature".

Not built yet:

- A topic configured for per-candidate labelled outputs.
- Workers that produce formation probabilities.
- A feed through which those workers read candidate features. The permitted context is defined
  in `src/intelligence/features.ts`, but nothing serves it to external workers.

Until those exist, keep the simulated runtime. It applies the same synthesis equations, and every
record it produces is labelled simulated.

## Intent parser

```bash
INTENT_PARSER=openai
OPENAI_API_KEY=<key>
OPENAI_MODEL=<model name>
OPENAI_BASE_URL=https://api.openai.com/v1   # or any compatible endpoint
```

- The key stays on the server; the browser never sees it.
- The sentence the participant types is sent to the configured provider. The parser only
  proposes field values. The participant reviews every field before anything is stored, and only
  the structured fields reach the formation engine.
- If the provider fails or returns something unusable, the API falls back to the local parser,
  and the draft shows a notice saying so.

## Vault custody

Guild Vaults currently keep deposits in a simulated ledger. Their state machine, idempotent
entries and database-enforced conservation are real; the custody is not. `USDC_SIM` exists only
in simulation. A custody adapter would sit behind the functions in `src/execution/vaults.ts`
(`deposit`, `tryFund`, `tryActivate`, `settle`, `refundAll`) and would need to:

- hold each deposit in escrow on a chain or with a service that can custody funds (allora-chain
  has no general-purpose contract runtime);
- move funds only when the state machine allows the transition, using the existing idempotency
  keys so a retried transfer cannot pay twice;
- reconcile on-chain or custodian balances with `vault_balances` and record any difference.

Until then, every vault is labelled `custody: ledger_simulation`.

## Production checklist

The API refuses to start in production unless the following hold:

- `NODE_ENV=production`.
- `BETTER_AUTH_SECRET` (at least 32 random characters) and `RUNTIME_SIGNING_SECRET` are set to
  unique values.
- `APP_ORIGIN` is the public https origin of the client.
- `DEMO_PARTICIPANT_SIMULATION`, `SIMULATION_LAB_ENABLED`, `DEV_WALLET_ENABLED` and
  `DEMO_SHORT_WINDOWS` are all `false`.

Also review:

- **Proxy trust.** Behind a load balancer, set `TRUST_PROXY` so client IPs, and therefore rate
  limits, are correct.
- **Stewards.** `STEWARD_EMAILS` lists the accounts that may resolve disputes.
- **Client.** Set `API_ORIGIN` and `CSP_CONNECT_SRC` for the Next.js server.
- **Database.** Run `npm run db:migrate` against the production database before starting.
- **Single instance.** Rate-limit counters are kept in process memory. Run one API instance, or
  move them to a shared store before scaling out ([limitations](LIMITATIONS.md)).
