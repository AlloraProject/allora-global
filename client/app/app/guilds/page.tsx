"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, MessageSquareText, Sparkles, UsersRound } from "lucide-react";
import { Suspense } from "react";
import { SCENES } from "@allora-global/shared/social";
import { useGuilds, useMe } from "@/lib/queries";
import { MatchingSetup } from "@/components/app/matching-setup";
import { ButtonLink } from "@/components/ui/button";
import { ErrorState, SkeletonList } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/panel";
import { Tabs } from "@/components/ui/tabs";
import { GuildCard } from "@/components/app/guild-card";
import { EmptyArt } from "@/components/social/layout";

const VIEWS = ["invitations", "forming", "active", "past"] as const;
type View = (typeof VIEWS)[number];
const LABELS: Record<View, string> = { invitations: "Invites", forming: "Filling up", active: "Happening", past: "Past" };
const EMPTY: Record<View, { title: string; description: string }> = {
  invitations: { title: "No invites right now", description: "Ask for a match and the network will look for a small group that fits your time, place and what you're up for." },
  forming: { title: "Nothing filling up", description: "Groups you said yes to, or composed yourself, wait here until everyone needed says yes." },
  active: { title: "Nothing happening yet", description: "Once a group comes together, the meeting point unlocks for everyone in it." },
  past: { title: "No history yet", description: "Finished, cancelled and unfilled groups are kept here with how they turned out." },
};

const STEPS = [
  { icon: MessageSquareText, title: "Ask", text: "Say what you're up for, when, and how far you'll go." },
  { icon: Sparkles, title: "Get matched", text: "The network composes small groups and forecasts which will come together." },
  { icon: CheckCircle2, title: "Say yes", text: "Everyone needed says yes before the timer runs out. Then it's on." },
];

function GuildsView() {
  const params = useSearchParams();
  const router = useRouter();
  const view = (VIEWS as readonly string[]).includes(params.get("view") ?? "") ? (params.get("view") as View) : "invitations";
  const me = useMe();
  const guilds = useGuilds(view);
  const invitations = useGuilds("invitations");
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        image={SCENES.social}
        eyebrow="AI matching"
        title={<>Your <span className="text-gradient">matches</span></>}
        description="Small groups the network put together around what you asked for. Each one shows its chance of coming together, so you spend your evenings on plans that happen."
        actions={
          <>
            <ButtonLink href="/app/intents?new=1" size="lg" icon={<MessageSquareText className="size-5" />}>
              Ask for a match
            </ButtonLink>
            <ButtonLink href="/app/propose" size="lg" variant="secondary" icon={<UsersRound className="size-5" />}>
              Compose a group
            </ButtonLink>
          </>
        }
      />
      {me.data && !me.data.matchingReady && <MatchingSetup />}
      <div className="grid gap-3 md:grid-cols-3">
        {STEPS.map((step, index) => (
          <div key={step.title} className="card flex items-start gap-3 p-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-signal-400/15 text-signal-300">
              <step.icon className="size-5" />
            </span>
            <span>
              <span className="block font-display font-semibold text-fog-50">
                {index + 1}. {step.title}
              </span>
              <span className="block text-sm text-fog-400">{step.text}</span>
            </span>
          </div>
        ))}
      </div>
      <Tabs
        label="Match views"
        value={view}
        onChange={(v) => router.replace(`/app/guilds?view=${v}`)}
        items={VIEWS.map((v) => ({ value: v, label: LABELS[v], count: v === "invitations" ? invitations.data?.length : undefined }))}
      />
      <div role="tabpanel" aria-label={LABELS[view]}>
        {guilds.isLoading && <SkeletonList rows={3} />}
        {guilds.error && <ErrorState error={guilds.error} onRetry={() => guilds.refetch()} />}
        {guilds.data && guilds.data.length === 0 && <EmptyArt art="globe" {...EMPTY[view]} action={view === "invitations" ? <ButtonLink href="/app/intents?new=1">Ask for a match</ButtonLink> : undefined} />}
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {guilds.data?.map((g) => (
            <GuildCard key={g.id} guild={g} />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function GuildsPage() {
  return (
    <Suspense fallback={<SkeletonList rows={3} />}>
      <GuildsView />
    </Suspense>
  );
}
