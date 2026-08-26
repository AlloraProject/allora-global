"use client";

import { CheckCircle2, Download, ExternalLink, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useBenchmark } from "@/lib/queries";
import { fixed, pct } from "@/lib/format";
import { BarList, ReliabilityChart } from "@/components/charts";
import { Badge } from "@/components/ui/badges";
import { ButtonLink } from "@/components/ui/button";
import { Chip } from "@/components/ui/form";
import { ErrorState, Notice, SkeletonList } from "@/components/ui/feedback";
import { PageHeader, Panel, PanelHeader } from "@/components/ui/panel";

const SERIES_COLORS: Record<string, string> = {
  context: "#6ff0d3",
  equal: "#ffbd61",
  organizer_rate: "#a092ff",
  best_worker: "#ff7d93",
  static: "#5ea9ff",
  prevalence: "#7c87a6",
};

export default function ResearchPage() {
  const bench = useBenchmark();
  const [series, setSeries] = useState<string[]>(["context", "equal", "organizer_rate"]);
  if (bench.isLoading) return <div className="mx-auto max-w-7xl px-4 py-10"><SkeletonList rows={4} /></div>;
  if (bench.error || !bench.data) return <div className="mx-auto max-w-7xl px-4 py-10"><ErrorState error={bench.error} /></div>;
  const b = bench.data;
  const label = (key: string) => b.methods.find((m) => m.key === key)?.label ?? key;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 md:px-6">
      <PageHeader
        eyebrow="Evidence · retrospective, non-preregistered"
        title="Does context-aware weighting predict turnout better?"
        description="The research paper tested the mechanism behind Allora Global on 4,418 real German-language Wikipedia meetups (2003–2020): predict whether a future meetup reaches a five-person quorum, using only information available a week before."
        actions={
          <ButtonLink href="/papers/Allora_Global_Research_Paper_v1.0.pdf" variant="secondary" icon={<Download className="size-4" />}>
            Research paper (PDF)
          </ButtonLink>
        }
      />

      <Notice title="How to read this">
        The context-aware ensemble had the lowest Brier score and log loss on the 2019–March 2020 evaluation block, but the improvement is modest and the multiplicity-adjusted test is not
        significant. This is preliminary, dataset-specific evidence consistent with context-dependent model skill. It does not show that Allora Global causes more groups to form.
      </Notice>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.25fr_1fr]">
        <Panel>
          <PanelHeader title="Out-of-time Brier score" description={`n = ${b.split.test} evaluation events (${pct(b.testPrevalence, 1)} reached quorum). Whiskers: 95% organizer-quarter cluster-bootstrap intervals (5,000 resamples).`} />
          <BarList
            data={b.methods.map((m) => ({ label: m.label, value: m.brier, ci: m.brierCi, highlight: m.key === "context" }))}
            min={0.15}
            max={0.29}
            format={(v) => fixed(v, 4)}
            lowerIsBetter
          />
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[560px] text-xs">
              <thead className="text-fog-500">
                <tr>
                  <th className="py-1 text-left font-normal">Method</th>
                  <th className="text-right font-normal">Log loss</th>
                  <th className="text-right font-normal">AUPRC</th>
                  <th className="text-right font-normal">AUROC</th>
                  <th className="text-right font-normal">ECE</th>
                  <th className="text-right font-normal">Top-20% yield</th>
                </tr>
              </thead>
              <tbody>
                {b.methods.map((m) => (
                  <tr key={m.key} className={`border-t border-ink-800 ${m.key === "context" ? "text-signal-200" : ""}`}>
                    <td className="py-1.5">{m.label}</td>
                    <td className="num text-right">{fixed(m.logLoss, 4)}</td>
                    <td className="num text-right">{fixed(m.auprc, 4)}</td>
                    <td className="num text-right">{fixed(m.auroc, 4)}</td>
                    <td className="num text-right">{fixed(m.ece, 4)}</td>
                    <td className="num text-right">{m.top20Yield === null ? "–" : pct(m.top20Yield, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="Calibration" description="Equal-frequency reliability curves recomputed from the published test predictions." />
          <div className="mb-3 flex flex-wrap gap-1.5">
            {b.methods.map((m) => (
              <Chip key={m.key} selected={series.includes(m.key)} onClick={() => setSeries((s) => (s.includes(m.key) ? s.filter((x) => x !== m.key) : [...s, m.key]))}>
                {m.label}
              </Chip>
            ))}
          </div>
          <ReliabilityChart series={series.map((key) => ({ label: label(key), color: SERIES_COLORS[key] ?? "#e9edf7", points: b.calibration[key] ?? [] }))} />
        </Panel>
      </div>

      <Panel className="mt-5">
        <PanelHeader title="The three reported comparisons" description="Negative differences favour context-aware weighting. Holm adjustment covers the three tests." />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-xs text-fog-500">
              <tr>
                <th className="py-1.5 text-left font-normal">Context-aware vs.</th>
                <th className="text-right font-normal">Brier difference</th>
                <th className="text-right font-normal">Bootstrap 95% CI</th>
                <th className="text-right font-normal">Relative skill</th>
                <th className="text-right font-normal">Raw p</th>
                <th className="text-right font-normal">Holm p</th>
              </tr>
            </thead>
            <tbody>
              {b.comparisons.map((c) => {
                const excludesZero = c.ci[1] < 0;
                return (
                  <tr key={c.comparator} className="border-t border-ink-800">
                    <td className="py-2 text-fog-100">{c.comparator}</td>
                    <td className="num text-right">{fixed(c.difference, 4)}</td>
                    <td className="num text-right">
                      [{fixed(c.ci[0], 4)}, {fixed(c.ci[1], 4)}] {excludesZero ? <Badge tone="signal">excludes 0</Badge> : <Badge>crosses 0</Badge>}
                    </td>
                    <td className="num text-right">{pct(c.relativeSkill, 2)}</td>
                    <td className="num text-right">{fixed(c.p, 3)}</td>
                    <td className="num text-right">{fixed(c.pHolm, 3)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Panel>
          <PanelHeader
            title="Context-dependent weights"
            description={`Mean event-specific weight ± one standard deviation. Mean effective worker count ${fixed(b.effectiveWorkers.mean, 2)} (2.5–97.5%: ${fixed(b.effectiveWorkers.p025, 2)}–${fixed(b.effectiveWorkers.p975, 2)}).`}
          />
          <ul className="flex flex-col gap-2.5">
            {b.workers.map((w) => (
              <li key={w.name} className="grid grid-cols-[minmax(0,11rem)_1fr_5.5rem] items-center gap-3 text-xs">
                <span className="truncate text-fog-200">{w.name}</span>
                <div className="relative h-3 rounded-full bg-ink-800">
                  <div className="absolute inset-y-0 left-0 rounded-full bg-signal-500" style={{ width: `${(w.meanWeight / 0.45) * 100}%` }} />
                  <div className="absolute top-1/2 h-px -translate-y-1/2 bg-fog-100" style={{ left: `${(Math.max(0, w.meanWeight - w.weightSd) / 0.45) * 100}%`, width: `${((2 * w.weightSd) / 0.45) * 100}%` }} />
                  <div className="absolute inset-y-[-3px] w-px bg-ember-400" style={{ left: `${(1 / 6 / 0.45) * 100}%` }} title="Uniform weight 1/6" />
                </div>
                <span className="num text-right text-fog-300">
                  {fixed(w.meanWeight, 3)} <span className="text-fog-500">({fixed(w.routerBrier, 3)})</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] text-fog-500">Amber tick: uniform weight 1/6. Parentheses: router-block Brier. Variation across events is the mechanism under study, not estimation error.</p>
        </Panel>

        <Panel>
          <PanelHeader title="Subgroups (exploratory)" description="Point estimates only; sparse-geography and cold-organizer cells are small and have no intervals." />
          <table className="w-full text-xs">
            <thead className="text-fog-500">
              <tr>
                <th className="py-1 text-left font-normal">Subgroup</th>
                <th className="text-right font-normal">n</th>
                <th className="text-right font-normal">Organizer rate</th>
                <th className="text-right font-normal">Equal</th>
                <th className="text-right font-normal">Static</th>
                <th className="text-right font-normal">Context</th>
              </tr>
            </thead>
            <tbody>
              {b.subgroups.map((s) => {
                const ctx = s.values.context ?? NaN;
                const better = ctx < (s.values.equal ?? Infinity);
                return (
                  <tr key={s.subgroup} className="border-t border-ink-800">
                    <td className="py-1.5 text-fog-200">{s.subgroup}</td>
                    <td className="num text-right text-fog-400">{s.n}</td>
                    <td className="num text-right">{fixed(s.values.organizer_rate, 4)}</td>
                    <td className="num text-right">{fixed(s.values.equal, 4)}</td>
                    <td className="num text-right">{fixed(s.values.static, 4)}</td>
                    <td className={`num text-right ${better ? "text-signal-300" : "text-warn"}`}>{fixed(ctx, 4)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-3 text-[11px] text-fog-500">
            Context weighting was worse for sparse geography (33 events). That is why Allora Global keeps a diversity floor, shrinkage, and safe exploration for sparse contexts.
          </p>
        </Panel>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Panel>
          <PanelHeader title="Quorum thresholds" />
          <table className="w-full text-xs">
            <thead className="text-fog-500">
              <tr>
                <th className="py-1 text-left font-normal">Threshold</th>
                <th className="text-right font-normal">Positive</th>
                <th className="text-right font-normal">Equal</th>
                <th className="text-right font-normal">Context</th>
              </tr>
            </thead>
            <tbody>
              {b.thresholds.map((t) => (
                <tr key={t.threshold} className="border-t border-ink-800">
                  <td className="py-1.5">≥ {t.threshold}</td>
                  <td className="num text-right text-fog-400">
                    {t.positives}/{t.total}
                  </td>
                  <td className="num text-right">{fixed(t.equal, 4)}</td>
                  <td className="num text-right text-signal-300">{fixed(t.context, 4)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <Panel>
          <PanelHeader title="Rolling origin" />
          <table className="w-full text-xs">
            <thead className="text-fog-500">
              <tr>
                <th className="py-1 text-left font-normal">Test year</th>
                <th className="text-right font-normal">n</th>
                <th className="text-right font-normal">Context − equal</th>
              </tr>
            </thead>
            <tbody>
              {b.rollingOrigin.map((r) => (
                <tr key={r.testYear} className="border-t border-ink-800">
                  <td className="py-1.5">{r.testYear}</td>
                  <td className="num text-right text-fog-400">{r.n}</td>
                  <td className="num text-right text-signal-300">{fixed(r.difference, 4)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-fog-500">Overlapping folds; directional stability, not independent replication.</p>
        </Panel>
        <Panel>
          <PanelHeader title="Worker cloning stress test" />
          <ul className="flex flex-col gap-1.5 text-xs">
            {b.cloneSensitivity.map((c) => (
              <li key={c.clones} className="flex justify-between">
                <span className="text-fog-300">best worker × {c.clones + 1}</span>
                <span className="num text-warn">+{fixed(c.difference, 4)} Brier</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-fog-500">The linear pool is not clone-resistant; production topics need similarity clustering and capped influence.</p>
        </Panel>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Panel>
          <PanelHeader title="What was and was not measured" />
          <p className="text-sm text-fog-300">
            <span className="text-fog-100">Observed:</span> {b.scope.observed}
          </p>
          <p className="mt-2 text-sm text-fog-300">
            <span className="text-fog-100">Not observed:</span> {b.scope.notObserved}
          </p>
        </Panel>
        <Panel>
          <PanelHeader title="Provenance" description={b.provenance.source} />
          <ul className="flex flex-col gap-2 text-xs">
            {b.provenance.files.map((f) => (
              <li key={f.path} className="flex items-start gap-2">
                {f.verified ? (
                  <CheckCircle2 role="img" aria-label="Hash verified" className="mt-0.5 size-3.5 shrink-0 text-ok" />
                ) : (
                  <TriangleAlert role="img" aria-label="Hash mismatch" className="mt-0.5 size-3.5 shrink-0 text-bad" />
                )}
                <span className="min-w-0">
                  <span className="text-fog-200">{f.path}</span>
                  <span className="num block break-all text-fog-500">{f.sha256}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] text-fog-500">
            Each file’s SHA-256 is checked against the paper’s artifact manifest when the API loads it. Dataset:{" "}
            <a href={b.datasetDoi} target="_blank" rel="noreferrer" className="link inline-flex items-center gap-1">
              OSF EHA4R <ExternalLink className="size-3" />
            </a>{" "}
            ({b.datasetLicense}). Seed {b.seed}; truth lag {b.truthLagDays} days.
          </p>
        </Panel>
      </div>
    </div>
  );
}
