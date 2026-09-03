"use client";

import { useId } from "react";
import clsx from "clsx";

/**
 * Allora Global mark. It sits in the same family as the Allora Labs bloom: a light radial
 * flower on a dark ground. The geometry is this product's own: seven separate petals, a
 * cut-out core, and an ember notch. It is hand-built SVG, not their wordmark and not a copy
 * of their outline.
 */
function petal(angle: number): string {
  const rot = (x: number, y: number) => {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return [16 + x * c - y * s, 16 + x * s + y * c] as const;
  };
  const [x1, y1] = rot(-1.15, 0.6);
  const [x2, y2] = rot(1.15, 0.6);
  const [lx, ly] = rot(-3.4, -3.1);
  const [rx, ry] = rot(3.4, -3.1);
  const [tx, ty] = rot(0, -12.2);
  return `M${x1.toFixed(2)} ${y1.toFixed(2)} Q${lx.toFixed(2)} ${ly.toFixed(2)} ${tx.toFixed(2)} ${ty.toFixed(2)} Q${rx.toFixed(2)} ${ry.toFixed(2)} ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
}

export function LogoMark({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  const petals = Array.from({ length: 7 }, (_, i) => petal((i / 7) * Math.PI * 2 - Math.PI / 2));
  return (
    <svg viewBox="0 0 32 32" className={clsx("size-7", className)} aria-hidden="true">
      <defs>
        <radialGradient id={`${id}-core`} cx="40%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#f4fffb" />
          <stop offset="55%" stopColor="#3ee0c2" />
          <stop offset="100%" stopColor="#0d6e60" />
        </radialGradient>
      </defs>
      {petals.map((d, i) => (
        <path key={i} d={d} fill={i % 2 === 0 ? "#f4f6f5" : "#d5ddd9"} />
      ))}
      <circle cx="16" cy="16" r="4.15" fill="#070b14" />
      <circle cx="16" cy="16" r="2.35" fill={`url(#${id}-core)`} />
      <path d="M16 6.2 A9.8 9.8 0 0 1 24.6 13.4" fill="none" stroke="#ffbd61" strokeWidth="1.15" strokeLinecap="round" />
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
