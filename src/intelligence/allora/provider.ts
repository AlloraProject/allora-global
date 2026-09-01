/**
 * Live formation-topic provider. A live Allora Global formation topic would be a multi-output topic
 * (allora-chain v0.17 labelled outputs) whose epoch evaluates a batch of candidates published in the
 * candidate registry; each candidate's label carries its formation probability. Until workers have
 * submitted for a candidate's label, the record stays `pending_network` and no decision is taken.
 */
import { mean } from "@allora-global/shared/synthesis";
import type { DbExecutor } from "../../platform/db/client";
import type { WorkerInput } from "../features";
import type { CandidateRef, FormationInferenceProvider, ProviderOutput } from "../runtime";
import type { TopicRow } from "../topic";
import { mapBundle, labelsIn, type AlloraRestClient } from "./client";

/** Label under which workers report a candidate's formation probability. */
export function candidateLabel(candidate: { contentHash: string }): string {
  return `g-${candidate.contentHash.slice(0, 16)}`;
}

export class AlloraNetworkProvider implements FormationInferenceProvider {
  readonly kind = "allora" as const;

  constructor(
    private readonly client: AlloraRestClient,
    private readonly topicId: number,
  ) {}

  describe() {
    return {
      network: this.client.network.chainId,
      alloraTopicId: this.topicId,
      description: `Live Allora topic ${this.topicId} on ${this.client.network.chainId}; candidate probabilities are read from labelled network inferences.`,
    };
  }

  async evaluate(_db: DbExecutor, _topic: TopicRow, candidate: CandidateRef, _input: WorkerInput): Promise<ProviderOutput> {
    const pending = (reason: string, blockHeight: number | null): ProviderOutput => ({
      status: "pending_network",
      provider: "allora_network",
      network: this.client.network.chainId,
      alloraTopicId: this.topicId,
      alloraBlockHeight: blockHeight,
      value: null,
      naiveValue: null,
      contextPoolValue: null,
      equalValue: null,
      confidenceInterval: [],
      inferers: [],
      forecasters: [],
      secondary: { oneOutInferers: {}, oneOutForecasters: {}, oneInForecasters: {} },
      diagnostics: { reason },
      isSimulated: false,
    });

    const raw = await this.client.latestNetworkInferences(this.topicId);
    const label = candidateLabel(candidate);
    if (!labelsIn(raw.network_inferences.combined_value).includes(label)) {
      return pending(`No network inference for label ${label} yet`, raw.inference_block_height ? Number(raw.inference_block_height) : null);
    }
    const bundle = mapBundle(raw, label);
    if (bundle.combined === null) return pending(`Label ${label} has no combined value`, bundle.blockHeight);
    const clampP = (v: number) => Math.min(1, Math.max(0, v));
    const infererValues = bundle.inferers.map((i) => clampP(i.value));
    return {
      status: "complete",
      provider: "allora_network",
      network: this.client.network.chainId,
      alloraTopicId: this.topicId,
      alloraBlockHeight: bundle.blockHeight,
      value: clampP(bundle.combined),
      naiveValue: bundle.naive === null ? null : clampP(bundle.naive),
      contextPoolValue: null,
      equalValue: infererValues.length > 0 ? mean(infererValues) : null,
      confidenceInterval: [],
      inferers: bundle.inferers.map((i) => ({ key: i.address, value: clampP(i.value), weight: 0, naiveWeight: 0, regret: 0 })),
      forecasters: bundle.forecasters.map((f) => ({
        key: f.address,
        value: clampP(f.value),
        weight: 0,
        regret: 0,
        forecastedLosses: {},
        infererWeights: {},
      })),
      secondary: {
        oneOutInferers: Object.fromEntries(bundle.oneOutInferers.map((o) => [o.address, o.value])),
        oneOutForecasters: Object.fromEntries(bundle.oneOutForecasters.map((o) => [o.address, o.value])),
        oneInForecasters: Object.fromEntries(bundle.oneInForecasters.map((o) => [o.address, o.value])),
      },
      diagnostics: { label, nonce: raw.network_inferences.nonce ?? null },
      isSimulated: false,
    };
  }
}
