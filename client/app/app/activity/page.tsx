"use client";

import Link from "next/link";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Activity } from "lucide-react";
import type { ActivityDto, Page } from "@allora-global/shared/contracts";
import { api } from "@/lib/api";
import { relative, titleCase } from "@/lib/format";
import { SimulatedTag } from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/feedback";
import { PageHeader, Panel } from "@/components/ui/panel";

const LABELS: Partial<Record<ActivityDto["type"], string>> = {
  "account.created": "Account created",
  "profile.updated": "Profile and boundaries updated",
  "intent.created": "Intent posted",
  "intent.withdrawn": "Intent withdrawn",
  "candidate.generated": "Candidate generated for you",
  "candidate.exposed": "Invited to a guild",
  "candidate.held": "Candidate held by the policy",
  "candidate.rejected": "Candidate failed a hard predicate",
  "commitment.accepted": "Commitment recorded",
  "commitment.declined": "Invitation declined",
  "guild.formed": "Guild formed",
  "guild.failed": "Guild did not form",
  "guild.cancelled": "Guild cancelled",
  "guild.completed": "Completion evidence recorded",
  "vault.deposit": "Vault deposit (simulated custody)",
  "outcome.recorded": "Outcome recorded",
  "outcome.finalized": "Outcome final and scored",
  "outcome.disputed": "Dispute opened",
  "wallet.verified": "Wallet verified",
  "wallet.revoked": "Wallet unlinked",
  "operation.updated": "ALLO operation updated",
};

function hrefFor(e: ActivityDto) {
  if (e.subjectType === "candidate") return `/app/guilds/${e.subjectId}`;
  if (e.subjectType === "intent") return "/app/intents";
  if (e.subjectType === "wallet" || e.subjectType === "operation") return "/app/wallet";
  return null;
}

export default function ActivityPage() {
  const feed = useInfiniteQuery({
    queryKey: ["activity", "feed"],
    queryFn: ({ pageParam }) => api<Page<ActivityDto>>(`/api/activity?limit=30${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ""}`),
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchInterval: 20_000,
  });
  const items = feed.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <div className="flex flex-col gap-5">
      <PageHeader eyebrow="Audit" title="Activity" description="Everything that happened to your account, intents, guilds and wallet, newest first." />
      <Panel>
        {feed.isLoading && <SkeletonList rows={4} />}
        {feed.error && <ErrorState error={feed.error} onRetry={() => feed.refetch()} />}
        {!feed.isLoading && items.length === 0 && <EmptyState icon={<Activity className="size-6" />} title="No activity yet" />}
        <ol className="flex flex-col divide-y divide-ink-800">
          {items.map((e) => {
            const href = hrefFor(e);
            const title = (e.payload.title as string | undefined) ?? null;
            const body = (
              <div className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-sm text-fog-100">
                    {LABELS[e.type] ?? titleCase(e.type)} {e.isSimulated && <SimulatedTag label="sim" />}
                  </p>
                  {title && <p className="truncate text-xs text-fog-400">{title}</p>}
                </div>
                <time className="num shrink-0 text-xs text-fog-500" dateTime={e.createdAt}>
                  {relative(e.createdAt)}
                </time>
              </div>
            );
            return (
              <li key={e.id}>
                {href ? (
                  <Link href={href} className="block rounded-lg px-2 hover:bg-ink-800/60">
                    {body}
                  </Link>
                ) : (
                  <div className="px-2">{body}</div>
                )}
              </li>
            );
          })}
        </ol>
        {feed.hasNextPage && (
          <div className="mt-4">
            <Button variant="secondary" size="sm" onClick={() => feed.fetchNextPage()} loading={feed.isFetchingNextPage}>
              Load more
            </Button>
          </div>
        )}
      </Panel>
    </div>
  );
}
