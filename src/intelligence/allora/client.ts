/**
 * Read-only client for the Allora chain's public Cosmos LCD (REST) API. Endpoint shapes were
 * verified against allora-testnet-1 running allora-chain v0.17.0 (emissions/v10), where network
 * inferences are returned as labelled bundles.
 */
import type { AlloraNetworkConfig } from "../../platform/config";
import { errors } from "../../platform/errors";

interface LabeledValue {
  label_id?: number;
  label_name: string;
  value: string;
}
type LabeledField = LabeledValue | LabeledValue[] | undefined;

export interface RawNetworkInferences {
  network_inferences: {
    topic_id: string;
    nonce?: string;
    combined_value: LabeledField;
    naive_value: LabeledField;
    inferer_values?: Array<{ worker: string; values: LabeledField }>;
    forecaster_values?: Array<{ worker: string; values: LabeledField }>;
    one_out_inferer_values?: Array<{ withheld_inferer: string; combined_inference: LabeledField }>;
    one_out_forecaster_values?: Array<{ withheld_forecaster: string; combined_inference: LabeledField }>;
    one_in_forecaster_values?: Array<{ forecaster: string; naive_inference: LabeledField }>;
  };
  inference_block_height?: string;
}

export interface TopicInfo {
  id: number;
  metadata: string;
  lossMethod: string;
  epochLength: number;
  groundTruthLag: number;
  pNorm: number;
  alphaRegret: number;
  epsilon: number;
  cNorm: number;
  topicType: string;
}

export interface TxLookup {
  height: number;
  code: number;
  rawLog: string;
  memo: string;
  messages: Array<Record<string, unknown>>;
  timestamp: string;
}

function toArray(field: LabeledField): LabeledValue[] {
  if (!field) return [];
  return Array.isArray(field) ? field : [field];
}

/** Pick a label's value from a labelled field; single-output topics use the canonical label `y`. */
export function labelValue(field: LabeledField, label: string): number | null {
  const entry = toArray(field).find((v) => v.label_name === label) ?? (label === "y" ? toArray(field)[0] : undefined);
  if (!entry) return null;
  const n = Number(entry.value);
  return Number.isFinite(n) ? n : null;
}

export function labelsIn(field: LabeledField): string[] {
  return toArray(field).map((v) => v.label_name);
}

export interface MappedBundle {
  topicId: number;
  blockHeight: number | null;
  combined: number | null;
  naive: number | null;
  inferers: Array<{ address: string; value: number }>;
  forecasters: Array<{ address: string; value: number }>;
  oneOutInferers: Array<{ address: string; value: number }>;
  oneOutForecasters: Array<{ address: string; value: number }>;
  oneInForecasters: Array<{ address: string; value: number }>;
}

/** Project one label of a network-inference bundle into plain numbers. */
export function mapBundle(raw: RawNetworkInferences, label: string): MappedBundle {
  const ni = raw.network_inferences;
  const pick = <T>(rows: T[] | undefined, address: (r: T) => string, field: (r: T) => LabeledField) =>
    (rows ?? [])
      .map((r) => ({ address: address(r), value: labelValue(field(r), label) }))
      .filter((r): r is { address: string; value: number } => r.value !== null);
  return {
    topicId: Number(ni.topic_id),
    blockHeight: raw.inference_block_height ? Number(raw.inference_block_height) : null,
    combined: labelValue(ni.combined_value, label),
    naive: labelValue(ni.naive_value, label),
    inferers: pick(ni.inferer_values, (r) => r.worker, (r) => r.values),
    forecasters: pick(ni.forecaster_values, (r) => r.worker, (r) => r.values),
    oneOutInferers: pick(ni.one_out_inferer_values, (r) => r.withheld_inferer, (r) => r.combined_inference),
    oneOutForecasters: pick(ni.one_out_forecaster_values, (r) => r.withheld_forecaster, (r) => r.combined_inference),
    oneInForecasters: pick(ni.one_in_forecaster_values, (r) => r.forecaster, (r) => r.naive_inference),
  };
}

interface CacheEntry {
  expires: number;
  value: unknown;
}

export class AlloraRestClient {
  private readonly cache = new Map<string, CacheEntry>();

