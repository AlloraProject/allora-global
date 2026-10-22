import clsx from "clsx";
import type { EarnedBadgeDto } from "@allora-global/shared/contracts";
import { iconByName } from "@/lib/icons";

const TIER = {
  bronze: "from-[#e0a46a] to-[#8a5a2b]",
  silver: "from-[#eef2f8] to-[#8a96aa]",
  gold: "from-[#ffe1a0] to-[#d4952a]",
} as const;

export function BadgeMedal({ badge, size = "md" }: { badge: EarnedBadgeDto; size?: "sm" | "md" | "lg" }) {
  const Icon = iconByName(badge.icon);
  const earned = Boolean(badge.awardedAt);
  const box = size === "sm" ? "size-10" : size === "lg" ? "size-20" : "size-14";
  const icon = size === "sm" ? "size-4" : size === "lg" ? "size-8" : "size-6";
  return (
    <div className={clsx("flex flex-col items-center gap-2 text-center", !earned && "opacity-45 grayscale")} title={`${badge.title}: ${badge.description}`}>
      <span className={clsx("grid place-items-center rounded-full bg-gradient-to-br p-[3px] shadow-[0_10px_24px_-10px_rgb(0_0_0/0.8)]", TIER[badge.tier], box)}>
        <span className="grid size-full place-items-center rounded-full bg-ink-900/85">
          <Icon className={clsx(icon, earned ? "text-fog-50" : "text-fog-400")} />
        </span>
      </span>
      {size !== "sm" && (
        <span className="max-w-24">
          <span className="block text-xs font-semibold text-fog-100">{badge.title}</span>
          <span className="block text-[10px] capitalize text-fog-500">{earned ? badge.tier : "locked"}</span>
        </span>
      )}
    </div>
  );
}
