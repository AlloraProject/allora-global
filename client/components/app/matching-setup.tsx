import { Settings2 } from "lucide-react";
import { ILLUSTRATIONS } from "@allora-global/shared/social";
import { ButtonLink } from "@/components/ui/button";

/** Shown on AI matching pages until the member has picked an area and roles. */
export function MatchingSetup() {
  return (
    <div className="card flex flex-col items-center gap-6 p-8 text-center md:flex-row md:text-left">
      <img src={ILLUSTRATIONS.globe} alt="" className="size-32 shrink-0 rounded-[28px] object-cover" style={{ animation: "float 6s ease-in-out infinite" }} />
      <div className="flex-1">
        <p className="font-display text-2xl font-semibold text-fog-50">Set up AI matching in a minute</p>
        <p className="mt-2 max-w-xl text-fog-300">
          Pick the area you&apos;re happy to meet in, how far you&apos;ll travel, and the roles you like to fill (player, host, teacher, note taker…). Then the network can put you in small groups that fit.
        </p>
      </div>
      <ButtonLink href="/app/settings?tab=matching" size="lg" icon={<Settings2 className="size-5" />}>
        Set up matching
      </ButtonLink>
    </div>
  );
}
