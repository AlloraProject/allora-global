"use client";

import Link from "next/link";
import { ArrowRight, Compass, Inbox, Sparkles, Wallet } from "lucide-react";
import { useMemo, useState } from "react";
import { GUILD_MODES, MODE_LABELS } from "@allora-global/shared/domain";
import { portraitFileForSeed, portraitUrl } from "@allora-global/shared/field";
import { useGuilds, useIntents, useMe, useTerritory, useTopic } from "@/lib/queries";
import { fixed, pct } from "@/lib/format";
import { Territory } from "@/components/three/Territory";
import type { LiquidityMarker } from "@/components/three/liquidity-markers";
import type { TerritoryArc } from "@/components/three/Territory";
import { ButtonLink } from "@/components/ui/button";
import { modeColorVar } from "@/components/ui/badges";
import { Stat } from "@/components/ui/data";
import { EmptyState, Skeleton, SkeletonList } from "@/components/ui/feedback";
import { PageHeader, Panel, PanelHeader } from "@/components/ui/panel";
import { GuildCard } from "@/components/app/guild-card";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export default function OverviewPage() {
  const me = useMe();
  const territory = useTerritory();
  const invitations = useGuilds("invitations");
  const forming = useGuilds("forming");
  const active = useGuilds("active");
  const intents = useIntents();
  const topic = useTopic("all");
  const [zoneId, setZoneId] = useState<string | null>(null);
  const selectedZone = territory.data?.zones.find((z) => z.id === (zoneId ?? me.data?.profile?.homeZoneId));
  const scene = useMemo(() => {
    const zones = territory.data?.zones ?? [];
    const markers: LiquidityMarker[] = [];
    const arcs: TerritoryArc[] = [];
    const homeId = me.data?.profile?.homeZoneId;
    const home = zones.find((zone) => zone.id === homeId);
    if (home && me.data?.profile?.portrait) {
      markers.push({
        id: "you",
        zoneId: home.id,
        q: home.q,
        r: home.r,
        kind: "you",
        label: `You, ${home.name}`,
        portrait: me.data.profile.portrait,
        offset: 0,
      });
    }
    const openings = [...(invitations.data ?? []), ...(forming.data ?? [])].filter((guild) => guild.committed < guild.required);
    openings.forEach((guild, index) => {
      const zone = zones.find((item) => item.name === guild.zoneName);
      if (!zone) return;
      markers.push({
        id: `opening-${guild.id}`,
        zoneId: zone.id,
        q: zone.q,
        r: zone.r,
        kind: "opening",
        label: `${guild.title}, ${Math.max(0, guild.required - guild.committed)} seats open`,
        portrait: me.data?.profile?.portrait,
        offset: index + 1,
      });
      if (home) arcs.push({ fromZoneId: home.id, toZoneId: zone.id, mode: guild.mode });
    });
    for (const zone of zones) {
      if (zone.activityBucket === "many") {
        markers.push({ id: `crowd-${zone.id}`, zoneId: zone.id, q: zone.q, r: zone.r, kind: "cluster", label: `More than 10 people in ${zone.name}`, count: 10, offset: 2 });
        continue;
      }
      const count = zone.activityBucket === "few" ? 2 : zone.activityBucket === "some" ? 4 : 0;
      for (let index = 0; index < count; index += 1) {
        markers.push({
          id: `person-${zone.id}-${index}`,
          zoneId: zone.id,
          q: zone.q,
          r: zone.r,
          kind: "person",
          label: `Person gathering in ${zone.name}`,
          portrait: portraitUrl(portraitFileForSeed(`${zone.id}:${index}`)),
          offset: index + 3,
        });
      }
    }
    return { markers, arcs };
  }, [territory.data?.zones, me.data?.profile, invitations.data, forming.data]);
  const activeIntents = intents.data?.filter((i) => i.status === "active") ?? [];
  const topWorkers = [...(topic.data?.workers ?? [])].sort((a, b) => b.nextWeight - a.nextWeight).slice(0, 3);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow={territory.data?.name ?? "Pilot territory"}
        title={`${greeting()}, ${me.data?.profile?.displayName ?? me.data?.user.name ?? ""}`}
        description="Your invitations, the guilds you are forming, and where local liquidity is building."
        actions={
          <>
            <ButtonLink href="/app/intents?new=1" icon={<Compass className="size-4" />}>
              New intent
            </ButtonLink>
            <ButtonLink href="/app/propose" variant="secondary" icon={<Sparkles className="size-4" />}>
              Propose
            </ButtonLink>
          </>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[1.25fr_1fr]">
        <Panel>
          <PanelHeader
            title="Invitations waiting for you"
            description="Respond before the deadline; unanswered invitations expire and count against formation."
            actions={
              <Link href="/app/guilds?view=invitations" className="link text-xs">
                All guilds
              </Link>
            }
          />
          {invitations.isLoading && <SkeletonList rows={2} />}
          {invitations.data?.length === 0 && (
            <EmptyState
              icon={<Inbox className="size-6" />}
              title="No invitations right now"
              description={activeIntents.length ? "Your intents are in the pool; new candidates appear here when the policy exposes them." : "Post an intent so the formation engine can include you."}
              action={!activeIntents.length && <ButtonLink href="/app/intents?new=1" size="sm">Post an intent</ButtonLink>}
            />
          )}
          <div className="flex flex-col gap-3">
            {invitations.data?.slice(0, 4).map((g) => (
              <GuildCard key={g.id} guild={g} />
            ))}
          </div>
        </Panel>

        <Panel className="flex flex-col">
          <PanelHeader title="Local liquidity" description="Turn the map. You and each opening pulse. Other people use the same portrait and mark. A group means more than 10 on that point." />
          <div className="relative aspect-[4/3] overflow-hidden rounded-[12px] border border-ink-750">
            {territory.data ? (
              <Territory zones={territory.data.zones} arcs={scene.arcs} markers={scene.markers} selectedZoneId={selectedZone?.id} onSelectZone={setZoneId} />
            ) : (
              <Skeleton className="h-full w-full" />
            )}
          </div>
          <ol className="mt-3 grid gap-1 text-xs text-fog-300">
            <li>1. Select a zone.</li>
            <li>2. If it is marked You, post an intent for what you can offer.</li>
            <li>3. If it is marked Opening, open that guild and take the seat.</li>
          </ol>
          {selectedZone && (
            <div className="mt-4">
              <div className="mb-2 flex items-baseline justify-between">
                <p className="font-medium text-fog-50">{selectedZone.name}</p>
                <p className="num text-sm text-signal-300">n_eff {fixed(selectedZone.liquidity.total, 2)}</p>
              </div>
              <ul className="grid grid-cols-5 gap-2">
                {GUILD_MODES.map((m) => (
                  <li key={m} className="text-center">
                    <div className="mx-auto flex h-14 w-full items-end overflow-hidden rounded-md bg-ink-800">
                      <div
                        className="w-full rounded-md"
                        style={{
                          height: `${Math.min(100, (selectedZone.liquidity.byMode[m] / Math.max(0.01, selectedZone.liquidity.total)) * 100)}%`,
                          background: modeColorVar(m),
                        }}
                      />
                    </div>
                    <span className="mt-1 block text-[10px] text-fog-400">{MODE_LABELS[m]}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.25fr_1fr]">
        <Panel>
          <PanelHeader title="Forming and active" description="Guilds you proposed or committed to." />
          {(forming.isLoading || active.isLoading) && <SkeletonList rows={2} />}
          {forming.data && active.data && forming.data.length + active.data.length === 0 && <EmptyState title="Nothing in progress" description="Commit to an invitation or propose a guild." />}
          <div className="grid gap-3">
            {[...(active.data ?? []), ...(forming.data ?? [])].slice(0, 6).map((g) => (
              <GuildCard key={g.id} guild={g} />
            ))}
          </div>
        </Panel>
        <div className="flex flex-col gap-5">
          <Panel>
            <PanelHeader
              title="Formation topic"
              actions={
                <Link href="/app/intelligence" className="link text-xs">
                  Details <ArrowRight className="inline size-3" />
                </Link>
              }
            />
            <div className="grid grid-cols-3 gap-4">
              <Stat label="Scored" value={topic.data?.resolvedCount ?? "…"} />
              <Stat label="Network loss" value={topic.data?.networkLoss ? fixed(topic.data.networkLoss, 3) : "–"} tone="signal" hint="EMA of Brier" />
              <Stat label="Workers" value={topic.data ? `${topic.data.workers.filter((w) => w.kind === "inferer").length}+${topic.data.workers.filter((w) => w.kind === "forecaster").length}` : "…"} />
            </div>
            <ul className="mt-4 flex flex-col gap-1.5 text-xs">
              {topWorkers.map((w) => (
                <li key={w.key} className="flex justify-between gap-2">
                  <span className="truncate text-fog-300">{w.name}</span>
                  <span className="num text-signal-300">{pct(w.nextWeight, 1)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] text-fog-500">Highest next-epoch weights from current regrets.</p>
          </Panel>
          <Panel>
            <PanelHeader title="Wallet" />
            {me.data?.wallet ? (
              <p className="text-sm text-fog-300">
                Verified <span className="num text-pulse-300">{me.data.wallet.address.slice(0, 14)}…</span> via {me.data.wallet.provider}. Paid guilds and inference-fee payments are enabled.
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                <p className="text-sm text-fog-300">Free guilds need no wallet. Paid guilds, vault deposits and inference fees require a verified Allora wallet.</p>
                <ButtonLink href="/app/wallet" variant="pulse" size="sm" icon={<Wallet className="size-4" />}>
                  Verify a wallet
                </ButtonLink>
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
