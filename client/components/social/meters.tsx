"use client";

import clsx from "clsx";
import { motion, useReducedMotion, useSpring, useTransform } from "motion/react";
import { useEffect, type ReactNode } from "react";
import { levelTier, nextTier, type LevelProgress } from "@allora-global/shared/social";

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
/** Four decimals: Node and the browser disagree on the last digit of sin and cos, which breaks hydration. */
const round4 = (value: number) => Math.round(value * 10000) / 10000;

/** XP ring in the level's tier colour with the level in the middle. */
export function LevelRing({ level, ratio, size = 64, title }: { level: number; ratio: number; size?: number; title?: string }) {
  const tier = levelTier(level);
  const stroke = Math.max(3, size / 16);
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  return (
    <span className="relative inline-grid place-items-center" style={{ width: size, height: size }} title={title}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgb(242 229 215 / 0.1)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={tier.color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: circumference * (1 - clamp01(ratio)) }}
          transition={{ duration: 1.1, ease: [0.2, 0.7, 0.2, 1] }}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center">
        <span className="text-center leading-none">
          <span className="block font-display text-fog-50" style={{ fontSize: size * 0.34 }}>
            {level}
          </span>
          {size >= 56 && <span className="mt-0.5 block font-mono text-[8px] uppercase tracking-[0.16em] text-fog-400">level</span>}
        </span>
      </span>
    </span>
  );
}

