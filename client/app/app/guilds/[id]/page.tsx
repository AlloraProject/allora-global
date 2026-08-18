"use client";

import { use } from "react";
import { CalendarClock, MapPin } from "lucide-react";
import { useConfig, useGuild, useMe, useTemplates } from "@/lib/queries";
import { when } from "@/lib/format";
import { ModeBadge, SimulatedTag, StatusBadge } from "@/components/ui/badges";
import { Countdown } from "@/components/ui/data";
import { ErrorState, Notice, SkeletonList } from "@/components/ui/feedback";
import { GuildActions } from "@/components/app/guild/guild-actions";
import { PredictionPanel } from "@/components/app/guild/prediction-panel";
import { DecisionPanel } from "@/components/app/guild/decision-panel";
import { ParticipantsPanel } from "@/components/app/guild/participants-panel";
import { VaultPanel } from "@/components/app/guild/vault-panel";
import { OutcomePanel } from "@/components/app/guild/outcome-panel";
import { TimelinePanel } from "@/components/app/guild/timeline-panel";

export default function GuildPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const guild = useGuild(id);
  const me = useMe();
  const config = useConfig();
  const templates = useTemplates();

  if (guild.isLoading) return <SkeletonList rows={4} />;
  if (guild.error || !guild.data) return <ErrorState error={guild.error} title="Guild unavailable" onRetry={() => guild.refetch()} />;
  const g = guild.data;
  const template = templates.data?.find((t) => t.slug === g.templateSlug);
  const showDeadline = g.status === "open" && new Date(g.commitmentDeadline).getTime() > Date.now();

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-4 animate-rise">
        <div className="flex flex-wrap items-center gap-2">
          <ModeBadge mode={g.mode} />
          <StatusBadge status={g.status} />
          {g.isSimulated && <SimulatedTag />}
          <span className="text-xs text-fog-400">
            {g.templateTitle} · {g.origin === "proposal" ? "proposed" : "generated from an intent"}
            {g.isProposer ? " by you" : ""}
          </span>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold text-fog-50 md:text-3xl">{g.title}</h1>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-fog-300">
              <span className="flex items-center gap-1.5">
                <CalendarClock className="size-4 text-fog-500" /> {when(g.scheduledStart)} – {when(g.scheduledEnd)}
              </span>
              <span className="flex items-center gap-1.5">
                <MapPin className="size-4 text-fog-500" /> {g.zoneName}
              </span>
            </p>
          </div>
          {showDeadline && (
            <div className="text-right">
              <p className="eyebrow">Commitment deadline</p>
              <Countdown to={g.commitmentDeadline} className="text-xl" />
            </div>
          )}
        </div>
        {me.data && config.data && <GuildActions guild={g} me={me.data} config={config.data} />}
        {g.status === "held" && (
          <Notice tone="warn" title="Held by the decision policy">
            This candidate was not shown to the other participants. The reasons are listed under Decision policy below.
          </Notice>
        )}
      </header>

      <div className="grid gap-5 xl:grid-cols-[1.35fr_1fr]">
        <div className="flex min-w-0 flex-col gap-5">
          <PredictionPanel guild={g} threshold={template?.policy.minProbability} />
          <DecisionPanel decision={g.decision} />
          <OutcomePanel guild={g} />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <ParticipantsPanel guild={g} />
          {g.vault && <VaultPanel vault={g.vault} />}
          <TimelinePanel guild={g} />
        </div>
      </div>
    </div>
  );
}
