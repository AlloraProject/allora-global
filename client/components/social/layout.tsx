"use client";

import clsx from "clsx";
import { Gauge, Globe2, Search, ShieldCheck, Ticket, Trophy, X, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import type { ReactNode } from "react";

/** Big page header: a mono kicker, a large medium-weight title, and optionally a photograph behind. */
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
    <section className={clsx("relative mb-10 overflow-hidden rounded-[28px] border border-line", image ? "bg-abyss" : "bg-ink-850", className)}>
      {image ? (
        <>
          <img src={image} alt="" className="photo absolute inset-0 size-full object-cover opacity-60" />
          <div className="absolute inset-0 bg-gradient-to-r from-abyss via-abyss/85 to-abyss/20" aria-hidden="true" />
          <div className="absolute inset-0 bg-gradient-to-t from-abyss/70 to-transparent" aria-hidden="true" />
        </>
      ) : (
        <div className="hero-glow absolute inset-0" aria-hidden="true" />
      )}
      <div className="relative flex flex-col gap-6 p-6 md:p-12">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.2, 0.7, 0.2, 1] }} className="max-w-2xl">
          {eyebrow && <p className="kicker mb-4">{eyebrow}</p>}
          <h1 className="font-display text-4xl leading-[1.02] tracking-[-0.03em] text-fog-50 md:text-6xl">{title}</h1>
          {description && <p className="mt-4 max-w-xl text-base leading-relaxed text-fog-300 md:text-lg">{description}</p>}
        </motion.div>
        {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
        {children}
      </div>
    </section>
  );
}

export function SectionTitle({ title, description, action, className }: { title: ReactNode; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={clsx("mb-5 flex flex-wrap items-end justify-between gap-3", className)}>
      <div>
        <h2 className="font-display text-2xl tracking-[-0.02em] text-fog-50 md:text-[28px]">{title}</h2>
        {description && <p className="mt-1 text-sm text-fog-400">{description}</p>}
      </div>
      {action}
    </div>
  );
}

const EMPTY_ICONS: Record<string, LucideIcon> = { trophy: Trophy, ticket: Ticket, dial: Gauge, globe: Globe2, shield: ShieldCheck };

/** Empty state: one line icon in a ring, a title and what to do next. */
export function EmptyArt({ art = "ticket", title, description, action }: { art?: keyof typeof EMPTY_ICONS; title: string; description?: ReactNode; action?: ReactNode }) {
  const Icon = EMPTY_ICONS[art] ?? Ticket;
  return (
    <div className="flex flex-col items-center gap-4 rounded-[24px] border border-dashed border-line-strong px-6 py-14 text-center">
      <span className="relative grid size-16 place-items-center rounded-full border border-line text-fog-200">
        <Icon className="size-6" strokeWidth={1.5} />
        <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-accent" aria-hidden="true" />
      </span>
      <div>
        <p className="font-display text-xl text-fog-50">{title}</p>
        {description && <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-fog-400">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder, className }: { value: string; onChange: (value: string) => void; placeholder: string; className?: string }) {
  return (
    <label className={clsx("relative flex items-center", className)}>
      <Search className="pointer-events-none absolute left-4 size-4 text-fog-400" aria-hidden="true" />
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-12 w-full rounded-full border border-line-strong bg-abyss/60 pl-11 pr-10 text-[15px] text-fog-50 backdrop-blur placeholder:text-fog-400 transition-colors focus:border-fog-300 focus:outline-none focus:ring-4 focus:ring-accent/15"
      />
      {value && (
        <button type="button" onClick={() => onChange("")} className="absolute right-3 rounded-full p-1 text-fog-400 hover:text-fog-50" aria-label="Clear search">
          <X className="size-4" />
        </button>
      )}
    </label>
  );
}

/** Single-choice control: the chosen option is the cream pill. */
export function Segmented<T extends string>({ items, value, onChange, label }: { items: Array<{ value: T; label: ReactNode }>; value: T; onChange: (value: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="scrollbar-none inline-flex max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-fog-50/[0.03] p-1">
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          role="radio"
          aria-checked={item.value === value}
          onClick={() => onChange(item.value)}
          className={clsx("shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition-colors duration-200", item.value === value ? "bg-cream text-ink-950" : "text-fog-300 hover:text-fog-50")}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

/** One figure, set large in the display face, with a quiet label under it. */
export function StatTile({ label, value, hint, accent }: { label: string; value: ReactNode; hint?: ReactNode; accent?: "signal" | "ember" | "pulse" | "sky" }) {
  return (
    <div className="card p-5">
      <p className={clsx("font-display text-4xl tabular-nums leading-none tracking-[-0.03em]", accent === "signal" || accent === "ember" ? "text-accent" : accent === "pulse" ? "text-pulse-300" : "text-fog-50")}>{value}</p>
      <p className="mt-3 text-sm text-fog-300">{label}</p>
      {hint && <p className="mt-0.5 text-xs text-fog-500">{hint}</p>}
    </div>
  );
}
