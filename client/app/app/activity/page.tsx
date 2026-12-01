"use client";

import Link from "next/link";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Activity, Award, CalendarCheck, Compass, Handshake, MessageSquare, Target, TrendingUp, UserPlus, Users, Wallet } from "lucide-react";
import type { ActivityDto, Page } from "@allora-global/shared/contracts";
import { api } from "@/lib/api";
import { relative, titleCase } from "@/lib/format";
import { SimulatedTag } from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { ErrorState, SkeletonList } from "@/components/ui/feedback";
import { PageHeader, Panel } from "@/components/ui/panel";
import { EmptyArt } from "@/components/social/layout";

const LABELS: Partial<Record<ActivityDto["type"], string>> = {
  "account.created": "You joined Allora Global",
  "profile.updated": "You updated your profile",
  "intent.created": "You asked for a match",
  "intent.withdrawn": "You withdrew an ask",
  "candidate.generated": "A possible group was put together for you",
  "candidate.exposed": "You were invited to a group",
  "candidate.held": "A possible group was put on hold",
  "candidate.rejected": "A possible group didn't fit everyone",
  "commitment.accepted": "You said yes",
  "commitment.declined": "You passed on an invite",
  "guild.formed": "A group came together",
  "guild.failed": "A group didn't fill",
  "guild.cancelled": "A group was cancelled",
  "guild.completed": "A group was confirmed as done",
  "guild.meeting_point": "The meeting spot was set",
  "vault.deposit": "Deposit recorded (simulated custody)",
  "outcome.recorded": "Outcome recorded",
  "outcome.finalized": "Outcome final and scored",
  "outcome.disputed": "Dispute opened",
  "wallet.verified": "You linked your Allora wallet",
  "wallet.revoked": "You unlinked your wallet",
  "operation.updated": "ALLO operation updated",
  "follow.created": "You followed someone",
  "group.created": "You started a group",
  "group.joined": "You joined a group",
  "meetup.created": "You hosted a meetup",
  "meetup.rsvp": "You RSVP'd",
  "meetup.cancelled": "A meetup was cancelled",
  "meetup.resolved": "A meetup settled",
  "call.made": "You made a call",
  "call.scored": "Your call was scored",
  "discussion.created": "You started a discussion",
  "offer.created": "You posted an offer",
  "offer.answered": "An offer was answered",
  "badge.awarded": "You earned a badge",
  "level.reached": "You reached a new level",
};

function iconFor(type: string) {
  if (type.startsWith("intent") || type.startsWith("candidate") || type.startsWith("commitment") || type.startsWith("guild")) return Compass;
  if (type.startsWith("wallet") || type.startsWith("operation") || type.startsWith("vault")) return Wallet;
  if (type.startsWith("follow")) return UserPlus;
  if (type.startsWith("group")) return Users;
  if (type.startsWith("meetup")) return CalendarCheck;
  if (type.startsWith("call")) return Target;
  if (type.startsWith("discussion")) return MessageSquare;
  if (type.startsWith("offer")) return Handshake;
  if (type.startsWith("badge")) return Award;
  if (type.startsWith("level")) return TrendingUp;
  return Activity;
}

function hrefFor(e: ActivityDto): string | null {
  const slug = typeof e.payload.slug === "string" ? e.payload.slug : null;
  const handle = typeof e.payload.handle === "string" ? e.payload.handle : null;
  switch (e.subjectType) {
    case "candidate":
      return `/app/guilds/${e.subjectId}`;
    case "intent":
      return "/app/intents";
    case "wallet":
    case "operation":
      return "/app/wallet";
    case "meetup":
      return `/app/meetups/${e.subjectId}`;
    case "discussion":
      return `/app/discussions/${e.subjectId}`;
    case "group":
      return slug ? `/app/groups/${slug}` : "/app/groups";
    case "offer":
      return "/app/offers?tab=posts";
    case "user":
    case "profile":
      return handle ? `/app/u/${handle}` : null;
    default:
      return null;
  }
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
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <PageHeader eyebrow="You" title="Your activity" description="Everything you've done here, newest first: plans, calls, groups, matches and wallet." />
      {!feed.isLoading && items.length === 0 && <EmptyArt art="shield" title="Nothing yet" description="Host a meetup, make a call or join a group, and it shows up here." />}
      {(feed.isLoading || items.length > 0) && (
        <Panel>
          {feed.isLoading && <SkeletonList rows={4} />}
          {feed.error && <ErrorState error={feed.error} onRetry={() => feed.refetch()} />}
          <ol className="flex flex-col divide-y divide-ink-700/60">
            {items.map((e) => {
              const href = hrefFor(e);
              const title =
                typeof e.payload.title === "string" ? e.payload.title : typeof e.payload.handle === "string" ? `@${e.payload.handle}` : typeof e.payload.level === "number" ? `Level ${e.payload.level}` : null;
              const Icon = iconFor(e.type);
              const body = (
                <div className="flex items-center gap-3 py-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ink-750 text-signal-300">
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-fog-100">
                      {LABELS[e.type] ?? titleCase(e.type)} {e.isSimulated && <SimulatedTag label="sim" />}
                    </p>
                    {title && <p className="truncate text-sm text-fog-400">{title}</p>}
                  </div>
                  <time className="shrink-0 text-xs text-fog-500" dateTime={e.createdAt}>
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
      )}
    </div>
  );
}
