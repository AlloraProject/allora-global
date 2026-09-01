import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CandidateRef } from "../runtime";
import type { AlloraRestClient, RawNetworkInferences } from "./client";
import { AlloraNetworkProvider, candidateLabel } from "./provider";

const CANDIDATE: CandidateRef = {
  id: "candidate-1",
  contentHash: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  nonce: "n-1",
  isSimulated: false,
  label: "Five-a-side pickup match",
};
const LABEL = "g-0123456789abcdef";
const OTHER = "g-ffffffffffffffff";

function provider(raw: RawNetworkInferences): AlloraNetworkProvider {
  const client = { network: { chainId: "allora-testnet-1" }, latestNetworkInferences: async () => raw } as unknown as AlloraRestClient;
  return new AlloraNetworkProvider(client, 4242);
}

const evaluate = (raw: RawNetworkInferences) => provider(raw).evaluate(undefined as never, undefined as never, CANDIDATE, undefined as never);

describe("live formation-topic provider", () => {
  it("labels a candidate with the first 16 hex characters of its content hash", () => {
    assert.equal(candidateLabel(CANDIDATE), LABEL);
  });

  it("stays pending while the network has no value for the candidate's label", async () => {
    const output = await evaluate({
      network_inferences: { topic_id: "4242", combined_value: [{ label_name: OTHER, value: "0.9" }], naive_value: [{ label_name: OTHER, value: "0.8" }] },
      inference_block_height: "1200",
    });
    assert.equal(output.status, "pending_network");
    assert.equal(output.value, null);
    assert.equal(output.alloraBlockHeight, 1200);
    assert.equal(output.isSimulated, false);
    assert.match(String(output.diagnostics.reason), new RegExp(LABEL));
  });

  it("stays pending when the label's combined value is not a number", async () => {
    const output = await evaluate({
      network_inferences: { topic_id: "4242", combined_value: [{ label_name: LABEL, value: "NaN" }], naive_value: [] },
    });
    assert.equal(output.status, "pending_network");
  });

  it("reads only this candidate's label from a multi-output bundle and keeps probabilities in [0, 1]", async () => {
    const output = await evaluate({
      network_inferences: {
        topic_id: "4242",
        nonce: "77",
        combined_value: [
          { label_name: OTHER, value: "0.10" },
          { label_name: LABEL, value: "0.62" },
        ],
        naive_value: [{ label_name: LABEL, value: "0.58" }],
        inferer_values: [
          { worker: "allo1inferera", values: [{ label_name: LABEL, value: "0.70" }, { label_name: OTHER, value: "0.05" }] },
          { worker: "allo1infererb", values: [{ label_name: LABEL, value: "1.30" }] },
        ],
        forecaster_values: [{ worker: "allo1forecaster", values: [{ label_name: LABEL, value: "0.60" }] }],
        one_out_inferer_values: [{ withheld_inferer: "allo1inferera", combined_inference: [{ label_name: LABEL, value: "0.55" }] }],
      },
      inference_block_height: "1300",
    });
    assert.equal(output.status, "complete");
    assert.equal(output.provider, "allora_network");
    assert.equal(output.isSimulated, false);
    assert.equal(output.value, 0.62);
    assert.equal(output.naiveValue, 0.58);
    assert.deepEqual(
      output.inferers.map((i) => [i.key, i.value]),
      [
        ["allo1inferera", 0.7],
        ["allo1infererb", 1],
      ],
    );
    assert.equal(output.equalValue, 0.85);
    assert.deepEqual(output.secondary.oneOutInferers, { allo1inferera: 0.55 });
    assert.equal(output.diagnostics.label, LABEL);
    assert.equal(output.alloraBlockHeight, 1300);
  });
});
