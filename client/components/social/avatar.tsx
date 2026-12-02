"use client";

import clsx from "clsx";
import { useState } from "react";
import type { PersonMiniDto } from "@allora-global/shared/contracts";
import { levelTier } from "@allora-global/shared/social";

const SIZES = {
  xs: "size-6 text-[10px]",
  sm: "size-8 text-xs",
  md: "size-10 text-sm",
  lg: "size-14 text-base",
  xl: "size-20 text-xl",
  "2xl": "size-28 text-3xl",
} as const;

export type AvatarSize = keyof typeof SIZES;

const TINTS = ["#b8917a", "#cd8a52", "#c3cad1", "#e8c060", "#bfa990"];

/** A stable warm tint from a name, so two people with the same initial still differ. */
function tintFor(name: string): string {
  let hash = 2166136261;
  for (let i = 0; i < name.length; i += 1) hash = Math.imul(hash ^ name.charCodeAt(i), 16777619);
  return TINTS[(hash >>> 0) % TINTS.length]!;
}

/** A photo, or the person's initials when they have not added one. A level shows as a small metal tag. */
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
  const letters = name.trim().slice(0, 1).toUpperCase() || "?";
  const tier = level !== undefined ? levelTier(level) : null;
  const face =
    !src || failed ? (
      <span
        className={clsx("grid shrink-0 place-items-center rounded-full bg-ink-800 font-display", SIZES[size])}
        style={{ color: tintFor(name), boxShadow: "inset 0 0 0 1px rgb(242 229 215 / 0.08)" }}
        aria-hidden="true"
      >
        {letters}
      </span>
    ) : (
      <img src={src} alt="" className={clsx("shrink-0 rounded-full bg-ink-800 object-cover", SIZES[size])} onError={() => setFailed(true)} />
    );
  const framed = ring ? (
    <span className="rounded-full p-[2px]" style={{ background: tier?.color ?? "rgb(242 229 215 / 0.7)" }}>
      <span className="block rounded-full bg-ink-950 p-[2px]">{face}</span>
    </span>
  ) : (
    face
  );
  return (
    <span className={clsx("relative inline-flex shrink-0", className)} title={name}>
      {framed}
      {tier && size !== "xs" && size !== "sm" && (
        <span
          className="absolute -bottom-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full border-2 border-ink-950 px-1 text-[10px] font-semibold leading-none"
          style={{ background: tier.color, color: "#1b1611" }}
          aria-label={`Level ${level}, ${tier.name}`}
        >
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
      {extra > 0 && <span className={clsx("-ml-2 grid place-items-center rounded-full bg-ink-700 font-semibold text-fog-200 ring-2 ring-ink-900", SIZES[size])}>+{extra}</span>}
    </span>
  );
}
