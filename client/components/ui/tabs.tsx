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
    <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto rounded-[12px] border border-ink-700 bg-ink-900 p-1">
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
              "flex items-center gap-2 rounded-[9px] px-3 py-1.5 text-sm transition-colors",
              selected ? "bg-ink-750 text-fog-50 shadow-[inset_0_0_0_1px_var(--color-ink-600)]" : "text-fog-300 hover:text-fog-100",
            )}
          >
            {item.label}
            {item.count !== undefined && <span className="num rounded-full bg-ink-700 px-1.5 text-[11px] text-fog-300">{item.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
