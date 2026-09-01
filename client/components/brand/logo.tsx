"use client";

import { useId } from "react";
import clsx from "clsx";

/**
 * Allora Global mark. The orbital rings and mint-on-dark palette are in the same family as
 * Allora's public network branding; the geometry is this product's own: two tilted orbits,
 * an ember arc, and three unequal satellites around an off-center core. Hand-built SVG, not a
 * copy of the Allora Labs mark and not a generated image.
 */
export function LogoMark({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 32 32" className={clsx("size-7", className)} aria-hidden="true">
      <defs>
        <radialGradient id={`${id}-core`} cx="38%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#f3fffb" />
          <stop offset="48%" stopColor="#3ee0c2" />
          <stop offset="100%" stopColor="#0c7d6c" />
        </radialGradient>
      </defs>
      <circle cx="16" cy="16" r="13.4" fill="none" stroke="#16343a" strokeWidth="1.25" />
      <ellipse cx="16" cy="16" rx="11.4" ry="4.5" fill="none" stroke="#6ff0d3" strokeWidth="1.2" transform="rotate(-32 16 16)" />
      <ellipse cx="16" cy="16" rx="11.4" ry="4.5" fill="none" stroke="#8eb6ff" strokeWidth="1.05" opacity="0.9" transform="rotate(40 16 16)" />
      <path d="M16.2 3.4 A12.6 12.6 0 0 1 27.4 19.8" fill="none" stroke="#ffbd61" strokeWidth="1.35" strokeLinecap="round" />
      <circle cx="15.2" cy="15.2" r="3.2" fill={`url(#${id}-core)`} />
      <circle cx="25.1" cy="10.6" r="1.55" fill="#e7fff8" />
      <circle cx="7.8" cy="21.8" r="1.2" fill="#a9c4ff" />
      <circle cx="21.2" cy="25.1" r="1.05" fill="#ffd08a" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={clsx("inline-flex items-center gap-2", className)}>
      <LogoMark />
      <span className="font-display text-[15px] font-semibold tracking-tight text-fog-50">
        Allora <span className="text-ember-300">Global</span>
      </span>
    </span>
  );
}
