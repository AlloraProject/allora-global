"use client";

import { ShieldCheck, ShieldX } from "lucide-react";
import type { GuildDetailDto } from "@allora-global/shared/contracts";
import { Synthesis } from "@/components/three/Synthesis";
import { Badge, LiveTag, SimulatedTag } from "@/components/ui/badges";
import { HashText, KeyValue, ProbabilityMeter } from "@/components/ui/data";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { fixed, pct } from "@/lib/format";

export function PredictionPanel({ guild, threshold }: { guild: GuildDetailDto; threshold?: number }) {
  const inf = guild.inference;
  if (!inf) {
    return (
      <Panel>
        <PanelHeader eyebrow="Intelligence plane" title="Formation prediction" />
        <p className="text-sm text-fog-400">This candidate is waiting for its inference.</p>
      </Panel>
    );
  }
  const maxInf = Math.max(1e-9, ...inf.inferers.map((i) => i.weight));
  const maxFc = Math.max(1e-9, ...inf.forecasters.map((f) => f.weight));
  return (
    <Panel>
      <PanelHeader
        eyebrow="Intelligence plane"
        title="Formation prediction"
        description="Probability that every mandatory role reaches its minimum commitments before the deadline."
        actions={inf.isSimulated ? <SimulatedTag label="Simulated topic runtime" /> : <LiveTag label={inf.network} />}
      />
      <div className="grid gap-5 md:grid-cols-[1fr_1.1fr]">
        <div className="flex flex-col gap-4">
          <ProbabilityMeter
            value={inf.value}
            low={inf.confidenceInterval.find((c) => c.percentile === 2.28)?.value}
            high={inf.confidenceInterval.find((c) => c.percentile === 97.72)?.value}
            threshold={threshold}
          />
          <KeyValue
            items={[
              ["Naive network (no forecasters)", <span key="n" className="num">{pct(inf.naiveValue, 1)}</span>],
              ["Equal-weight ensemble", <span key="e" className="num">{pct(inf.equalValue, 1)}</span>],
              ["Context-aware pool (paper Eq. 5.8)", <span key="c" className="num">{pct(inf.contextPoolValue, 1)}</span>],
              ["Effective contributors", <span key="ef" className="num">{fixed(Number(inf.diagnostics.effectiveContributors), 2)}</span>],
              ["Epoch", <span key="ep" className="num">{inf.epoch}</span>],
            ]}
          />
          <div className="flex items-center gap-2 text-xs">
            {inf.signatureValid ? <ShieldCheck className="size-4 text-ok" /> : <ShieldX className="size-4 text-warn" />}
            <span className="text-fog-300">
              {inf.signatureValid === true
                ? "Record hash and Ed25519 runtime signature verified"
                : inf.signatureValid === null
                  ? "Network record (no runtime signature)"
                  : "Signature could not be verified"}
            </span>
          </div>
        </div>
        <div className="panel-muted relative aspect-square overflow-hidden p-0 md:aspect-auto md:min-h-72">
          <Synthesis
            inferers={inf.inferers.map((i) => ({ key: i.key, label: i.name, value: i.value, influence: i.weight / maxInf }))}
            forecasters={inf.forecasters.map((f) => ({ key: f.key, label: f.name, value: f.value, influence: f.weight / maxFc }))}
            combined={inf.value ?? 0}
            links={Object.fromEntries(inf.forecasters.map((f) => [f.key, f.infererWeights]))}
            format={(v) => pct(v, 0)}
          />
          <p className="pointer-events-none absolute bottom-2 left-3 right-3 text-[10px] text-fog-500">Inner ring: inferers (size = weight, height = disagreement). Outer: forecasters.</p>
        </div>
      </div>

      <details className="mt-5 rounded-[12px] border border-ink-750 p-4">
        <summary className="cursor-pointer text-sm text-fog-200">Workers, forecasters and the permitted context</summary>
        <div className="mt-4 grid gap-5 lg:grid-cols-2">
          <table className="w-full text-xs">
            <caption className="mb-2 text-left text-fog-400">Inference workers (Allora Eq. 9–11 weights)</caption>
            <thead className="text-fog-500">
              <tr>
                <th className="py-1 text-left font-normal">Worker</th>
                <th className="text-right font-normal">p</th>
                <th className="text-right font-normal">weight</th>
                <th className="text-right font-normal">regret</th>
              </tr>
            </thead>
            <tbody>
              {inf.inferers.map((i) => (
                <tr key={i.key} className="border-t border-ink-800">
                  <td className="py-1.5 text-fog-200">{i.name}</td>
                  <td className="num text-right">{pct(i.value, 1)}</td>
                  <td className="num text-right text-signal-300">{pct(i.weight, 1)}</td>
                  <td className="num text-right text-fog-400">{fixed(i.regret, 3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <table className="w-full text-xs">
            <caption className="mb-2 text-left text-fog-400">Forecasters: forecast-implied inferences (Eq. 3–8)</caption>
            <thead className="text-fog-500">
              <tr>
                <th className="py-1 text-left font-normal">Forecaster</th>
                <th className="text-right font-normal">implied p</th>
                <th className="text-right font-normal">weight</th>
              </tr>
            </thead>
            <tbody>
              {inf.forecasters.map((f) => (
                <tr key={f.key} className="border-t border-ink-800">
                  <td className="py-1.5 text-fog-200">{f.name}</td>
                  <td className="num text-right">{pct(f.value, 1)}</td>
                  <td className="num text-right text-pulse-300">{pct(f.weight, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-5">
          <p className="mb-2 text-xs text-fog-400">Permitted predictive context X_g (no notes, no exact location, no protected traits)</p>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(inf.featureSnapshot).map(([k, v]) => (
              <Badge key={k}>
                <span className="text-fog-400">{k}</span> <span className="num">{typeof v === "number" ? Number(v.toFixed(3)) : String(v)}</span>
              </Badge>
            ))}
          </div>
        </div>
        <div className="mt-4 grid gap-2 text-xs sm:grid-cols-2">
          <span className="flex items-center gap-2 text-fog-400">
            record <HashText value={inf.recordHash} label="record hash" />
          </span>
          <span className="flex items-center gap-2 text-fog-400">
            signer <HashText value={inf.signerKeyId} label="signer key" />
          </span>
        </div>
      </details>
    </Panel>
  );
}
