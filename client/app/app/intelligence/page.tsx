"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronDown, FlaskConical, Layers, Scale, Target } from "lucide-react";
import { useState } from "react";
import type { SimulationLabResultDto } from "@allora-global/shared/contracts";
import { FORECAST_WORKERS, SCENES } from "@allora-global/shared/social";
import { api, errorMessage } from "@/lib/api";
import { fixed, pct } from "@/lib/format";
import { useConfig, useTopic } from "@/lib/queries";
import { usePublicStats } from "@/lib/social";
import { BarList, ReliabilityChart } from "@/components/charts";
import { Badge, LiveTag, SimulatedTag } from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { HashText, KeyValue, Stat } from "@/components/ui/data";
import { ErrorState, Notice, SkeletonList } from "@/components/ui/feedback";
import { PageHeader, Panel, PanelHeader } from "@/components/ui/panel";
import { Tabs } from "@/components/ui/tabs";

type Scope = "all" | "participant" | "simulated";

const STEPS = [
  { icon: Layers, title: "Several models look at every plan", text: `${FORECAST_WORKERS.map((worker) => worker.label).join(", ")}. Each gives its own chance.` },
  { icon: Scale, title: "Track record sets the weights", text: "Models that called past plans well get more say. Ones that missed get less. Nobody hand-tunes it." },
  { icon: CheckCircle2, title: "Reality keeps score", text: "When RSVPs close, every forecast and every member's call is scored against what actually happened." },
  { icon: Target, title: "You can beat it", text: "If you know something the models don't, your calls earn Foresight and a spot on the leaderboard." },
];

export default function IntelligencePage() {
  const stats = usePublicStats();
  const s = stats.data;
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        image={SCENES.city}
        eyebrow="Built on Allora"
        title={<>How the <span className="text-gradient">odds</span> are made</>}
        description="Every plan's chance of happening comes from several small models, weighted by how well each has called real plans before. It's the idea at the heart of the Allora Network: trust is earned by being right."
      />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {STEPS.map((step, index) => (
          <div key={step.title} className="card flex flex-col gap-3 p-5">
            <span className="grid size-11 place-items-center rounded-[14px] bg-gradient-to-br from-sky-500/30 to-signal-400/20 text-signal-200">
              <step.icon className="size-5" />
            </span>
            <p className="font-display text-lg font-semibold text-fog-50">
              {index + 1}. {step.title}
            </p>
            <p className="text-sm leading-relaxed text-fog-300">{step.text}</p>
          </div>
        ))}
      </div>
      <section className="card grid gap-6 p-6 md:grid-cols-4">
        <div className="md:col-span-1">
          <p className="font-display text-xl font-semibold text-fog-50">On the platform so far</p>
          <p className="mt-1 text-sm text-fog-400">Live numbers, updated as plans settle.</p>
        </div>
        <Stat label="Plans that happened" value={s ? s.happenedMeetups : "…"} />
        <Stat label="Calls made" value={s ? s.callsMade : "…"} />
        <Stat label="Plans that reached their minimum" value={s?.happenedRate != null ? pct(s.happenedRate) : "–"} tone="signal" />
      </section>
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="card p-6">
          <p className="font-display text-xl font-semibold text-fog-50">Why a chance, not a promise</p>
          <p className="mt-2 text-fog-300">
            Plans fall through because people wait to see who else is coming. Showing a live, honest chance breaks that loop: you can see a plan is one person away and be that person, or skip the ones that won&apos;t fill.
          </p>
        </div>
        <div className="card p-6">
          <p className="font-display text-xl font-semibold text-fog-50">AI matching works the same way</p>
          <p className="mt-2 text-fog-300">
            When you ask for a match, the network composes small groups from people whose asks fit, then a forecasting topic in the Allora style estimates which groups will actually come together. Only good bets become invites.
          </p>
        </div>
      </section>
      <details className="group card p-6">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-display text-lg font-semibold text-fog-100">
          For the curious: the matching topic&apos;s numbers
          <ChevronDown className="size-5 text-fog-400 transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-6">
          <TopicDetails />
        </div>
      </details>
    </div>
  );
}