/** Level name, tier and the XP still to go, beside a level ring. */
export function LevelProgress({ progress, foresight }: { progress: LevelProgress; foresight?: ReactNode }) {
  const tier = levelTier(progress.level);
  const upcoming = nextTier(progress.level);
  return (
    <div className="min-w-56">
      <div className="flex items-baseline justify-between gap-4">
        <p className="font-display text-xl text-fog-50">{progress.title}</p>
        <p className="font-mono text-[11px] uppercase tracking-[0.16em]" style={{ color: tier.color }}>
          {tier.name}
        </p>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-fog-50/10" role="img" aria-label={`${progress.intoLevel} of ${progress.forNext} XP to level ${progress.level + 1}`}>
        <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${Math.round(progress.ratio * 100)}%`, background: tier.color }} />
      </div>
      <p className="mt-1.5 text-xs text-fog-400">
        {progress.intoLevel} of {progress.forNext} XP to level {progress.level + 1}
        {upcoming ? ` · ${upcoming.name} starts at level ${upcoming.from}` : " · highest tier"}
      </p>
      {foresight && <p className="mt-1 text-sm text-fog-300">{foresight}</p>}
    </div>
  );
}

/** One colour per band of likelihood, for the few places that need a single swatch. */
export function chanceColor(value: number): string {
  if (value >= 0.7) return "#86d993";
  if (value >= 0.45) return "#f5ece2";
  return "#ff8827";
}

const TICKS = 61;
/** The ring covers 280° and is open at the bottom. Angles run clockwise from 3 o'clock. */
const SWEEP = 280;
const START = 90 + (360 - SWEEP) / 2;

/**
 * The chance a plan happens, as a ring of fine marks that fill up to the number. The number sits
 * in the middle and counts to its value; the mark at the value is a little longer. When the
 * models disagree, the range is simply written underneath.
 */
export function ChanceDial({
  value,
  low,
  high,
  size = 240,
  label = "chance it happens",
  settled,
}: {
  value: number;
  low?: number;
  high?: number;
  size?: number;
  label?: string;
  settled?: boolean | null;
}) {
  const reduced = useReducedMotion();
  const target = clamp01(value);
  const spring = useSpring(reduced ? target * 100 : 0, { stiffness: 70, damping: 18, mass: 0.9 });
  const text = useTransform(spring, (current) => `${Math.round(current)}`);
  useEffect(() => {
    spring.set(target * 100);
  }, [spring, target]);

  const done = settled === true || settled === false;
  const lit = settled === true ? TICKS : settled === false ? 0 : Math.round(target * (TICKS - 1)) + (target > 0 ? 1 : 0);
  const head = done ? -1 : lit - 1;
  const ticks = Array.from({ length: TICKS }, (_, index) => {
    const angle = ((START + (index / (TICKS - 1)) * SWEEP) * Math.PI) / 180;
    const outer = 94;
    const inner = index === head ? 74 : index % 10 === 0 ? 79 : 82;
    return {
      index,
      x1: round4(100 + inner * Math.cos(angle)),
      y1: round4(100 + inner * Math.sin(angle)),
      x2: round4(100 + outer * Math.cos(angle)),
      y2: round4(100 + outer * Math.sin(angle)),
    };
  });
  const showRange = !done && low !== undefined && high !== undefined && high - low >= 0.04;

  return (
    <div
      className="relative inline-grid place-items-center"
      style={{ width: size, height: size }}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(target * 100)}
      aria-label={label}
    >
      <svg viewBox="0 0 200 200" width={size} height={size} aria-hidden="true">
        {ticks.map((tick) => (
          <line
            key={tick.index}
            x1={tick.x1}
            y1={tick.y1}
            x2={tick.x2}
            y2={tick.y2}
            className={clsx("dial-tick", tick.index < lit && (settled === true ? "is-won" : "is-lit"), tick.index === head && "is-head")}
            style={{ animationDelay: `${tick.index * 11}ms` }}
          />
        ))}
        {!done && (
          <>
            <text x="34" y="188" className="dial-scale" textAnchor="middle">
              0
            </text>
            <text x="166" y="188" className="dial-scale" textAnchor="middle">
              100
            </text>
          </>
        )}
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <div className="text-center">
          {done ? (
            <p className={clsx("font-display leading-none", settled ? "text-ok" : "text-fog-300")} style={{ fontSize: size * 0.135 }}>
              {settled ? "Happened" : "Didn't fill"}
            </p>
          ) : (
            <p className="font-display leading-none text-fog-50" style={{ fontSize: size * 0.3 }}>
              <motion.span className="tabular-nums">{text}</motion.span>
              <span className="text-fog-400" style={{ fontSize: "0.5em" }}>
                %
              </span>
            </p>
          )}
          <p className="mx-auto mt-2 max-w-[11em] text-xs leading-snug text-fog-400">{done ? "settled at the deadline" : label}</p>
          {showRange && (
            <p className="num mt-1.5 text-[11px] text-fog-500">
              models say {Math.round(low! * 100)}–{Math.round(high! * 100)}%
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/** A tiny ring that fills with the chance, for pills and rows. */
export function ChanceMark({ value, size = 14, className }: { value: number; size?: number; className?: string }) {
  const stroke = size * 0.2;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className={clsx("-rotate-90", className)} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgb(242 229 215 / 0.22)" strokeWidth={stroke} />
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - clamp01(value))} />
    </svg>
  );
}

const pill = "inline-flex items-center gap-1.5 rounded-full border border-fog-50/15 bg-abyss/75 px-2.5 py-1 text-xs font-medium backdrop-blur-md";

/** The chance on a card: a small ring and the number. Settled plans say what happened instead. */
export function ChancePill({ value, className, status }: { value: number; className?: string; status?: string }) {
  if (status === "happening" || status === "completed") {
    return (
      <span className={clsx(pill, "text-ok", className)}>
        <span className="size-1.5 rounded-full bg-ok" /> Happening
      </span>
    );
  }
  if (status === "not_enough") return <span className={clsx(pill, "text-fog-300", className)}>Didn&apos;t fill</span>;
  if (status === "cancelled") return <span className={clsx(pill, "text-fog-400", className)}>Cancelled</span>;
  return (
    <span className={clsx(pill, "text-fog-50", className)} title="Chance it happens">
      <ChanceMark value={value} className="text-accent" />
      <span className="tabular-nums">{Math.round(value * 100)}%</span>
    </span>
  );
}

/** How full a plan is. The line marks the minimum; the bar turns green once it is reached. */
export function FillBar({ going, min, capacity }: { going: number; min: number; capacity: number }) {
  const total = Math.max(1, capacity);
  const reached = going >= min;
  return (
    <div className="relative h-1.5 w-full" role="img" aria-label={`${going} going, ${min} needed, room for ${capacity}`}>
      <div className="absolute inset-0 overflow-hidden rounded-full bg-fog-50/10">
        <div className={clsx("h-full rounded-full transition-[width,background-color] duration-700", reached ? "bg-ok" : "bg-accent")} style={{ width: `${Math.min(100, (going / total) * 100)}%` }} />
      </div>
      {min < total && <div className="absolute -inset-y-1 w-px bg-fog-50/70" style={{ left: `${(min / total) * 100}%` }} title={`Needs ${min}`} />}
    </div>
  );
}
