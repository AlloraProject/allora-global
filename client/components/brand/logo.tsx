import clsx from "clsx";

/**
 * Allora Global mark: a heavy cream ring, in the family of the Allora ring, opened into a "G".
 * The bar of the G runs in from the edge and stops short of an orange point at the centre:
 * many people, one place to meet. Hand-built geometry; it is not the Allora Labs mark.
 */
export function LogoMark({ className, tone = "cream" }: { className?: string; tone?: "cream" | "ink" }) {
  return (
    <svg viewBox="0 0 48 48" className={clsx("size-7", className)} aria-hidden="true" fill="none">
      <path d="M35.4 11.4A17 17 0 1 0 41 24h-7.4" stroke={tone === "cream" ? "#f5ece2" : "#1b1611"} strokeWidth="6.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="24" cy="24" r="4.3" fill="#ff6200" />
    </svg>
  );
}

export function Wordmark({ className, size = "md" }: { className?: string; size?: "md" | "lg" }) {
  return (
    <span className={clsx("inline-flex items-center", size === "lg" ? "gap-3" : "gap-2.5", className)}>
      <LogoMark className={size === "lg" ? "size-9" : "size-7"} />
      <span className={clsx("font-display font-medium leading-none tracking-[-0.03em] text-fog-50", size === "lg" ? "text-2xl" : "text-[17px]")}>
        Allora<span className="ml-[0.28em] text-fog-300">Global</span>
      </span>
    </span>
  );
}
