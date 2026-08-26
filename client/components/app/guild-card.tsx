import Link from "next/link";
import { CalendarClock, MapPin, Users } from "lucide-react";
import type { GuildSummaryDto } from "@allora-global/shared/contracts";
import { Badge, ModeBadge, SimulatedTag, StatusBadge } from "@/components/ui/badges";
import { Countdown, ProbabilityMeter } from "@/components/ui/data";
import { when } from "@/lib/format";

const decisionLabel: Record<string, string> = { expose: "exposed", explore: "explored (ε)", hold: "held", reject: "ineligible" };

export function GuildCard({ guild }: { guild: GuildSummaryDto }) {
  const invited = guild.mySlotStatus === "invited" && (guild.status === "open" || guild.status === "formed");
  return (
    <Link
      href={`/app/guilds/${guild.id}`}
      className="panel group flex flex-col gap-4 p-4 transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-ink-500 focus-visible:-translate-y-0.5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
            <ModeBadge mode={guild.mode} />
            <StatusBadge status={guild.status} />
            {guild.isMaterial && <Badge tone="pulse">Vault{guild.vaultState ? `: ${guild.vaultState}` : ""}</Badge>}
            {guild.isSimulated && <SimulatedTag />}
          </div>
          <h3 className="truncate font-semibold text-fog-50 group-hover:text-ember-200">{guild.title}</h3>
        </div>
        {invited && (
          <div className="ml-auto text-right">
            <p className="eyebrow">Respond within</p>
            <Countdown to={guild.commitmentDeadline} className="text-sm" />
          </div>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <div className="flex flex-col gap-1.5 text-xs text-fog-300">
          <span className="flex items-center gap-1.5">
            <CalendarClock className="size-3.5 text-fog-500" /> {when(guild.scheduledStart)}
          </span>
          <span className="flex items-center gap-1.5">
            <MapPin className="size-3.5 text-fog-500" /> {guild.zoneName}
          </span>
          <span className="flex items-center gap-1.5">
            <Users className="size-3.5 text-fog-500" />
            <span className="num">
              {guild.committed}/{guild.required}
            </span>{" "}
            committed{guild.myRole ? ` · you: ${guild.myRole} (${guild.mySlotStatus})` : ""}
          </span>
        </div>
        <div className="w-full sm:w-44">
          <ProbabilityMeter value={guild.probability} low={guild.ciLow} high={guild.ciHigh} size="sm" />
          {guild.decisionAction && <p className="mt-1 text-[11px] text-fog-500">policy: {decisionLabel[guild.decisionAction]}</p>}
        </div>
      </div>
    </Link>
  );
}
