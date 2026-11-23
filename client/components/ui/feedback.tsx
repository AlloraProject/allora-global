import clsx from "clsx";
import { RotateCcw, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { errorMessage } from "@/lib/api";
import { Button } from "./button";

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={clsx("animate-pulse rounded-[16px] bg-fog-50/[0.05]", className)} />;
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
    <div className="flex flex-col items-center gap-4 rounded-[20px] border border-dashed border-line-strong px-6 py-12 text-center">
      {icon && <div className="grid size-12 place-items-center rounded-full border border-line text-fog-300">{icon}</div>}
      <div>
        <p className="font-display text-lg text-fog-50">{title}</p>
        {description && <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-fog-400">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry, title = "Could not load this" }: { error: unknown; onRetry?: () => void; title?: string }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-[20px] border border-bad/35 bg-bad/[0.06] p-5">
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
    <div className={clsx("rounded-[16px] border px-4 py-3 text-sm", className, tone === "warn" ? "border-warn/35 bg-warn/[0.07] text-warn" : "border-line bg-fog-50/[0.03] text-fog-200")}>
      {title && <p className="mb-0.5 font-medium text-fog-50">{title}</p>}
      <div className="leading-relaxed">{children}</div>
    </div>
  );
}
