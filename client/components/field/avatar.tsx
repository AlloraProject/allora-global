"use client";

import { useState } from "react";
import clsx from "clsx";

/** Photograph of a person. The same portrait file is the same face. */
export function Portrait({ src, name, className }: { src: string; name?: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    const letter = (name ?? "?").trim().slice(0, 1).toUpperCase() || "?";
    return (
      <span className={clsx("grid size-10 shrink-0 place-items-center rounded-full bg-ink-700 text-xs font-semibold text-fog-50", className)} aria-hidden="true">
        {letter}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      width={80}
      height={80}
      className={clsx("size-10 shrink-0 rounded-full object-cover bg-ink-800 ring-1 ring-white/15", className)}
      onError={() => setFailed(true)}
    />
  );
}