  constructor(
    readonly network: AlloraNetworkConfig,
    private readonly emissionsVersion: string,
    private readonly timeoutMs: number,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async get<T>(path: string, ttlMs = 0): Promise<T> {
    const key = path;
    const hit = this.cache.get(key);
    if (hit && hit.expires > Date.now()) return hit.value as T;
    const url = `${this.network.restUrl.replace(/\/$/, "")}${path}`;
    let response: Response;
    try {
      response = await this.fetchImpl(url, { signal: AbortSignal.timeout(this.timeoutMs), headers: { accept: "application/json" } });
    } catch (error) {
      throw errors.upstream("Allora REST", (error as Error).name === "TimeoutError" ? "request timed out" : (error as Error).message);
    }
    if (response.status === 404) throw errors.notFound(`Allora resource ${path}`);
    if (!response.ok) throw errors.upstream("Allora REST", `HTTP ${response.status}`);
    const value = (await response.json()) as T;
    if (ttlMs > 0) this.cache.set(key, { expires: Date.now() + ttlMs, value });
    return value;
  }

  async latestBlock(): Promise<{ height: number; time: string; chainId: string; latencyMs: number }> {
    const started = Date.now();
    const body = await this.get<{ block: { header: { height: string; time: string; chain_id: string } } }>(
      "/cosmos/base/tendermint/v1beta1/blocks/latest",
      5_000,
    );
    return {
      height: Number(body.block.header.height),
      time: body.block.header.time,
      chainId: body.block.header.chain_id,
      latencyMs: Date.now() - started,
    };
  }

  async topic(topicId: number): Promise<TopicInfo> {
    const body = await this.get<{ topic: Record<string, string> }>(`/emissions/${this.emissionsVersion}/topics/${topicId}`, 60_000);
    const t = body.topic;
    return {
      id: Number(t.id),
      metadata: String(t.metadata ?? ""),
      lossMethod: String(t.loss_method ?? ""),
      epochLength: Number(t.epoch_length),
      groundTruthLag: Number(t.ground_truth_lag),
      pNorm: Number(t.p_norm),
      alphaRegret: Number(t.alpha_regret),
      epsilon: Number(t.epsilon),
      cNorm: Number(t.c_norm),
      topicType: String(t.topic_type ?? ""),
    };
  }

  async latestNetworkInferences(topicId: number): Promise<RawNetworkInferences> {
    return this.get<RawNetworkInferences>(`/emissions/${this.emissionsVersion}/latest_network_inferences/${topicId}`, 20_000);
  }

  async balance(address: string, denom = "uallo"): Promise<string> {
    const body = await this.get<{ balance?: { amount?: string } }>(
      `/cosmos/bank/v1beta1/balances/${encodeURIComponent(address)}/by_denom?denom=${encodeURIComponent(denom)}`,
    );
    return body.balance?.amount ?? "0";
  }

  /** Look up a transaction by hash; null while it is not yet indexed. */
  async tx(hash: string): Promise<TxLookup | null> {
    try {
      const body = await this.get<{
        tx: { body: { messages: Array<Record<string, unknown>>; memo: string } };
        tx_response: { height: string; code: number; raw_log: string; timestamp: string };
      }>(`/cosmos/tx/v1beta1/txs/${hash.toUpperCase()}`);
      return {
        height: Number(body.tx_response.height),
        code: body.tx_response.code,
        rawLog: body.tx_response.raw_log,
        memo: body.tx.body.memo,
        messages: body.tx.body.messages,
        timestamp: body.tx_response.timestamp,
      };
    } catch (error) {
      if ((error as { code?: string }).code === "NOT_FOUND") return null;
      throw error;
    }
  }

  /** Decode signed transaction bytes with the chain's own codec (used to verify message encoding). */
  async decodeTx(txBytesBase64: string): Promise<{ tx: { body: { messages: Array<Record<string, unknown>>; memo: string } } }> {
    const url = `${this.network.restUrl.replace(/\/$/, "")}/cosmos/tx/v1beta1/decode`;
    const response = await this.fetchImpl(url, {
      method: "POST",
      signal: AbortSignal.timeout(this.timeoutMs),
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tx_bytes: txBytesBase64 }),
    });
    if (!response.ok) throw errors.upstream("Allora REST", `decode HTTP ${response.status}: ${await response.text()}`);
    return (await response.json()) as { tx: { body: { messages: Array<Record<string, unknown>>; memo: string } } };
  }
}
