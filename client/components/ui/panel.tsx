import clsx from "clsx";
import type { HTMLAttributes, ReactNode } from "react";

export function Panel({ className, children, muted = false, ...props }: HTMLAttributes<HTMLElement> & { muted?: boolean }) {
  return (
    <section className={clsx(muted ? "panel-muted" : "panel", "p-5 md:p-7", className)} {...props}>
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
    <header className={clsx("mb-6 flex flex-wrap items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <Heading className={clsx("font-display tracking-[-0.02em] text-fog-50", Heading === "h1" ? "text-4xl md:text-5xl" : "text-2xl md:text-[28px]")}>{title}</Heading>
        {description && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-fog-300 md:text-base">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** Page title. With `image` it becomes a hero over a photograph. */
export function PageHeader({ title, eyebrow, description, actions, image }: { title: ReactNode; eyebrow?: ReactNode; description?: ReactNode; actions?: ReactNode; image?: string }) {
  if (image) {
    return (
      <section className="relative mb-2 overflow-hidden rounded-[28px] border border-line bg-abyss animate-rise">
        <img src={image} alt="" className="photo absolute inset-0 size-full object-cover opacity-60" />
        <div className="absolute inset-0 bg-gradient-to-r from-abyss via-abyss/85 to-abyss/20" aria-hidden="true" />
        <div className="relative flex flex-col gap-6 p-6 md:p-12">
          <div className="max-w-2xl">
            {eyebrow && <p className="kicker mb-4">{eyebrow}</p>}
            <h1 className="font-display text-4xl leading-[1.02] tracking-[-0.03em] text-fog-50 md:text-6xl">{title}</h1>
            {description && <p className="mt-4 max-w-xl text-base leading-relaxed text-fog-300 md:text-lg">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
        </div>
      </section>
    );
  }
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4 animate-rise">
      <div className="min-w-0">
        {eyebrow && <p className="kicker mb-3">{eyebrow}</p>}
        <h1 className="font-display text-4xl tracking-[-0.03em] text-fog-50 md:text-5xl">{title}</h1>
        {description && <p className="mt-3 max-w-3xl text-base leading-relaxed text-fog-300 md:text-lg">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
