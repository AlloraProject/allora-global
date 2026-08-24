"use client";

import { ExternalLink, RefreshCw } from "lucide-react";
import { useState } from "react";
import { useConfig, useNetworkInference, useNetworkStatus } from "@/lib/queries";
import { fixed, relative, shortAddress } from "@/lib/format";
import { Synthesis } from "@/components/three/Synthesis";
import { BarList } from "@/components/charts";
import { LiveTag } from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { KeyValue, Stat } from "@/components/ui/data";
import { ErrorState, Notice, Skeleton } from "@/components/ui/feedback";
import { PageHeader, Panel, PanelHeader } from "@/components/ui/panel";

export default function NetworkPage() {
  const config = useConfig();
  const status = useNetworkStatus();
  const [topicId, setTopicId] = useState<number | null>(null);
  const inference = useNetworkInference(topicId);
  const data = inference.data;
  const fmt = (v: number) => (Math.abs(v) >= 1000 ? v.toLocaleString(undefined, { maximumFractionDigits: 2 }) : v.toPrecision(5));
  const maxDelta = Math.max(1e-12, ...(data?.oneOutInferers.map((o) => Math.abs(o.delta)) ?? [0]));
  const influence = new Map(data?.oneOutInferers.map((o) => [o.address, Math.abs(o.delta) / maxDelta]) ?? []);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 md:px-6">
      <PageHeader
        eyebrow="Live, read-only"
        title="The Allora Network, right now"
        description="These values come directly from the chain's public REST API. When it is unreachable, this page says so rather than showing stand-in numbers."
        actions={
          <Button variant="secondary" size="sm" onClick={() => Promise.all([status.refetch(), inference.refetch()])} icon={<RefreshCw className="size-3.5" />}>
            Refresh
          </Button>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_2fr]">
        <Panel>
          <PanelHeader title="Chain status" actions={status.data?.reachable ? <LiveTag /> : null} />
          {status.isLoading && <Skeleton className="h-32" />}
          {status.data && !status.data.reachable && <Notice tone="warn" title="Unreachable">{status.data.error}</Notice>}
          {status.data?.reachable && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-4">
                <Stat label="Latest block" value={status.data.latestBlockHeight?.toLocaleString()} />
                <Stat label="Round trip" value={`${status.data.latencyMs} ms`} />
              </div>
              <KeyValue
                items={[
                  ["Chain ID", <span key="c" className="num">{status.data.chainId}</span>],
                  ["Block time", status.data.latestBlockTime ? relative(status.data.latestBlockTime) : "–"],
                  ["REST endpoint", <span key="r" className="num break-all text-xs">{status.data.restUrl}</span>],
                ]}
              />
            </div>
          )}
          <div className="mt-5 flex flex-col gap-2 border-t border-ink-800 pt-4 text-sm">
            <p className="eyebrow">Official resources</p>
            {[
              ["Network endpoints and versions", config.data?.links.networks],
              ["Allora documentation", config.data?.links.docs],
              ["Block explorer", config.data?.links.explorer],
              ["Developer portal (API keys)", config.data?.links.developerPortal],
              ["Testnet faucet", config.data?.links.faucet],
            ].map(([label, href]) =>
              href ? (
                <a key={label} href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-fog-300 hover:text-fog-50">
                  {label} <ExternalLink className="size-3" />
                </a>
              ) : null,
            )}
          </div>
        </Panel>

        <Panel>
          <PanelHeader
            title={data?.topic ? `Topic ${data.topic.id}: ${data.topic.metadata}` : "Live topic synthesis"}
            description="Inferers (inner ring) and forecast-implied inferences (outer ring) combined into the network inference. Weights are not published in this endpoint, so size shows each inferer's measured influence: how far the network value moves when it is withheld."
            actions={
              <label className="flex items-center gap-2 text-xs text-fog-400">
                Topic
                <input
                  type="number"
                  min={1}
                  className="field w-20 py-1"
                  defaultValue={config.data?.showcaseTopic.id ?? 69}
                  onBlur={(e) => setTopicId(Number(e.target.value) || null)}
                  onKeyDown={(e) => e.key === "Enter" && setTopicId(Number((e.target as HTMLInputElement).value) || null)}
                />
              </label>
            }
          />
          {inference.isLoading && <Skeleton className="h-72" />}
          {inference.error && <ErrorState error={inference.error} />}
          {data?.error && <Notice tone="warn" title="Could not read this topic">{data.error}</Notice>}
          {data && !data.error && data.combined !== null && (
            <div className="grid gap-5 md:grid-cols-[1.2fr_1fr]">
              <div className="panel-muted relative aspect-square overflow-hidden p-0">
                <Synthesis
                  inferers={data.inferers.map((i) => ({ key: i.address, label: shortAddress(i.address), value: i.value, influence: influence.get(i.address) ?? 0.1 }))}
                  forecasters={data.forecasters.map((f) => ({ key: f.address, label: shortAddress(f.address), value: f.value, influence: 0.5 }))}
                  combined={data.combined}
                  format={fmt}
                />
              </div>
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-2 gap-4">
                  <Stat label="Network inference" value={fmt(data.combined)} tone="signal" />
                  <Stat label="Naive (no forecasters)" value={data.naive !== null ? fmt(data.naive) : "–"} />
                  <Stat label="Inferers / forecasters" value={`${data.inferers.length} / ${data.forecasters.length}`} />
                  <Stat label="Inference block" value={data.blockHeight?.toLocaleString() ?? "–"} />
                </div>
                {data.topic && (
                  <KeyValue
                    items={[
                      ["Loss", data.topic.lossMethod],
                      ["Epoch length", `${data.topic.epochLength} blocks`],
                      ["Ground-truth lag", `${data.topic.groundTruthLag} blocks`],
                      ["p_norm / c_norm", `${data.topic.pNorm} / ${data.topic.cNorm}`],
                      ["α regret / ε", `${data.topic.alphaRegret} / ${data.topic.epsilon}`],
                    ]}
                  />
                )}
                <p className="text-[11px] text-fog-500">
                  Fetched {relative(data.fetchedAt)} from <span className="num break-all">{data.sourceUrl}</span>
                </p>
              </div>
            </div>
          )}
          {data && data.oneOutInferers.length > 0 && (
            <div className="mt-5">
              <BarList
                data={data.oneOutInferers
                  .slice()
                  .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
                  .map((o) => ({ label: shortAddress(o.address, 10, 4), value: Math.abs(o.delta) }))}
                min={0}
                format={(v) => fixed(v, v >= 1 ? 2 : 6)}
                caption="Influence = |network inference − one-out inference| for each inferer (Allora whitepaper §3.1, secondary inferences)."
              />
            </div>
          )}
        </Panel>
      </div>

      <Panel className="mt-5">
        <PanelHeader title="How Allora Global connects to a live topic" />
        <div className="grid gap-4 text-sm text-fog-300 md:grid-cols-3">
          <p>
            <span className="text-fog-100">Formation topic.</span> A multi-output topic (allora-chain v0.17 labelled outputs) where each epoch evaluates a batch of candidates. A candidate’s label is{" "}
            <code className="num text-xs">g-&lt;first 16 hex of its content hash&gt;</code>, and workers read the candidate registry to predict formation.
          </p>
          <p>
            <span className="text-fog-100">Reading inferences.</span> The API reads <code className="num text-xs">latest_network_inferences</code> for that topic and maps each label back to its
            candidate. Until workers submit, the record stays <em>pending</em> and the policy takes no decision.
          </p>
          <p>
            <span className="text-fog-100">Paying for inference.</span> Inference fees use the chain’s <code className="num text-xs">FundTopic</code> message, signed in your wallet. In this
            deployment the formation topic runs on the simulated runtime because no Allora Global topic exists on-chain yet.
          </p>
        </div>
      </Panel>
    </div>
  );
}
