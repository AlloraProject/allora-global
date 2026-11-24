"use client";

import clsx from "clsx";
import type { KeyboardEvent, ReactNode } from "react";

export interface TabItem<T extends string> {
  value: T;
  label: ReactNode;
  count?: number;
}

/** Accessible tab list (roving focus with arrow keys); the caller renders the active panel. */
export function Tabs<T extends string>({ items, value, onChange, label }: { items: TabItem<T>[]; value: T; onChange: (v: T) => void; label: string }) {
  const onKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next = (index + (event.key === "ArrowRight" ? 1 : items.length - 1)) % items.length;
    onChange(items[next]!.value);
    (event.currentTarget.parentElement?.children[next] as HTMLButtonElement | undefined)?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className="scrollbar-none inline-flex max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-fog-50/[0.03] p-1">
      {items.map((item, index) => {
        const selected = item.value === value;
        return (
          <button
            key={item.value}
            role="tab"
            type="button"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.value)}
            onKeyDown={(e) => onKey(e, index)}
            className={clsx(
              "flex shrink-0 items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium transition-colors duration-200",
              selected ? "bg-cream text-ink-950" : "text-fog-300 hover:text-fog-50",
            )}
          >
            {item.label}
            {item.count !== undefined && (
              <span className={clsx("num rounded-full px-1.5 text-[11px]", selected ? "bg-ink-950/10 text-ink-950" : "bg-fog-50/10 text-fog-200")}>{item.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
