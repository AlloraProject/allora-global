import Link from "next/link";
import { CalendarClock, MapPin, Sparkles, Users } from "lucide-react";
import type { GuildSummaryDto } from "@allora-global/shared/contracts";
import { COVERS, coverFor } from "@allora-global/shared/social";
import { Badge, SimulatedTag, StatusBadge } from "@/components/ui/badges";
import { Countdown } from "@/components/ui/data";
import { ModeTag } from "@/components/social/cards";
import { ChancePill, FillBar } from "@/components/social/meters";
import { titleCase, when } from "@/lib/format";

const pickLabel: Partial<Record<string, string>> = { expose: "Picked for you", explore: "Wildcard pick", hold: "On hold" };

/** A small group the matcher put together, with its chance of coming together. */
export function GuildCard({ guild }: { guild: GuildSummaryDto }) {
  const invited = guild.mySlotStatus === "invited" && (guild.status === "open" || guild.status === "formed");
  const pick = guild.decisionAction ? pickLabel[guild.decisionAction] : undefined;
  return (
    <Link href={`/app/guilds/${guild.id}`} className="card card-hover group flex flex-col">
      <div className="cover aspect-[16/7]">
        <img src={COVERS[coverFor([], guild.mode)]} alt="" loading="lazy" />
        <div className="absolute left-3 top-3 z-10 flex flex-wrap gap-1.5">
          <ModeTag mode={guild.mode} />
          {guild.isSimulated && <SimulatedTag />}
        </div>
        {guild.probability !== null && <ChancePill value={guild.probability} className="absolute right-3 top-3 z-10" />}
        <div className="absolute inset-x-3 bottom-3 z-10">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ember-200">{when(guild.scheduledStart)}</p>
          <h3 className="mt-0.5 line-clamp-2 font-display text-lg font-semibold leading-tight text-white">{guild.title}</h3>
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge status={guild.status} />
          {pick && (
            <span className="inline-flex items-center gap-1 rounded-full bg-pulse-500/15 px-2 py-0.5 text-[11px] font-medium text-pulse-200">
              <Sparkles className="size-3" /> {pick}
            </span>
          )}
          {guild.isMaterial && <Badge tone="pulse">Paid{guild.vaultState ? ` · ${titleCase(guild.vaultState)}` : ""}</Badge>}
        </div>
        <div className="flex flex-col gap-1.5 text-xs text-fog-300">
          <span className="flex items-center gap-1.5">
            <MapPin className="size-3.5 text-fog-500" /> {guild.placeLabel}
          </span>
          <span className="flex items-center gap-1.5">
            <CalendarClock className="size-3.5 text-fog-500" /> {guild.templateTitle}
          </span>
          {guild.myRole && (
            <span className="flex items-center gap-1.5">
              <Users className="size-3.5 text-fog-500" /> You&apos;d be the {titleCase(guild.myRole)}
            </span>
          )}
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="text-fog-200">
              <span className="num font-semibold text-fog-50">{guild.committed}</span> of <span className="num">{guild.required}</span> said yes
            </span>
            {invited && (
              <span className="text-ember-300">
                answer in <Countdown to={guild.commitmentDeadline} className="font-semibold" />
              </span>
            )}
          </div>
          <FillBar going={guild.committed} min={guild.required} capacity={guild.required} />
        </div>
      </div>
    </Link>
  );
}
