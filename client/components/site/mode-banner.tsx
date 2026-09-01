"use client";

import { useConfig } from "@/lib/queries";

/** Always-visible statement of what is live and what is simulated in this deployment. */
export function ModeBanner() {
  const { data } = useConfig();
  if (!data) return null;
  const parts: string[] = [];
  if (data.executionMode === "simulation") parts.push("ALLO operations run against simulated balances; nothing is sent to a blockchain");
  else parts.push(`ALLO inference fees are real ${data.chain.chainId} transactions`);
  if (data.inferenceProvider === "simulated") parts.push("formation predictions come from a local simulated topic runtime using Allora's synthesis equations");
  if (data.features.demoParticipants) parts.push("demo participants are simulated");
  if (data.features.embeddedDatabase) parts.push("data is kept in the built-in local database");
  return (
    <div className={data.executionMode === "simulation" ? "sim-stripes border-b border-ember-500/30" : "border-b border-pulse-500/30 bg-pulse-500/10"}>
      <p className="mx-auto max-w-7xl px-4 py-1.5 text-[11px] leading-snug text-ember-200 md:px-6">
        <span className="mr-2 font-mono font-semibold uppercase tracking-wider text-ember-300">
          {data.executionMode === "simulation" ? "Simulation mode" : data.executionMode === "testnet" ? "Testnet mode" : "Mainnet mode"}
        </span>
        {parts.join(" · ")}.
      </p>
    </div>
  );
}
