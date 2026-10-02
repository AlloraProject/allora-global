"use client";

import Link from "next/link";
import { ArrowRight, Compass, Inbox, Sparkles, Wallet } from "lucide-react";
import { useGuilds, useIntents, useMe, useTopic } from "@/lib/queries";
import { fixed, pct } from "@/lib/format";
import { Earth } from "@/components/three/Earth";
import { ButtonLink } from "@/components/ui/button";
import { Stat } from "@/components/ui/data";
import { EmptyState, SkeletonList } from "@/components/ui/feedback";
import { PageHeader, Panel, PanelHeader } from "@/components/ui/panel";
import { GuildCard } from "@/components/app/guild-card";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export default function OverviewPage() {
  const me = useMe();
  const invitations = useGuilds("invitations");
  const forming = useGuilds("forming");
  const active = useGuilds("active");
  const intents = useIntents();
  const topic = useTopic("all");
  const activeIntents = intents.data?.filter((i) => i.status === "active") ?? [];
  const topWorkers = [...(topic.data?.workers ?? [])].sort((a, b) => b.nextWeight - a.nextWeight).slice(0, 3);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="On Earth"
        title={`${greeting()}, ${me.data?.profile?.displayName ?? me.data?.user.name ?? ""}`}
        description="Your invitations, the guilds you are forming, and the people standing on Earth."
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
          <PanelHeader title="People on Earth" description="Drag to look around. More than 10 people in one place stay a group until you move closer. Select someone to see their status, message them, or send an event." />
          <div className="relative aspect-[4/3] overflow-hidden rounded-[12px] border border-ink-750">
            <Earth interactive />
          </div>
          <ol className="mt-3 grid gap-1 text-xs text-fog-300">
            <li>1. Save your device location in settings so you appear here.</li>
            <li>2. Drag until the region is in front of you. The globe does not turn on its own.</li>
            <li>3. Select a person or a group. Message them, or send an event, when they have an account.</li>
          </ol>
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
