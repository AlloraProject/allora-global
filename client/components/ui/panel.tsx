import clsx from "clsx";
import type { HTMLAttributes, ReactNode } from "react";

export function Panel({ className, children, muted = false, ...props }: HTMLAttributes<HTMLElement> & { muted?: boolean }) {
  return (
    <section className={clsx(muted ? "panel-muted" : "panel", "p-5 md:p-6", className)} {...props}>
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
    <header className={clsx("mb-5 flex flex-wrap items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
        <Heading className={clsx("font-display font-semibold text-fog-50", Heading === "h1" ? "text-3xl md:text-4xl" : "text-xl md:text-2xl")}>{title}</Heading>
        {description && <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-fog-300 md:text-base">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** Page title. With `image` it becomes a hero over artwork. */
export function PageHeader({ title, eyebrow, description, actions, image }: { title: ReactNode; eyebrow?: ReactNode; description?: ReactNode; actions?: ReactNode; image?: string }) {
  if (image) {
    return (
      <section className="relative mb-2 overflow-hidden rounded-[28px] border border-ink-700/80 animate-rise">
        <img src={image} alt="" className="absolute inset-0 size-full object-cover opacity-55" />
        <div className="absolute inset-0 bg-gradient-to-r from-ink-950 via-ink-950/85 to-ink-950/30" aria-hidden="true" />
        <div className="relative flex flex-col gap-5 p-6 md:p-10">
          <div className="max-w-2xl">
            {eyebrow && <p className="eyebrow mb-3 text-signal-300">{eyebrow}</p>}
            <h1 className="font-display text-3xl font-bold leading-[1.05] text-white md:text-5xl">{title}</h1>
            {description && <p className="mt-3 max-w-xl text-base leading-relaxed text-fog-200 md:text-lg">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
        </div>
      </section>
    );
  }
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 animate-rise">
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-2 text-signal-300">{eyebrow}</p>}
        <h1 className="font-display text-3xl font-bold text-fog-50 md:text-4xl">{title}</h1>
        {description && <p className="mt-2 max-w-3xl text-base leading-relaxed text-fog-300 md:text-lg">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
