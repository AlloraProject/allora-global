import clsx from "clsx";
import { Lock } from "lucide-react";
import { createElement, useId } from "react";
import type { EarnedBadgeDto } from "@allora-global/shared/contracts";
import type { BadgeTier } from "@allora-global/shared/social";
import { iconByName } from "@/lib/icons";

/** Rim highlight, body and shadow for each metal. */
const METAL: Record<BadgeTier, { light: string; color: string; deep: string }> = {
  bronze: { light: "#f0b98a", color: "#cd8a52", deep: "#6e3d18" },
  silver: { light: "#f4f6f8", color: "#c3cad1", deep: "#5c656e" },
  gold: { light: "#fff0b8", color: "#e8c060", deep: "#8a5e0e" },
};

const PX = { sm: 40, md: 60, lg: 84 } as const;

/** A struck medal: a metal rim, a dark face, the mark engraved in the metal. Locked badges are an empty outline. */
export function BadgeMedal({ badge, size = "md" }: { badge: EarnedBadgeDto; size?: "sm" | "md" | "lg" }) {
  const reactId = useId().replace(/:/g, "");
  const earned = Boolean(badge.awardedAt);
  const metal = METAL[badge.tier];
  const icon = iconByName(badge.icon);
  const px = PX[size];
  const iconClass = size === "sm" ? "size-4" : size === "lg" ? "size-8" : "size-6";

  return (
    <div className="flex flex-col items-center gap-2 text-center" title={earned ? `${badge.title}: ${badge.description}` : `${badge.title}: not earned yet. ${badge.description}`}>
      <span className="relative" style={{ width: px, height: px }}>
        <svg viewBox="0 0 80 80" width={px} height={px} aria-hidden="true">
          <defs>
            <linearGradient id={`${reactId}-rim`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={metal.light} />
              <stop offset="42%" stopColor={metal.color} />
              <stop offset="100%" stopColor={metal.deep} />
            </linearGradient>
            <radialGradient id={`${reactId}-face`} cx="36%" cy="30%" r="78%">
              <stop offset="0%" stopColor={metal.color} stopOpacity="0.5" />
              <stop offset="46%" stopColor="#231e18" />
              <stop offset="100%" stopColor="#130f0b" />
            </radialGradient>
          </defs>
          {earned ? (
            <>
              <circle cx="40" cy="40" r="38" fill={`url(#${reactId}-rim)`} />
              <circle cx="40" cy="40" r="31.5" fill={`url(#${reactId}-face)`} />
              <circle cx="40" cy="40" r="31.5" fill="none" stroke={metal.light} strokeOpacity="0.35" strokeWidth="0.8" />
            </>
          ) : (
            <>
              <circle cx="40" cy="40" r="36" fill="rgb(242 229 215 / 0.03)" stroke="rgb(242 229 215 / 0.16)" strokeWidth="1.5" strokeDasharray="3 3.5" />
            </>
          )}
        </svg>
        <span className="absolute inset-0 grid place-items-center">
          {earned
            ? createElement(icon, { className: iconClass, style: { color: metal.light } })
            : <span className="grid place-items-center text-fog-500">{createElement(icon, { className: clsx(iconClass, "opacity-40") })}</span>}
        </span>
        {!earned && size !== "sm" && (
          <span className="absolute -bottom-1 left-1/2 grid size-5 -translate-x-1/2 place-items-center rounded-full border border-line bg-ink-900 text-fog-400">
            <Lock className="size-2.5" />
          </span>
        )}
      </span>
      {size !== "sm" && (
        <span className="max-w-24">
          <span className={clsx("block text-xs", earned ? "text-fog-100" : "text-fog-400")}>{badge.title}</span>
          <span className="mt-0.5 block font-mono text-[9px] uppercase tracking-[0.14em]" style={{ color: earned ? metal.color : "var(--color-fog-500)" }}>
            {earned ? badge.tier : "Not yet"}
          </span>
        </span>
      )}
    </div>
  );
}
