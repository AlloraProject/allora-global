"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";

/** Modal built on the native <dialog> element: focus trapping, Escape and inert background come from the browser. */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      aria-describedby={description ? `${id}-description` : undefined}
      onClose={onClose}
      onCancel={onClose}
      className="m-auto w-[min(580px,calc(100vw-2rem))] rounded-[24px] border border-line-strong bg-ink-850 p-0 text-fog-100 shadow-[0_40px_120px_-30px_rgb(0_0_0/0.9)] backdrop:bg-abyss/75 backdrop:backdrop-blur-md"
    >
      {open && (
        <div className="animate-rise p-6 md:p-8">
          <div className="mb-5 flex items-start justify-between gap-4">
            <div>
              <h2 id={`${id}-title`} className="font-display text-2xl text-fog-50">
                {title}
              </h2>
              {description && (
                <p id={`${id}-description`} className="mt-1.5 text-sm leading-relaxed text-fog-300">
                  {description}
                </p>
              )}
            </div>
            <button type="button" onClick={onClose} className="rounded-full p-1.5 text-fog-300 hover:bg-fog-50/[0.08] hover:text-fog-50" aria-label="Close dialog">
              <X className="size-5" />
            </button>
          </div>
          {children}
          {footer && <div className="mt-6 flex flex-wrap justify-end gap-2">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}
