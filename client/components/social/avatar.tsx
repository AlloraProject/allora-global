"use client";

import clsx from "clsx";
import { useState } from "react";
import type { PersonMiniDto } from "@allora-global/shared/contracts";

const SIZES = {
  xs: "size-6 text-[10px]",
  sm: "size-8 text-xs",
  md: "size-10 text-sm",
  lg: "size-14 text-base",
  xl: "size-20 text-xl",
  "2xl": "size-28 text-3xl",
} as const;

export type AvatarSize = keyof typeof SIZES;

/** A circular photo with an optional gradient ring and level chip. */
export function Avatar({
  src,
  name,
  size = "md",
  level,
  ring = false,
  className,
}: {
  src: string | null | undefined;
  name: string;
  size?: AvatarSize;
  level?: number;
  ring?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const letter = name.trim().slice(0, 1).toUpperCase() || "?";
  const face =
    !src || failed ? (
      <span className={clsx("grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-ink-600 to-ink-750 font-semibold text-fog-50", SIZES[size])} aria-hidden="true">
        {letter}
      </span>
    ) : (
      <img src={src} alt="" className={clsx("shrink-0 rounded-full bg-ink-800 object-cover", SIZES[size])} onError={() => setFailed(true)} />
    );
  return (
    <span className={clsx("relative inline-flex shrink-0", className)} title={name}>
      {ring ? <span className="ring-gradient rounded-full p-[2px]">{<span className="block rounded-full bg-ink-950 p-[2px]">{face}</span>}</span> : face}
      {level !== undefined && size !== "xs" && size !== "sm" && (
        <span className="absolute -bottom-1 -right-1 rounded-full border-2 border-ink-950 bg-gradient-to-br from-signal-400 to-sky-500 px-1.5 text-[10px] font-bold leading-4 text-ink-950" aria-label={`Level ${level}`}>
          {level}
        </span>
      )}
    </span>
  );
}

export function AvatarStack({ people, max = 5, size = "sm", total }: { people: PersonMiniDto[]; max?: number; size?: AvatarSize; total?: number }) {
  const shown = people.slice(0, max);
  const extra = (total ?? people.length) - shown.length;
  return (
    <span className="flex items-center">
      {shown.map((person, index) => (
        <span key={person.id} className={clsx("rounded-full ring-2 ring-ink-900", index > 0 && "-ml-2")}>
          <Avatar src={person.portrait} name={person.name} size={size} />
        </span>
      ))}
      {extra > 0 && (
        <span className={clsx("-ml-2 grid place-items-center rounded-full bg-ink-700 font-semibold text-fog-200 ring-2 ring-ink-900", SIZES[size])}>+{extra}</span>
      )}
    </span>
  );
}
