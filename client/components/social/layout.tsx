"use client";

import clsx from "clsx";
import { Search, X } from "lucide-react";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { ILLUSTRATIONS } from "@allora-global/shared/social";

/** Big page header over artwork. */
export function PageHero({
  eyebrow,
  title,
  description,
  image,
  actions,
  children,
  className,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  image?: string;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section className={clsx("relative mb-8 overflow-hidden rounded-[28px] border border-ink-700/80", className)}>
      {image ? (
        <img src={image} alt="" className="absolute inset-0 size-full object-cover opacity-55" />
      ) : (
        <div className="hero-glow absolute inset-0" aria-hidden="true" />
      )}
      <div className="absolute inset-0 bg-gradient-to-r from-ink-950 via-ink-950/85 to-ink-950/30" aria-hidden="true" />
      <div className="relative flex flex-col gap-5 p-6 md:p-10">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }} className="max-w-2xl">
          {eyebrow && <p className="eyebrow mb-3 text-signal-300">{eyebrow}</p>}
          <h1 className="font-display text-3xl font-bold leading-[1.05] text-white md:text-5xl">{title}</h1>
          {description && <p className="mt-3 max-w-xl text-base leading-relaxed text-fog-200 md:text-lg">{description}</p>}
        </motion.div>
        {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
        {children}
      </div>
    </section>
  );
}

export function SectionTitle({ title, description, action, className }: { title: ReactNode; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={clsx("mb-4 flex flex-wrap items-end justify-between gap-3", className)}>
      <div>
        <h2 className="font-display text-xl font-semibold text-fog-50 md:text-2xl">{title}</h2>
        {description && <p className="mt-1 text-sm text-fog-400">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function EmptyArt({ art = "ticket", title, description, action }: { art?: keyof typeof ILLUSTRATIONS; title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-3 px-6 py-10 text-center">
      <img src={ILLUSTRATIONS[art]} alt="" className="size-28 rounded-[24px] object-cover" style={{ animation: "float 6s ease-in-out infinite" }} />
      <p className="font-display text-lg font-semibold text-fog-50">{title}</p>
      {description && <p className="max-w-md text-sm text-fog-400">{description}</p>}
      {action}
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder, className }: { value: string; onChange: (value: string) => void; placeholder: string; className?: string }) {
  return (
    <label className={clsx("relative flex items-center", className)}>
      <Search className="pointer-events-none absolute left-3.5 size-4 text-fog-400" aria-hidden="true" />
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-11 w-full rounded-full border border-ink-600 bg-ink-900/80 pl-10 pr-9 text-sm text-fog-100 placeholder:text-fog-500 focus:border-signal-500 focus:outline-none focus:ring-4 focus:ring-signal-500/15"
      />
      {value && (
        <button type="button" onClick={() => onChange("")} className="absolute right-3 rounded-full p-1 text-fog-400 hover:text-fog-50" aria-label="Clear search">
          <X className="size-3.5" />
        </button>
      )}
    </label>
  );
}

export function Segmented<T extends string>({ items, value, onChange, label }: { items: Array<{ value: T; label: ReactNode }>; value: T; onChange: (value: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="scrollbar-none flex gap-1 overflow-x-auto rounded-full border border-ink-700 bg-ink-900/80 p-1">
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          role="radio"
          aria-checked={item.value === value}
          onClick={() => onChange(item.value)}
          className={clsx(
            "shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors",
            item.value === value ? "bg-fog-50 text-ink-950" : "text-fog-300 hover:text-fog-50",
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function StatTile({ label, value, hint, accent }: { label: string; value: ReactNode; hint?: ReactNode; accent?: "signal" | "ember" | "pulse" | "sky" }) {
  const color = accent === "signal" ? "text-signal-300" : accent === "ember" ? "text-ember-300" : accent === "pulse" ? "text-pulse-300" : accent === "sky" ? "text-sky-300" : "text-fog-50";
  return (
    <div className="card p-4">
      <p className="text-xs text-fog-400">{label}</p>
      <p className={clsx("mt-1 font-display text-2xl font-bold tabular-nums", color)}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-fog-500">{hint}</p>}
    </div>
  );
}
