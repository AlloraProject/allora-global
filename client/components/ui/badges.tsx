import clsx from "clsx";
import type { ReactNode } from "react";
import type { CandidateStatus, ExecutionMode, GuildMode, OperationStatus } from "@allora-global/shared/domain";
import { MODE_LABELS } from "@allora-global/shared/domain";

type Tone = "neutral" | "ember" | "signal" | "pulse" | "ok" | "warn" | "bad" | "info";
const tones: Record<Tone, string> = {
  neutral: "border-ink-600 bg-ink-800 text-fog-200",
  ember: "border-ember-500/40 bg-ember-500/10 text-ember-300",
  signal: "border-signal-500/40 bg-signal-500/10 text-signal-300",
  pulse: "border-pulse-500/40 bg-pulse-500/10 text-pulse-300",
  ok: "border-ok/40 bg-ok/10 text-ok",
  warn: "border-warn/40 bg-warn/10 text-warn",
  bad: "border-bad/40 bg-bad/10 text-bad",
  info: "border-info/40 bg-info/10 text-info",
};

export function Badge({ tone = "neutral", children, className, title }: { tone?: Tone; children: ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={clsx("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-5", tones[tone], className)}>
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
    <span className="inline-flex items-center gap-1.5 rounded-full border border-ink-600 bg-ink-850 px-2 py-0.5 text-[11px] font-medium leading-5 text-fog-200">
      <span className="size-2 rounded-full" style={{ background: modeColor[mode] }} aria-hidden="true" />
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
  completed: "signal",
};
const statusLabel: Record<CandidateStatus, string> = {
  evaluating: "Evaluating",
  held: "Held by policy",
  rejected: "Ineligible",
  open: "Collecting commitments",
  formed: "Formed",
  failed: "Did not form",
  cancelled: "Cancelled",
  completed: "Completed",
};

export function StatusBadge({ status }: { status: CandidateStatus }) {
  return <Badge tone={statusTone[status]}>{statusLabel[status]}</Badge>;
}

/** Simulated data is always marked with the stripe pattern and an explicit label. */
export function SimulatedTag({ label = "Simulated", title }: { label?: string; title?: string }) {
  return (
    <span
      title={title ?? "Produced by a simulation, not by a live network or a real participant"}
      className="sim-stripes inline-flex items-center gap-1 rounded-full border border-ember-500/50 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-ember-300"
    >
      {label}
    </span>
  );
}

export function ExecutionBadge({ mode }: { mode: ExecutionMode }) {
  if (mode === "simulation") return <SimulatedTag label="Simulation" title="Executed against simulated balances; no blockchain transaction" />;
  if (mode === "testnet") return <Badge tone="pulse">Testnet</Badge>;
  return <Badge tone="bad">Mainnet</Badge>;
}

export function LiveTag({ label = "Live" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-ok/40 bg-ok/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-ok">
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
