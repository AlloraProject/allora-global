"use client";

import clsx from "clsx";
import { motion } from "motion/react";
import { useId } from "react";

/** Circular XP ring with the level in the middle. */
export function LevelRing({ level, ratio, size = 64, title }: { level: number; ratio: number; size?: number; title?: string }) {
  const id = useId().replace(/:/g, "");
  const stroke = Math.max(4, size / 11);
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  return (
    <span className="relative inline-grid place-items-center" style={{ width: size, height: size }} title={title}>
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#6ff0d3" />
            <stop offset="60%" stopColor="#6aa8ff" />
            <stop offset="100%" stopColor="#a092ff" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--color-ink-700)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={`url(#${id}-g)`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: circumference * (1 - Math.min(1, Math.max(0, ratio))) }}
          transition={{ duration: 1.1, ease: [0.2, 0.8, 0.2, 1] }}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center">
        <span className="text-center leading-none">
          <span className="block font-display font-bold text-fog-50" style={{ fontSize: size * 0.32 }}>
            {level}
          </span>
          {size >= 56 && <span className="block text-[9px] uppercase tracking-[0.14em] text-fog-400">level</span>}
        </span>
      </span>
    </span>
  );
}

export function chanceColor(value: number): string {
  if (value >= 0.75) return "#6ff0d3";
  if (value >= 0.5) return "#6aa8ff";
  if (value >= 0.3) return "#ffbd61";
  return "#f87171";
}

/** Half-circle gauge for the chance a plan happens, with the worker-disagreement band behind the needle. */
export function ChanceGauge({ value, low, high, size = 200, label = "chance it happens", settled }: { value: number; low?: number; high?: number; size?: number; label?: string; settled?: boolean | null }) {
  const id = useId().replace(/:/g, "");
  const stroke = size * 0.085;
  const r = size / 2 - stroke;
  const cx = size / 2;
  const cy = size / 2;
  const arc = (from: number, to: number) => {
    const a = Math.PI * (1 - from);
    const b = Math.PI * (1 - to);
    const x1 = cx + r * Math.cos(a);
    const y1 = cy - r * Math.sin(a);
    const x2 = cx + r * Math.cos(b);
    const y2 = cy - r * Math.sin(b);
    return `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`;
  };
  const clamped = Math.min(1, Math.max(0, value));
  const angle = 180 * clamped - 90;
  const color = settled === true ? "#6ff0d3" : settled === false ? "#f87171" : chanceColor(clamped);
  return (
    <div className="relative inline-flex flex-col items-center" style={{ width: size }}>
      <svg width={size} height={size / 2 + stroke} viewBox={`0 0 ${size} ${size / 2 + stroke}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(clamped * 100)} aria-label={label}>
        <defs>
          <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#f87171" />
            <stop offset="35%" stopColor="#ffbd61" />
            <stop offset="65%" stopColor="#6aa8ff" />
            <stop offset="100%" stopColor="#6ff0d3" />
          </linearGradient>
        </defs>
        <path d={arc(0, 1)} fill="none" stroke="var(--color-ink-700)" strokeWidth={stroke} strokeLinecap="round" />
        {low !== undefined && high !== undefined && high > low && <path d={arc(Math.max(0, low), Math.min(1, high))} fill="none" stroke="rgb(255 255 255 / 0.12)" strokeWidth={stroke * 1.6} />}
        <motion.path
          d={arc(0, Math.max(0.001, clamped))}
          fill="none"
          stroke={`url(#${id}-g)`}
          strokeWidth={stroke}
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1, ease: [0.2, 0.8, 0.2, 1] }}
        />
        <motion.g initial={{ rotate: -90 }} animate={{ rotate: angle }} transition={{ type: "spring", stiffness: 60, damping: 14 }} style={{ originX: `${cx}px`, originY: `${cy}px` }}>
          <line x1={cx} y1={cy} x2={cx} y2={cy - r + stroke} stroke={color} strokeWidth={size * 0.018} strokeLinecap="round" />
        </motion.g>
        <circle cx={cx} cy={cy} r={size * 0.04} fill={color} />
      </svg>
      <div className="-mt-1 text-center">
        <p className="font-display text-4xl font-bold tabular-nums" style={{ color, fontSize: size * 0.2 }}>
          {settled === true ? "Happened" : settled === false ? "Didn't fill" : `${Math.round(clamped * 100)}%`}
        </p>
        <p className="text-xs text-fog-400">{settled === null || settled === undefined ? label : "settled at the deadline"}</p>
      </div>
    </div>
  );
}

export function ChancePill({ value, className, status }: { value: number; className?: string; status?: string }) {
  if (status === "happening" || status === "completed") return <span className={clsx("rounded-full bg-signal-400/90 px-2.5 py-1 text-xs font-bold text-ink-950", className)}>Happening</span>;
  if (status === "not_enough") return <span className={clsx("rounded-full bg-bad/80 px-2.5 py-1 text-xs font-bold text-ink-950", className)}>Didn&apos;t fill</span>;
  if (status === "cancelled") return <span className={clsx("rounded-full bg-ink-600 px-2.5 py-1 text-xs font-bold text-fog-200", className)}>Cancelled</span>;
  return (
    <span className={clsx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold text-ink-950 shadow-lg", className)} style={{ background: chanceColor(value) }} title="Chance it happens">
      {Math.round(value * 100)}% likely
    </span>
  );
}

export function FillBar({ going, min, capacity }: { going: number; min: number; capacity: number }) {
  const width = (going / capacity) * 100;
  return (
    <div className="relative h-2 w-full overflow-hidden rounded-full bg-ink-700" aria-label={`${going} of ${min} needed, ${capacity} max`}>
      <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-sky-500 to-signal-400 transition-[width] duration-700" style={{ width: `${Math.min(100, width)}%` }} />
      <div className="absolute inset-y-0 w-0.5 bg-ember-300" style={{ left: `${(min / capacity) * 100}%` }} title={`Minimum ${min}`} />
    </div>
  );
}
