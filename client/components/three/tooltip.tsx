"use client";

import { useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";

interface Tip {
  x: number;
  y: number;
  content: ReactNode;
}

export interface TooltipStore {
  show: (clientX: number, clientY: number, content: ReactNode) => void;
  hide: () => void;
  subscribe: (listener: () => void) => () => void;
  get: () => Tip | null;
}

function createTooltipStore(container: RefObject<HTMLElement | null>): TooltipStore {
  let tip: Tip | null = null;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  return {
    show(clientX, clientY, content) {
      const rect = container.current?.getBoundingClientRect();
      if (!rect) return;
      tip = { x: clientX - rect.left, y: clientY - rect.top, content };
      emit();
    },
    hide() {
      if (tip === null) return;
      tip = null;
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    get: () => tip,
  };
}

/**
 * Hover labels for 3D scenes live in the DOM next to the canvas rather than inside the R3F tree:
 * no nested React roots per label, and pointer movement re-renders only the tooltip.
 */
export function useTooltipStore(container: RefObject<HTMLElement | null>): TooltipStore {
  const [store] = useState(() => createTooltipStore(container));
  return store;
}

export function SceneTooltip({ store }: { store: TooltipStore }) {
  const tip = useSyncExternalStore(store.subscribe, store.get, () => null);
  if (!tip) return null;
  return (
    <div
      className="pointer-events-none absolute z-10 whitespace-nowrap rounded-lg border border-ink-600 bg-ink-850/95 px-3 py-1.5 text-xs shadow-xl"
      style={{ left: tip.x, top: tip.y, transform: "translate(-50%, calc(-100% - 14px))" }}
      role="status"
    >
      {tip.content}
    </div>
  );
}
