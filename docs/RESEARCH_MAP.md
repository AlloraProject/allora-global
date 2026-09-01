# Research-to-implementation map

Where each idea from the source documents lives in the code, and how it is tested. Equation
numbers follow each document's own numbering.

| Key | Source |
| --- | --- |
| **AW** | Kruijssen et al., *Allora: a Self-Improving, Decentralized Machine Intelligence Network* (2024), [doi:10.70235/allora.0x10001](https://doi.org/10.70235/allora.0x10001) |
| **RP** | *Allora Global: Context-Aware Inference Synthesis for Real-World Coordination*, research paper v1.0 ([PDF](../client/public/papers/Allora_Global_Research_Paper_v1.0.pdf)) |
| **CW** | Allora Global concept whitepaper v0.1. It is kept outside this repository, next to the research paper's sources. |

## Allora inference synthesis (AW)

All of these live in `packages/shared/src/synthesis/` and are covered by `allora.test.ts`.

| Concept | Equations | Code |
| --- | --- | --- |
| Potential function φ<sub>p,c</sub>(x) = ln(1 + e<sup>p(x−c)</sup>) and its derivative | Eqs. 6–7 | `potential.ts`: `potential`, `potentialDerivative` |
| Fiducial parameters p = 3, c = 0.75, ε = 0.01, α = 0.1 | §3.1, Eq. 15 | `allora.ts`: `FIDUCIAL_ALLORA_PARAMS` |
| Forecasted regrets from forecasted losses, relative to the previous network loss L<sub>i−1</sub> | Eq. 4 | `allora.ts`: `synthesize` |
| Regret normalisation by dispersion, then weights through φ′ | Eqs. 5, 8, 10, 11 | `allora.ts`: `regretWeights` |
| Forecast-implied inferences and the network inference I<sub>i</sub> | Eqs. 3–11 | `allora.ts`: `synthesize` (`combined`) |
| Secondary inferences: naive, one-out, one-in | §3.1 | `allora.ts`: `synthesize` |
| Confidence interval at the 2.28 / 15.87 / 84.13 / 97.72 percentiles | §3.2, Eqs. 16–19 | `allora.ts`: `confidenceInterval`, `CONFIDENCE_PERCENTILES` |
| Regret update as an exponential moving average | Eq. 15 | `allora.ts`: `updateRegret`; applied in `src/intelligence/scoring.ts` |
| Performance scores: one-out for inferers; blended one-out and one-in for forecasters, with solo fraction f<sup>+</sup> = 2<sup>−N<sub>f</sub></sup> | Eqs. 22–26 | `allora.ts`: `performanceScores`, `soloFraction` |
| Reward fractions from performance scores | Eqs. 27–29 | `allora.ts`: `rewardFractions` |

The simulated formation topic (`src/intelligence/runtime.ts`) runs `synthesize` over the local
worker models for every candidate. Scoring (`src/intelligence/scoring.ts`) applies the regret
update after each final outcome. The network loss L<sub>i−1</sub> is kept as an exponential
moving average of log Brier loss (`topics.network_log_loss_ema`).

On the live side, `src/intelligence/allora/client.ts` reads `latest_network_inferences` from the
chain. The Network page then shows the real naive and one-out values for a public topic.

## Coordination mechanism (RP)

| Concept | Reference | Code | Tests |
| --- | --- | --- | --- |
| Conservative reciprocal pair score R<sub>ij</sub> = 2 p<sub>ij</sub> p<sub>ji</sub> / (p<sub>ij</sub> + p<sub>ji</sub>) | Eq. 2.1 | `packages/shared/src/synthesis/coordination.ts`: `reciprocalScore`; features in `src/intelligence/features.ts`; the `reciprocity` worker | `coordination.test.ts` |
| Effective local liquidity n<sub>eff</sub> with a distance kernel | §2.4, Eq. 2.2 | `coordination.ts`: `effectiveLocalLiquidity`, `distanceKernel`; `src/application/territory.ts` (bandwidth 1.5 km) | `coordination.test.ts` |
| Formation topic specification: target, unit, loss, truth lag, evidence, permitted and prohibited context | Table 10 | Formation topic in `src/platform/db/seed.ts`; permitted context in `src/intelligence/features.ts`; outcome rules in `src/execution/outcomes.ts` | `lifecycle.test.ts` |
| Topic version fixed before any submission | Assumption 3.2 | Topic `content_hash`, shown on the Intelligence page | No dedicated test |
| Worker analogues with distinct feature views | Table 2 | `src/intelligence/workers.ts` (six inferers, three forecasters) | Indirectly, through the inference records in `lifecycle.test.ts` |
| Brier score as the strictly proper loss | Eqs. 4.2 / 5.2 | `packages/shared/src/synthesis/scoring.ts`: `brier`, plus `logLoss` and calibration helpers | `allora.test.ts`, `coordination.test.ts` |
| Context-aware pool: support-weighted, shrunk worker skill (κ = 100, ω = 0.10, z clipped to ±3) | §5.1–5.2, Eqs. 5.3–5.8 | `packages/shared/src/synthesis/contextPool.ts`: `contextPool`, `shrinkageFactor`, `contextSupport`; reported next to the network inference as a comparison | `coordination.test.ts` |
| Risk-aware activation score S = E[ΔU] − λ<sub>R</sub> CVaR<sub>α</sub>(−ΔU) | Eq. 5.10 | `coordination.ts`: `activationScore`, `twoPointCvar`; used in `src/application/policy.ts` | `coordination.test.ts`, `policy.unit.test.ts` |
| Hard predicates before expected value; ε-greedy exploration with logged propensities | §5.3, Assumptions 3.3–3.4 | `src/application/policy.ts`: `evaluateEligibility`, `decide` | `policy.unit.test.ts` |
| Authority split: engine proposes, topic predicts, policy decides, participants consent, vault executes, evidence settles | §6.1 | `src/application/guilds.ts` | `lifecycle.test.ts`, `execution.test.ts` |
| Truth lag and provisional outcomes; only final outcomes are scored | §6.2 | `src/execution/outcomes.ts` | `lifecycle.test.ts` |
| Privacy boundary: candidates visible only to their participants, exact place only after formation, coarse zones for discovery | §6.3 | `src/application/guildViews.ts`, `src/application/territory.ts` | `lifecycle.test.ts` |
| Guild Vault state machine | §7.2, Eqs. 7.1–7.2 | `packages/shared/src/domain/vault.ts`: `VAULT_TRANSITIONS`, `canTransition`; `src/execution/vaults.ts` | `domain.test.ts`, `execution.test.ts` |
| Conservation Σ deposits = Σ payouts + Σ refunds + fees + balance | Eq. 7.3 | `vault.ts`: `isConserved`; database check constraint; `src/execution/vaults.ts` | `domain.test.ts`, `execution.test.ts` |
| Cancellations count as non-formation | §9.2 | `src/application/guilds.ts`: `cancelGuild` | No dedicated test |
| Density-first pilot territory | §9.3 | Seeded demo territory "Meridian Campus District" (fictional) in `src/platform/db/seed.ts` | n/a |
| Retrospective benchmark | §4 (method), §8 (results) | Artifacts in `data/research/`, loaded with SHA-256 checks by `src/intelligence/benchmark.ts`; Evidence page at `/research` | E2E `public.spec.ts` |

## Concept whitepaper additions (CW)

| Concept | Reference | Code |
| --- | --- | --- |
| Poisson quorum probability P(quorum) = 1 − Σ<sub>r&lt;q</sub> e<sup>−λ</sup> λ<sup>r</sup> / r! | Eq. 10 | `coordination.ts`: `poissonQuorumProbability`; the `liquidity-poisson` worker. CW presents this as intuition rather than a production model, so it is one worker among several. |
| Role reputation as a Beta posterior (s + α) / (s + f + α + β) | Eq. 13 | `coordination.ts`: `betaPosterior`; shown per role in Settings, updated from attendance evidence |
| Risk tiers, with high-risk categories restricted | §9.2 | `packages/shared/src/domain/vocabulary.ts`; the formation engine never generates high-risk guilds |
| Attendance evidence updates reputation by role | §9.3 | `src/application/guilds.ts`: `submitGuildEvidence` |
| Personal intent agent: proposes field values; never decides or publishes | §4.1 (with RP §6.1) | `src/participant/intentParser.ts`: `LocalIntentParser`, `OpenAiIntentParser` |

## Allora chain interfaces

| Interface | Code |
| --- | --- |
| `emissions.v10.FundTopicRequest {sender, topic_id, amount}` (allora-chain v0.17) | `packages/shared/src/allora/fundTopic.ts`, with an independent decode cross-check in `src/execution/fundTopic.unit.test.ts` |
| ADR-036 `signArbitrary` sign document | `src/participant/wallets.ts`: `adr36SignDoc`, `verifyAdr36`; tests in `wallets.unit.test.ts` |
| REST reads: latest block, topic, `latest_network_inferences`, balances, transaction lookup | `src/intelligence/allora/client.ts`; live checks in `tests/live/allora.test.ts` |
| Network parameters: chain IDs, base denom `uallo` (18 decimals), bech32 prefix `allo`, gas prices | `.env.example`, `src/platform/config.ts`, `packages/shared/src/domain/money.ts` |
