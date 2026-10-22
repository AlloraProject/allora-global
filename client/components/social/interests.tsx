"use client";

import clsx from "clsx";
import { Check } from "lucide-react";
import { INTEREST_CATEGORIES, INTERESTS } from "@allora-global/shared/social";
import { interestIcon, interestLabel } from "@/lib/icons";

export function InterestChip({ slug, size = "sm", onClick, active }: { slug: string; size?: "sm" | "md"; onClick?: () => void; active?: boolean }) {
  const Icon = interestIcon(slug);
  const className = clsx(
    "inline-flex items-center gap-1.5 rounded-full border transition-colors",
    size === "sm" ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-sm",
    active ? "border-signal-400 bg-signal-400/15 text-signal-200" : "border-ink-600 bg-ink-800/70 text-fog-200",
    onClick && "hover:border-ink-500 hover:text-fog-50",
  );
  const content = (
    <>
      <Icon className={size === "sm" ? "size-3.5" : "size-4"} aria-hidden="true" />
      {interestLabel(slug)}
    </>
  );
  return onClick ? (
    <button type="button" className={className} onClick={onClick} aria-pressed={active}>
      {content}
    </button>
  ) : (
    <span className={className}>{content}</span>
  );
}

/** Big tappable tiles grouped by category. */
export function InterestPicker({ value, onChange, max = 12 }: { value: string[]; onChange: (next: string[]) => void; max?: number }) {
  const toggle = (slug: string) => onChange(value.includes(slug) ? value.filter((s) => s !== slug) : value.length >= max ? value : [...value, slug]);
  return (
    <div className="flex flex-col gap-5">
      {INTEREST_CATEGORIES.map((category) => (
        <div key={category.slug}>
          <p className="eyebrow mb-2">{category.label}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {INTERESTS.filter((interest) => interest.category === category.slug).map((interest) => {
              const Icon = interestIcon(interest.slug);
              const selected = value.includes(interest.slug);
              return (
                <button
                  key={interest.slug}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggle(interest.slug)}
                  className={clsx(
                    "group relative flex items-center gap-2.5 rounded-[14px] border px-3 py-2.5 text-left text-sm transition-all",
                    selected ? "border-signal-400 bg-signal-400/12 text-fog-50 shadow-[0_0_0_3px_rgb(111_240_211/0.12)]" : "border-ink-600 bg-ink-850 text-fog-200 hover:border-ink-500 hover:bg-ink-800",
                  )}
                >
                  <span className={clsx("grid size-8 shrink-0 place-items-center rounded-[10px]", selected ? "bg-signal-400 text-ink-950" : "bg-ink-750 text-fog-300 group-hover:text-fog-100")}>
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium">{interest.label}</span>
                  {selected && <Check className="size-4 shrink-0 text-signal-300" />}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
