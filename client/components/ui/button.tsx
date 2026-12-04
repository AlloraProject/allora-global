import Link from "next/link";
import clsx from "clsx";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";

/**
 * Pill buttons in the Allora manner. `primary` is the cream call to action, `accent` the orange
 * one for the product's signature moves (going, calling a plan). `signal` and `pulse` are older
 * names for `accent`.
 */
type Variant = "primary" | "accent" | "signal" | "pulse" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const base =
  "inline-flex cursor-pointer items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap transition-[background-color,color,border-color,transform,box-shadow] duration-200 ease-[cubic-bezier(0.2,0.7,0.2,1)] disabled:cursor-not-allowed disabled:opacity-45 active:scale-[0.98]";
const accent = "bg-accent text-ink-950 hover:bg-accent-soft shadow-[0_10px_30px_-14px_rgb(255_98_0/0.9)]";
const variants: Record<Variant, string> = {
  primary: "bg-cream text-ink-950 hover:bg-white",
  accent,
  signal: accent,
  pulse: accent,
  secondary: "border border-line-strong bg-fog-50/[0.04] text-fog-50 hover:border-fog-300/60 hover:bg-fog-50/[0.08]",
  ghost: "text-fog-200 hover:bg-fog-50/[0.06] hover:text-fog-50",
  danger: "border border-bad/40 text-bad hover:bg-bad/10",
};
const sizes: Record<Size, string> = {
  sm: "h-8 px-3.5 text-xs",
  md: "h-10 px-5 text-sm",
  lg: "h-12 px-7 text-[15px]",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
}

export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={clsx("size-4 animate-spin", className)} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Button({ variant = "primary", size = "md", loading = false, icon, className, children, disabled, ...props }: ButtonProps) {
  return (
    <button className={clsx(base, variants[variant], sizes[size], className)} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
      {loading ? <Spinner /> : icon}
      {children}
    </button>
  );
}

export function ButtonLink({
  variant = "primary",
  size = "md",
  className,
  icon,
  children,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size; icon?: ReactNode }) {
  return (
    <Link className={clsx(base, variants[variant], sizes[size], className)} {...props}>
      {icon}
      {children}
    </Link>
  );
}
