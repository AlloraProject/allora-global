import Link from "next/link";
import clsx from "clsx";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";

type Variant = "primary" | "signal" | "pulse" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 rounded-[10px] font-medium transition-[background,color,box-shadow,transform] duration-150 disabled:cursor-not-allowed disabled:opacity-50 active:translate-y-px whitespace-nowrap";
const variants: Record<Variant, string> = {
  primary: "bg-ember-400 text-ink-950 hover:bg-ember-300 shadow-[0_0_0_1px_rgb(255_189_97/0.4),0_8px_24px_-12px_rgb(255_165_58/0.6)]",
  signal: "bg-signal-400 text-ink-950 hover:bg-signal-300 shadow-[0_8px_24px_-12px_rgb(51_214_178/0.6)]",
  pulse: "bg-pulse-400 text-ink-950 hover:bg-pulse-300 shadow-[0_8px_24px_-12px_rgb(125_106_242/0.7)]",
  secondary: "bg-ink-750 text-fog-100 border border-ink-600 hover:bg-ink-700 hover:border-ink-500",
  ghost: "text-fog-200 hover:bg-ink-800 hover:text-fog-50",
  danger: "bg-bad/15 text-bad border border-bad/40 hover:bg-bad/25",
};
const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-xs",
  md: "h-10 px-4 text-sm",
  lg: "h-12 px-6 text-base",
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
