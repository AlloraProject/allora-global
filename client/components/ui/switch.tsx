"use client";

import clsx from "clsx";

/** On/off switch. The knob is positioned from the left edge, so it always stays inside the track. */
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (value: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={clsx(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-200 disabled:opacity-50",
        checked ? "border-accent bg-accent" : "border-line-strong bg-fog-50/[0.06]",
      )}
    >
      <span
        aria-hidden="true"
        className={clsx(
          "absolute left-[3px] top-1/2 size-[16px] -translate-y-1/2 rounded-full transition-transform duration-200 ease-[cubic-bezier(0.2,0.7,0.2,1)]",
          checked ? "translate-x-[20px] bg-ink-950" : "translate-x-0 bg-fog-300",
        )}
      />
    </button>
  );
}
