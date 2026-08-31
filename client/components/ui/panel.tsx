import clsx from "clsx";
import type { HTMLAttributes, ReactNode } from "react";

export function Panel({ className, children, muted = false, ...props }: HTMLAttributes<HTMLElement> & { muted?: boolean }) {
  return (
    <section className={clsx(muted ? "panel-muted" : "panel", "p-5", className)} {...props}>
      {children}
    </section>
  );
}

export function PanelHeader({
  title,
  eyebrow,
  description,
  actions,
  className,
  as: Heading = "h2",
}: {
  title: ReactNode;
  eyebrow?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
  as?: "h1" | "h2" | "h3";
}) {
  return (
    <header className={clsx("mb-4 flex flex-wrap items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
        <Heading className={clsx("font-semibold text-fog-50", Heading === "h1" ? "text-2xl md:text-3xl" : "text-lg")}>{title}</Heading>
        {description && <p className="mt-1 max-w-2xl text-sm text-fog-300">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function PageHeader({ title, eyebrow, description, actions }: { title: ReactNode; eyebrow?: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 animate-rise">
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h1 className="text-2xl font-semibold text-fog-50 md:text-3xl">{title}</h1>
        {description && <p className="mt-2 max-w-3xl text-sm leading-relaxed text-fog-300 md:text-base">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
