"use client";

import { ArrowRight, Boxes, BrainCircuit, Handshake, Vault } from "lucide-react";
import { motion } from "motion/react";
import { Territory } from "@/components/three/Territory";
import { ButtonLink } from "@/components/ui/button";
import { LiveTag, SimulatedTag } from "@/components/ui/badges";
import { Skeleton } from "@/components/ui/feedback";
import { useBenchmark, useConfig, useNetworkStatus, useTerritory, useTopic } from "@/lib/queries";
import { fixed, pct } from "@/lib/format";

const LOOP = [
  {
    icon: Boxes,
    plane: "Participant plane",
    title: "Private intent",
    body: "Say what you can offer and when. Notes, exact location and boundaries stay private; only structured, expiring features reach the formation engine.",
  },
  {
    icon: Handshake,
    plane: "Application plane",
    title: "Candidate guilds",
    body: "A constrained search assembles feasible groups (roles covered, time windows overlapping, travel radius respected, no blocked pairs) and logs what it rejected and why.",
  },
  {
    icon: BrainCircuit,
    plane: "Intelligence plane",
    title: "Context-aware prediction",
    body: "Inference workers estimate whether each group will reach quorum; forecasters predict which workers are right in this context; Allora's synthesis combines them.",
  },
  {
    icon: Vault,
    plane: "Execution plane",
    title: "Consent and settlement",
    body: "A deterministic policy decides exposure. Everyone commits explicitly; paid guilds use a Guild Vault whose transitions and balances are auditable. Outcomes feed back into the topic.",
  },
];

