"use client";

import clsx from "clsx";
import { Check, Copy } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

export function Stat({ label, value, hint, className, tone }: { label: string; value: ReactNode; hint?: ReactNode; className?: string; tone?: "signal" | "ember" | "pulse" }) {
  return (
    <div className={clsx("flex flex-col gap-1", className)}>
      <span className="eyebrow">{label}</span>
      <span
        className={clsx(
          "num text-xl font-semibold",
          tone === "signal" ? "text-signal-300" : tone === "ember" ? "text-ember-300" : tone === "pulse" ? "text-pulse-300" : "text-fog-50",
        )}
      >
        {value}
      </span>
      {hint && <span className="text-xs text-fog-400">{hint}</span>}
    </div>
  );
}

/**
 * Formation probability with the network's ±2σ worker-disagreement band (Allora whitepaper §3.2).
 * The band reflects disagreement among workers, not historical accuracy, and is labelled that way.
 */
export function ProbabilityMeter({ value, low, high, threshold, size = "md" }: { value: number | null; low?: number | null; high?: number | null; threshold?: number; size?: "sm" | "md" }) {
  if (value === null) return <span className="text-sm text-fog-400">Awaiting inference</span>;
  const lo = Math.max(0, Math.min(low ?? value, value));
  const hi = Math.min(1, Math.max(high ?? value, value));
  return (
    <div className={clsx("w-full", size === "sm" ? "max-w-40" : "")}>
      <div className="flex items-baseline justify-between gap-2">
        <span className={clsx("num font-semibold text-signal-300", size === "sm" ? "text-sm" : "text-2xl")}>{(value * 100).toFixed(0)}%</span>
        {low !== undefined && low !== null && high !== undefined && high !== null && (
          <span className="num text-[11px] text-fog-400" title="Weighted spread of worker inferences (±2σ equivalent), not a historical accuracy interval">
            band {(lo * 100).toFixed(0)}–{(hi * 100).toFixed(0)}%
          </span>
        )}
      </div>
      <div className={clsx("relative mt-1.5 overflow-hidden rounded-full bg-ink-750", size === "sm" ? "h-1.5" : "h-2.5")} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} aria-label="Predicted formation probability">
        <div className="absolute inset-y-0 bg-signal-500/30" style={{ left: `${lo * 100}%`, width: `${Math.max(0.5, (hi - lo) * 100)}%` }} />
        <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-signal-600 to-signal-400" style={{ width: `${value * 100}%` }} />
        {threshold !== undefined && <div className="absolute inset-y-[-2px] w-0.5 bg-ember-400" style={{ left: `${threshold * 100}%` }} title={`Policy threshold ${(threshold * 100).toFixed(0)}%`} />}
      </div>
    </div>
  );
}

export function HashText({ value, label, head = 10 }: { value: string | null | undefined; label?: string; head?: number }) {
  const [copied, setCopied] = useState(false);
  if (!value) return <span className="num text-fog-500">–</span>;
  const short = value.length > head * 2 ? `${value.slice(0, head)}…${value.slice(-6)}` : value;
  return (
    <span className="inline-flex items-center gap-1.5">
      <code className="num text-xs text-fog-200" title={value}>
        {short}
      </code>
      <button
        type="button"
        className="rounded p-0.5 text-fog-400 hover:bg-ink-750 hover:text-fog-100"
        aria-label={`Copy ${label ?? "value"}`}
        onClick={() => {
          void navigator.clipboard.writeText(value).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
      >
        {copied ? <Check className="size-3.5 text-ok" /> : <Copy className="size-3.5" />}
      </button>
    </span>
  );
}

export function Countdown({ to, className, expiredLabel = "closed" }: { to: string; className?: string; expiredLabel?: string }) {
  const target = new Date(to).getTime();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const ms = target - now;
  if (ms <= 0) return <span className={clsx("num text-fog-400", className)}>{expiredLabel}</span>;
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const text = d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}:${String(sec).padStart(2, "0")}`;
  return (
    <span className={clsx("num", ms < 120_000 ? "text-warn" : "text-fog-100", className)} aria-label={`${text} remaining`}>
      {text}
    </span>
  );
}

export function KeyValue({ items, className }: { items: Array<[ReactNode, ReactNode]>; className?: string }) {
  return (
    <dl className={clsx("grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm", className)}>
      {items.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt className="text-fog-400">{k}</dt>
          <dd className="min-w-0 text-fog-100">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
