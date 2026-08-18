"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Inbox } from "lucide-react";
import { Suspense } from "react";
import { useGuilds } from "@/lib/queries";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/panel";
import { Tabs } from "@/components/ui/tabs";
import { GuildCard } from "@/components/app/guild-card";

const VIEWS = ["invitations", "forming", "active", "past"] as const;
type View = (typeof VIEWS)[number];
const EMPTY: Record<View, { title: string; description: string }> = {
  invitations: { title: "No open invitations", description: "When the policy exposes a guild that includes you, it appears here with a deadline." },
  forming: { title: "Nothing forming", description: "Guilds you committed to or proposed show here until they reach quorum or the deadline passes." },
  active: { title: "No formed guilds yet", description: "Formed guilds reveal their meeting point to committed participants." },
  past: { title: "No history yet", description: "Completed, failed, held and cancelled guilds are kept here with their outcomes." },
};

function GuildsView() {
  const params = useSearchParams();
  const router = useRouter();
  const view = (VIEWS as readonly string[]).includes(params.get("view") ?? "") ? (params.get("view") as View) : "invitations";
  const guilds = useGuilds(view);
  const invitations = useGuilds("invitations");
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Application plane"
        title="Guilds"
        description="Every candidate includes its formation prediction, the policy decision, and who has committed."
        actions={<ButtonLink href="/app/propose">Propose a guild</ButtonLink>}
      />
      <Tabs
        label="Guild views"
        value={view}
        onChange={(v) => router.replace(`/app/guilds?view=${v}`)}
        items={VIEWS.map((v) => ({ value: v, label: v[0]!.toUpperCase() + v.slice(1), count: v === "invitations" ? invitations.data?.length : undefined }))}
      />
      <div role="tabpanel" aria-label={view}>
        {guilds.isLoading && <SkeletonList rows={3} />}
        {guilds.error && <ErrorState error={guilds.error} onRetry={() => guilds.refetch()} />}
        {guilds.data && guilds.data.length === 0 && <EmptyState icon={<Inbox className="size-6" />} {...EMPTY[view]} />}
        <div className="grid gap-3 xl:grid-cols-2">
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
