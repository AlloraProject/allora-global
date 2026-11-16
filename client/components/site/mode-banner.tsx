"use client";

import { ChevronDown } from "lucide-react";
import { useConfig } from "@/lib/queries";

/** Slim, always-visible note of what is live and what is simulated, with the full list one tap away. */
export function ModeBanner() {
  const { data } = useConfig();
  if (!data) return null;
  const parts: string[] = [];
  if (data.executionMode === "simulation") parts.push("ALLO operations run against simulated balances; nothing is sent to a blockchain");
  else parts.push(`ALLO inference fees are real ${data.chain.chainId} transactions`);
  if (data.inferenceProvider === "simulated") parts.push("AI-matching predictions come from a local simulated topic runtime using Allora's synthesis equations");
  if (data.features.demoParticipants) parts.push("demo participants are simulated");
  if (data.features.embeddedDatabase) parts.push("data is kept in the built-in local database");
  const label = data.executionMode === "simulation" ? "Sandbox" : data.executionMode === "testnet" ? "Testnet" : "Mainnet";
  const summary = data.executionMode === "simulation" ? "ALLO balances and AI-matching forecasts are simulated; showcase members are labelled." : `ALLO fees are real ${data.chain.chainId} transactions.`;
  return (
    <div className={data.executionMode === "simulation" ? "sim-stripes border-b border-ember-500/25" : "border-b border-pulse-500/30 bg-pulse-500/10"}>
      <details className="group mx-auto max-w-7xl px-4 md:px-6">
        <summary className="flex cursor-pointer list-none items-center gap-2 py-1.5 text-[11px] text-ember-200">
          <span className="font-mono font-semibold uppercase tracking-wider text-ember-300">{label}</span>
          <span className="truncate">{summary}</span>
          <ChevronDown className="ml-auto size-3.5 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
          <span className="sr-only">Show details</span>
        </summary>
        <p className="pb-2 text-[11px] leading-snug text-ember-100">{parts.join(" · ")}.</p>
      </details>
    </div>
  );
}