function TopicDetails() {
  const [scope, setScope] = useState<Scope>("all");
  const topic = useTopic(scope);
  const config = useConfig();
  const queryClient = useQueryClient();
  const [epochs, setEpochs] = useState(40);
  const lab = useMutation({
    mutationFn: () => api<SimulationLabResultDto>("/api/simulation/lab", { method: "POST", body: { epochs } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["topic"] }),
  });

  if (topic.isLoading) return <SkeletonList rows={4} />;
  if (topic.error || !topic.data) return <ErrorState error={topic.error} onRetry={() => topic.refetch()} />;
  const t = topic.data;
  const scored = t.scoreboard.methods.filter((m) => m.n > 0 && m.brier !== null);
  const headline = t.scoreboard.methods.slice(0, 4);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-fog-50">{t.name}</p>
          <p className="text-sm text-fog-400">{t.target}</p>
        </div>
        {t.provider.kind === "simulated" ? <SimulatedTag label="Simulated topic runtime" /> : <LiveTag label={`Allora topic ${t.provider.alloraTopicId}`} />}
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_1.2fr]">
        <Panel>
          <PanelHeader title="Topic specification" description="Fixed before any submission; predictions and scores keep this version (paper Assumption 3.2)." />
          <KeyValue
            items={[
              ["Unit", t.unit],
              ["Loss", t.loss],
              ["Truth lag", t.truthLagRule],
              ["Evidence", t.evidenceRule],
              ["Decision use", t.decisionUse],
              [
                "Synthesis",
                <span key="s" className="num text-xs">
                  p={t.params.pNorm} c={t.params.cNorm} ε={t.params.epsilon} α={t.params.alphaRegret} · κ={t.params.kappa} ω={t.params.omega}
                </span>,
              ],
              ["Version", <HashText key="v" value={t.contentHash} label="topic hash" />],
            ]}
          />
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <p className="eyebrow mb-1.5">Permitted context</p>
              <ul className="list-disc space-y-0.5 pl-4 text-xs text-fog-300">
                {t.contextSchema.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="eyebrow mb-1.5">Prohibited inputs</p>
              <ul className="list-disc space-y-0.5 pl-4 text-xs text-fog-300">
                {t.prohibitedInputs.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          </div>
          <Notice tone={t.provider.kind === "simulated" ? "sim" : "info"} title="Provider" className="mt-4">
            {t.provider.description} Records are signed with {t.signingKey.algorithm} key <span className="num">{t.signingKey.keyId}</span>.
          </Notice>
        </Panel>

        <Panel>
          <PanelHeader
            title="Workers and their next weights"
            description="Weights for the next network inference come from each worker's regret, the exponential moving average of how much better or worse it did than the network (Allora Eqs. 10–11, 15)."
          />
          <div className="mb-4 grid grid-cols-3 gap-4">
            <Stat label="Scored outcomes" value={t.resolvedCount} />
            <Stat label="Network loss L(i−1)" value={t.networkLoss ? fixed(t.networkLoss, 4) : "cold start"} tone="signal" />
            <Stat label="Fees recorded" value={`${t.funding.simulatedAllo} ALLO`} hint={`simulated · live ${t.funding.liveAllo} ALLO`} />
          </div>
          <BarList
            data={t.workers.map((w) => ({ label: `${w.kind === "forecaster" ? "◇ " : ""}${w.name}`, value: w.nextWeight, highlight: w.kind === "inferer" }))}
            min={0}
            max={Math.max(0.25, ...t.workers.map((w) => w.nextWeight))}
            format={(v) => pct(v, 1)}
            caption="◇ = forecaster (forecast-implied inference). With no outcomes yet, all regrets are zero and weights are equal."
          />
          <details className="mt-4">
            <summary className="cursor-pointer text-xs text-fog-300">What each worker models</summary>
            <ul className="mt-3 flex flex-col gap-2 text-xs">
              {t.workers.map((w) => (
                <li key={w.key}>
                  <span className="text-fog-100">{w.name}</span> <Badge>{w.kind}</Badge> <span className="num text-fog-500">regret {fixed(w.regret, 3)} · n={w.scoredCount}</span>
                  <p className="text-fog-400">{w.description}</p>
                </li>
              ))}
            </ul>
          </details>
        </Panel>
      </div>

      <Panel>
        <PanelHeader
          title="Out-of-sample scoreboard"
          description="Every final outcome is scored against the prediction made before it. Participant and simulated outcomes are kept separable."
          actions={
            <Tabs
              label="Outcome scope"
              value={scope}
              onChange={setScope}
              items={[
                { value: "all", label: "All" },
                { value: "participant", label: "Participants" },
                { value: "simulated", label: "Simulated" },
              ]}
            />
          }
        />
        {scored.length === 0 ? (
          <p className="text-sm text-fog-400">No scored outcomes in this scope yet. Outcomes are scored after their dispute window closes.</p>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
            <div className="flex flex-col gap-4">
              <BarList
                data={headline.filter((m) => m.brier !== null).map((m) => ({ label: m.label, value: m.brier as number, highlight: m.key === "network" }))}
                format={(v) => fixed(v, 4)}
                caption={`Mean Brier score over n = ${headline[0]?.n ?? 0} outcomes.`}
                lowerIsBetter
              />
              <table className="w-full text-xs">
                <thead className="text-fog-500">
                  <tr>
                    <th className="py-1 text-left font-normal">Method</th>
                    <th className="text-right font-normal">n</th>
                    <th className="text-right font-normal">Brier</th>
                    <th className="text-right font-normal">Log loss</th>
                  </tr>
                </thead>
                <tbody>
                  {t.scoreboard.methods.map((m) => (
                    <tr key={m.key} className="border-t border-ink-800">
                      <td className="py-1.5 text-fog-200">{m.label}</td>
                      <td className="num text-right text-fog-400">{m.n}</td>
                      <td className="num text-right">{fixed(m.brier, 4)}</td>
                      <td className="num text-right text-fog-400">{fixed(m.logLoss, 4)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-[11px] text-fog-500">
                Small samples are noisy. The research paper found a 2.7% Brier improvement over equal weighting on 360 real events, and its multiplicity-adjusted test was not significant.
                Treat this table as monitoring, not proof.
              </p>
            </div>
            <ReliabilityChart
              series={[{ label: "Network inference", color: "#6ff0d3", points: t.scoreboard.calibration }]}
              caption="Five equal-width bins. A point on the dashed diagonal means guilds in that bin formed as often as predicted."
            />
          </div>
        )}
      </Panel>

      {config.data?.features.simulationLab && (
        <Panel muted>
          <PanelHeader
            title="Simulation lab"
            description="Run synthetic formation epochs among demo participants to exercise the loop: generation, inference, policy, simulated responses, outcomes, scoring and regret updates. Results are flagged simulated and kept out of the participant scope."
            actions={<SimulatedTag label="Synthetic" />}
          />
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-xs text-fog-300">
              Epochs
              <input type="number" min={1} max={200} value={epochs} onChange={(e) => setEpochs(Math.max(1, Math.min(200, Number(e.target.value))))} className="field w-28" />
            </label>
            <Button variant="secondary" onClick={() => lab.mutate()} loading={lab.isPending} icon={<FlaskConical className="size-4" />}>
              Run synthetic epochs
            </Button>
          </div>
          {lab.error && <p className="mt-3 text-sm text-bad">{errorMessage(lab.error)}</p>}
          {lab.data && (
            <div className="sim-stripes mt-4 grid gap-3 rounded-[12px] border border-ember-500/30 p-4 sm:grid-cols-3 lg:grid-cols-6">
              <Stat label="Epochs run" value={lab.data.epochs} />
              <Stat label="Formed / not" value={`${lab.data.formed} / ${lab.data.failed}`} />
              <Stat label="Network Brier" value={fixed(lab.data.networkBrier, 4)} tone="signal" />
              <Stat label="Naive Brier" value={fixed(lab.data.naiveBrier, 4)} />
              <Stat label="Equal Brier" value={fixed(lab.data.equalBrier, 4)} />
              <Stat label="Context pool" value={fixed(lab.data.contextPoolBrier, 4)} />
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
