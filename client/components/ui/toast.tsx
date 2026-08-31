"use client";

import clsx from "clsx";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, Info, TriangleAlert } from "lucide-react";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

type ToastTone = "success" | "error" | "info";
interface Toast {
  id: number;
  tone: ToastTone;
  title: string;
  description?: string;
}

const ToastContext = createContext<{ push: (t: Omit<Toast, "id">) => void } | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((t: Omit<Toast, "id">) => {
    const id = Date.now() + Math.random();
    setToasts((list) => [...list.slice(-3), { ...t, id }]);
    setTimeout(() => setToasts((list) => list.filter((x) => x.id !== id)), t.tone === "error" ? 8000 : 5000);
  }, []);
  const value = useMemo(() => ({ push }), [push]);
  const icon = { success: CheckCircle2, error: TriangleAlert, info: Info };
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div aria-live="polite" aria-atomic="false" className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2">
        <AnimatePresence initial={false}>
          {toasts.map((t) => {
            const Icon = icon[t.tone];
            return (
              <motion.div
                key={t.id}
                layout
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8 }}
                className={clsx(
                  "pointer-events-auto flex gap-3 rounded-[12px] border bg-ink-850/95 p-3 shadow-xl backdrop-blur",
                  t.tone === "success" && "border-ok/40",
                  t.tone === "error" && "border-bad/50",
                  t.tone === "info" && "border-ink-600",
                )}
                role={t.tone === "error" ? "alert" : "status"}
              >
                <Icon className={clsx("mt-0.5 size-4 shrink-0", t.tone === "success" ? "text-ok" : t.tone === "error" ? "text-bad" : "text-signal-300")} />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-fog-50">{t.title}</p>
                  {t.description && <p className="mt-0.5 text-xs text-fog-300">{t.description}</p>}
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside ToastProvider");
  return ctx;
}