export default function LandingPage() {
  const territory = useTerritory();
  const network = useNetworkStatus();
  const topic = useTopic("all");
  const bench = useBenchmark();
  const config = useConfig();
  const ctx = bench.data?.methods.find((m) => m.key === "context");
  const equal = bench.data?.methods.find((m) => m.key === "equal");
  const vsEqual = bench.data?.comparisons.find((c) => c.comparator === "Equal ensemble");

  return (
    <div>
      <section className="mx-auto grid max-w-7xl items-center gap-8 px-4 pb-10 pt-10 md:px-6 lg:grid-cols-[1.05fr_1fr] lg:pt-16">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
          <p className="eyebrow mb-4 text-signal-300">Predictive coordination on the Allora Network</p>
          <h1 className="text-4xl font-semibold leading-[1.05] text-fog-50 md:text-5xl lg:text-[3.4rem]">
            Form the groups that are <span className="text-ember-300">likely to happen</span>, with everyone’s consent.
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-fog-300 md:text-lg">
            Allora Global turns private intents into candidate guilds for work, learning, play and social life. Each candidate gets a formation probability from
            context-aware inference synthesis, a deterministic policy decides what to show, and commitments settle through auditable Guild Vaults.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <ButtonLink href="/register" size="lg" icon={<ArrowRight className="size-4" />}>
              Create an account
            </ButtonLink>
            <ButtonLink href="/research" variant="secondary" size="lg">
              Read the evidence
            </ButtonLink>
          </div>
          <dl className="mt-9 grid max-w-xl grid-cols-3 gap-4 border-t border-ink-750 pt-5">
            <div>
              <dt className="eyebrow flex items-center gap-2">
                Allora block <LiveTag />
              </dt>
              <dd className="num mt-1 text-lg text-fog-50">
                {network.data?.reachable ? network.data.latestBlockHeight?.toLocaleString() : network.isLoading ? "…" : "unreachable"}
              </dd>
              <dd className="text-[11px] text-fog-400">{network.data?.chainId ?? "allora-testnet-1"}</dd>
            </div>
            <div>
              <dt className="eyebrow">Scored outcomes</dt>
              <dd className="num mt-1 text-lg text-fog-50">{topic.data?.resolvedCount ?? "…"}</dd>
              <dd className="text-[11px] text-fog-400">formation topic</dd>
            </div>
            <div>
              <dt className="eyebrow">Open guilds</dt>
              <dd className="num mt-1 text-lg text-fog-50">{territory.data?.totals.openGuilds ?? "…"}</dd>
              <dd className="text-[11px] text-fog-400">{territory.data?.name ?? "demo territory"}</dd>
            </div>
          </dl>
        </motion.div>

        <div className="panel relative aspect-[5/4] overflow-hidden p-0">
          {territory.data ? <Territory zones={territory.data.zones} interactive={false} /> : <Skeleton className="h-full w-full rounded-none" />}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink-950/95 to-transparent p-4">
            <p className="text-xs text-fog-300">
              <span className="text-fog-100">{territory.data?.name ?? "Demo territory"}</span> (a demo territory, not a real place). Column height is effective local liquidity n<sub>eff</sub>{" "}
              (paper Eq. 2.2); color is the dominant mode. Dots are bucketed activity, never real positions.
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-10 md:px-6" aria-labelledby="loop-title">
        <p className="eyebrow mb-2">The coordination loop</p>
        <h2 id="loop-title" className="max-w-3xl text-2xl font-semibold text-fog-50 md:text-3xl">
          Generation, prediction, decision, custody and truth are kept separate.
        </h2>
        <p className="mt-2 max-w-3xl text-sm text-fog-300">
          Each layer has narrower authority than the whole system: a personal agent cannot settle a vault, a high prediction cannot bypass consent, and a valid
          contract cannot make false evidence true.
        </p>
        <ol className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {LOOP.map((step, i) => (
            <motion.li
              key={step.title}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-60px" }}
              transition={{ delay: i * 0.08 }}
              className="panel p-5"
            >
              <div className="mb-4 flex items-center justify-between">
                <step.icon className="size-5 text-ember-300" aria-hidden="true" />
                <span className="num text-xs text-fog-500">0{i + 1}</span>
              </div>
              <p className="eyebrow">{step.plane}</p>
              <h3 className="mt-1 text-lg font-semibold text-fog-50">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-fog-300">{step.body}</p>
            </motion.li>
          ))}
        </ol>
      </section>

      <section className="mx-auto grid max-w-7xl gap-4 px-4 py-10 md:px-6 lg:grid-cols-2">
        <div className="panel p-6">
          <p className="eyebrow mb-2">What is live, what is simulated</p>
          <h2 className="text-xl font-semibold text-fog-50">This deployment, plainly labelled</h2>
          <ul className="mt-5 space-y-3 text-sm">
            <li className="flex items-start gap-3">
              <LiveTag />
              <span className="text-fog-200">Allora chain reads: block height, topic parameters and real network-inference bundles from {config.data?.chain.chainId ?? "allora-testnet-1"}.</span>
            </li>
            <li className="flex items-start gap-3">
              <LiveTag label="Real" />
              <span className="text-fog-200">Email/password accounts, and Allora wallet ownership proofs (ADR-036 signatures verified on the server).</span>
            </li>
            <li className="flex items-start gap-3">
              <SimulatedTag />
              <span className="text-fog-200">
                The formation topic runs locally with six worker models and three forecasters combined by Allora’s published synthesis equations; no Allora Global topic
                exists on-chain yet.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <SimulatedTag />
              <span className="text-fog-200">
                Guild Vault custody is a simulated ledger
                {config.data ? (config.data.executionMode === "simulation" ? ", and so are all ALLO balances" : "; ALLO inference fees are real transactions") : ""}. Demo
                participants answer through a behavioural model.
              </span>
            </li>
          </ul>
        </div>
        <div className="panel p-6">
          <p className="eyebrow mb-2">Retrospective benchmark · 4,418 real meetups</p>
          <h2 className="text-xl font-semibold text-fog-50">Context-aware weighting, measured out of time</h2>
          {ctx && equal && vsEqual ? (
            <>
              <div className="mt-5 grid grid-cols-2 gap-4">
                <div>
                  <p className="eyebrow">Context-aware Brier</p>
                  <p className="num mt-1 text-2xl text-signal-300">{fixed(ctx.brier, 4)}</p>
                </div>
                <div>
                  <p className="eyebrow">Equal-weight Brier</p>
                  <p className="num mt-1 text-2xl text-fog-100">{fixed(equal.brier, 4)}</p>
                </div>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-fog-300">
                {pct(vsEqual.relativeSkill, 2)} lower Brier on the 2019–2020 evaluation block (n = 360). The paired bootstrap interval excludes zero, but the
                multiplicity-adjusted test does not (Holm p = {fixed(vsEqual.pHolm, 3)}): preliminary, dataset-specific evidence, not proof of product effect.
              </p>
            </>
          ) : (
            <Skeleton className="mt-5 h-28" />
          )}
          <ButtonLink href="/research" variant="ghost" size="sm" className="mt-4 -ml-3">
            Full results and limitations <ArrowRight className="size-3.5" />
          </ButtonLink>
        </div>
      </section>
    </div>
  );
}
