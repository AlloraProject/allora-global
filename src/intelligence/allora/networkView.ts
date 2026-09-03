/**
 * Live Allora network data for the network page. Values come straight from the chain's public REST
 * API; when it is unreachable the response says so instead of substituting data. The LCD bundle does
 * not include synthesis weights, so each inferer's influence is shown as combined − one-out value.
 */
import type { NetworkInferenceDto, NetworkStatusDto } from "@allora-global/shared/contracts";
import { alloraNetwork } from "../../platform/config";
import type { AppDeps } from "../../platform/context";
import { AlloraRestClient, mapBundle } from "./client";

export async function networkStatus(deps: AppDeps, network?: "testnet" | "mainnet"): Promise<NetworkStatusDto> {
  const client =
    network && network !== deps.showcase.network.network
      ? new AlloraRestClient(alloraNetwork(deps.config, network), deps.config.ALLORA_EMISSIONS_API_VERSION, deps.config.ALLORA_HTTP_TIMEOUT_MS)
      : deps.showcase;
  const checkedAt = deps.clock.now().toISOString();
  try {
    const block = await client.latestBlock();
    return {
      network: client.network.network,
      chainId: block.chainId,
      reachable: true,
      latestBlockHeight: block.height,
      latestBlockTime: block.time,
      latencyMs: block.latencyMs,
      checkedAt,
      error: null,
      restUrl: client.network.restUrl,
    };
  } catch (error) {
    return {
      network: client.network.network,
      chainId: client.network.chainId,
      reachable: false,
      latestBlockHeight: null,
      latestBlockTime: null,
      latencyMs: null,
      checkedAt,
      error: (error as Error).message,
      restUrl: client.network.restUrl,
    };
  }
}

export async function networkInference(deps: AppDeps, topicId: number): Promise<NetworkInferenceDto> {
  const client = deps.showcase;
  const fetchedAt = deps.clock.now().toISOString();
  const sourceUrl = `${client.network.restUrl.replace(/\/$/, "")}/emissions/${deps.config.ALLORA_EMISSIONS_API_VERSION}/latest_network_inferences/${topicId}`;
  const empty: NetworkInferenceDto = {
    network: client.network.network,
    chainId: client.network.chainId,
    topic: null,
    label: "y",
    blockHeight: null,
    combined: null,
    naive: null,
    inferers: [],
    forecasters: [],
    oneOutInferers: [],
    confidenceInterval: [],
    fetchedAt,
    sourceUrl,
    error: null,
  };
  try {
    const [topic, raw] = await Promise.all([client.topic(topicId), client.latestNetworkInferences(topicId)]);
    const bundle = mapBundle(raw, "y");
    return {
      ...empty,
      topic,
      blockHeight: bundle.blockHeight,
      combined: bundle.combined,
      naive: bundle.naive,
      inferers: bundle.inferers,
      forecasters: bundle.forecasters,
      oneOutInferers: bundle.oneOutInferers.map((o) => ({
        address: o.address,
        value: o.value,
        delta: bundle.combined === null ? 0 : bundle.combined - o.value,
      })),
    };
  } catch (error) {
    return { ...empty, error: (error as Error).message };
  }
}
