import clsx from "clsx";
import type { ReactNode } from "react";
import type { CandidateStatus, ExecutionMode, GuildMode, OperationStatus } from "@allora-global/shared/domain";
import { MODE_LABELS } from "@allora-global/shared/domain";

type Tone = "neutral" | "ember" | "signal" | "pulse" | "ok" | "warn" | "bad" | "info";
const tones: Record<Tone, string> = {
  neutral: "border-line bg-fog-50/[0.04] text-fog-200",
  ember: "border-accent/40 bg-accent/10 text-ember-300",
  signal: "border-accent/40 bg-accent/10 text-ember-300",
  pulse: "border-pulse-500/40 bg-pulse-500/10 text-pulse-300",
  ok: "border-ok/35 bg-ok/10 text-ok",
  warn: "border-warn/40 bg-warn/10 text-warn",
  bad: "border-bad/40 bg-bad/10 text-bad",
  info: "border-line-strong bg-fog-50/[0.04] text-fog-100",
};

export function Badge({ tone = "neutral", children, className, title }: { tone?: Tone; children: ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={clsx("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium leading-5", tones[tone], className)}>
      {children}
    </span>
  );
}

const modeColor: Record<GuildMode, string> = {
  work: "var(--color-mode-work)",
  play: "var(--color-mode-play)",
  learn: "var(--color-mode-learn)",
  social: "var(--color-mode-social)",
  build: "var(--color-mode-build)",
};

export function modeColorVar(mode: GuildMode) {
  return modeColor[mode];
}

export function ModeBadge({ mode }: { mode: GuildMode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-fog-50/[0.04] px-2.5 py-0.5 text-[11px] font-medium leading-5 text-fog-100">
      <span className="size-1.5 rounded-full" style={{ background: modeColor[mode] }} aria-hidden="true" />
      {MODE_LABELS[mode]}
    </span>
  );
}

const statusTone: Record<CandidateStatus, Tone> = {
  evaluating: "info",
  held: "warn",
  rejected: "bad",
  open: "ember",
  formed: "ok",
  failed: "bad",
  cancelled: "neutral",
  completed: "neutral",
};
const statusLabel: Record<CandidateStatus, string> = {
  evaluating: "Checking the odds",
  held: "On hold",
  rejected: "Doesn't fit",
  open: "Filling up",
  formed: "It's on",
  failed: "Didn't fill",
  cancelled: "Cancelled",
  completed: "Done",
};

export function StatusBadge({ status }: { status: CandidateStatus }) {
  return <Badge tone={statusTone[status]}>{statusLabel[status]}</Badge>;
}

/** A plain factual note that something was produced by a simulation rather than by a person or the chain. */
export function SimulatedTag({ label = "Simulated", title }: { label?: string; title?: string }) {
  return (
    <span title={title ?? "Produced by a simulation, not by a live network or a real participant"} className="inline-flex items-center rounded-full border border-line px-2 py-0.5 text-[10px] leading-4 text-fog-400">
      {label}
    </span>
  );
}

export function ExecutionBadge({ mode }: { mode: ExecutionMode }) {
  if (mode === "simulation") return <SimulatedTag label="Practice balances" title="Runs against practice balances; no blockchain transaction is created" />;
  if (mode === "testnet") return <Badge tone="pulse">Testnet</Badge>;
  return <Badge tone="ok">Mainnet</Badge>;
}

export function LiveTag({ label = "Live" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-ok/35 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.16em] text-ok">
      <span className="size-1.5 rounded-full bg-ok animate-pulse-dot" aria-hidden="true" />
      {label}
    </span>
  );
}

const opTone: Record<OperationStatus, Tone> = {
  prepared: "info",
  awaiting_signature: "warn",
  submitted: "pulse",
  confirmed: "ok",
  failed: "bad",
  rejected: "neutral",
  expired: "neutral",
};

export function OperationStatusBadge({ status }: { status: OperationStatus }) {
  return <Badge tone={opTone[status]}>{status.replace("_", " ")}</Badge>;
}
