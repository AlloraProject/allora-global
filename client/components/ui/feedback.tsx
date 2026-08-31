import clsx from "clsx";
import { RotateCcw, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { errorMessage } from "@/lib/api";
import { Button } from "./button";

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={clsx("animate-pulse rounded-[10px] bg-ink-800", className)} />;
}

export function SkeletonList({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <div className={clsx("flex flex-col gap-3", className)} role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-20" />
      ))}
    </div>
  );
}

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-[14px] border border-dashed border-ink-600 px-6 py-10 text-center">
      {icon && <div className="text-fog-400">{icon}</div>}
      <div>
        <p className="font-medium text-fog-100">{title}</p>
        {description && <p className="mx-auto mt-1 max-w-md text-sm text-fog-400">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry, title = "Could not load this" }: { error: unknown; onRetry?: () => void; title?: string }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-[14px] border border-bad/40 bg-bad/5 p-5">
      <div className="flex items-center gap-2 text-bad">
        <TriangleAlert className="size-4" />
        <p className="font-medium">{title}</p>
      </div>
      <p className="text-sm text-fog-300">{errorMessage(error)}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry} icon={<RotateCcw className="size-3.5" />}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function Notice({ tone = "info", title, children, className }: { tone?: "info" | "warn" | "sim"; title?: string; children: ReactNode; className?: string }) {
  return (
    <div
      className={clsx(
        "rounded-[12px] border px-4 py-3 text-sm",
        className,
        tone === "info" && "border-ink-600 bg-ink-850 text-fog-200",
        tone === "warn" && "border-warn/40 bg-warn/10 text-warn",
        tone === "sim" && "sim-stripes border-ember-500/40 text-ember-200",
      )}
    >
      {title && <p className="mb-0.5 font-medium text-fog-50">{title}</p>}
      <div className="leading-relaxed">{children}</div>
    </div>
  );
}
