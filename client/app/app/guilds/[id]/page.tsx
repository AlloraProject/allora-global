"use client";

import { use } from "react";
import { CalendarClock, MapPin } from "lucide-react";
import { useConfig, useGuild, useMe, useTemplates } from "@/lib/queries";
import { when } from "@/lib/format";
import { COVERS, coverFor } from "@allora-global/shared/social";
import { SimulatedTag, StatusBadge } from "@/components/ui/badges";
import { ModeTag } from "@/components/social/cards";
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
  if (guild.error || !guild.data) return <ErrorState error={guild.error} title="This group isn't available" onRetry={() => guild.refetch()} />;
  const g = guild.data;
  const template = templates.data?.find((t) => t.slug === g.templateSlug);
  const showDeadline = g.status === "open";

  return (
    <div className="flex flex-col gap-6">
      <header className="relative overflow-hidden rounded-[28px] border border-ink-700 animate-rise">
        <img src={COVERS[coverFor([], g.mode)]} alt="" className="absolute inset-0 size-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/75 to-ink-950/20" />
        <div className="relative flex min-h-[300px] flex-col justify-end gap-4 p-6 md:p-10">
          <div className="flex flex-wrap items-center gap-2">
            <ModeTag mode={g.mode} />
            <StatusBadge status={g.status} />
            {g.isSimulated && <SimulatedTag />}
            <span className="text-xs text-fog-200">
              {g.templateTitle} · {g.origin === "proposal" ? (g.isProposer ? "composed by you" : "composed by a member") : "matched from people's asks"}
            </span>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <h1 className="font-display text-3xl font-bold leading-tight text-white md:text-5xl">{g.title}</h1>
              <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-fog-100">
                <span className="flex items-center gap-1.5">
                  <CalendarClock className="size-4 text-ember-300" /> {when(g.scheduledStart)} – {when(g.scheduledEnd)}
                </span>
                <span className="flex items-center gap-1.5">
                  <MapPin className="size-4 text-ember-300" /> {g.placeLabel}
                </span>
              </p>
            </div>
            {showDeadline && (
              <div className="glass rounded-[16px] px-4 py-3 text-right">
                <p className="eyebrow">Answer within</p>
                <Countdown to={g.commitmentDeadline} className="font-display text-2xl font-bold text-white" />
              </div>
            )}
          </div>
        </div>
      </header>
      {me.data && config.data && <GuildActions guild={g} me={me.data} config={config.data} />}
      {g.status === "held" && (
        <Notice tone="warn" title="On hold">
          This group hasn&apos;t been shown to the others yet. See “Why this group” below.
        </Notice>
      )}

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
