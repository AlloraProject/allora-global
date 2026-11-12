"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { CalendarPlus } from "lucide-react";
import { Suspense, useState } from "react";
import { GUILD_MODES, MODE_LABELS, type GuildMode } from "@allora-global/shared/domain";
import { SCENES } from "@allora-global/shared/social";
import { useMe } from "@/lib/queries";
import { useMeetups, type MeetupParams } from "@/lib/social";
import { Button, ButtonLink } from "@/components/ui/button";
import { SkeletonList } from "@/components/ui/feedback";
import { MeetupCard } from "@/components/social/cards";
import { EmptyArt, PageHero, SearchInput, Segmented } from "@/components/social/layout";
import clsx from "clsx";

type When = "upcoming" | "week" | "past";
type Sort = "soon" | "likely" | "close" | "new";
type Mine = "all" | "going" | "hosting" | "calls";

function pick<T extends string, F>(value: string | null, allowed: readonly T[], fallback: F): T | F {
  return value !== null && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

function Meetups() {
  const me = useMe();
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [when, setWhen] = useState<When>(pick<When, When>(params.get("when"), ["upcoming", "week", "past"], "upcoming"));
  const [sort, setSort] = useState<Sort>(pick<Sort, Sort>(params.get("sort"), ["soon", "likely", "close", "new"], "soon"));
  const [mode, setMode] = useState<GuildMode | null>(pick(params.get("mode"), GUILD_MODES, null));
  const [mine, setMine] = useState<Mine>(pick<Mine, Mine>(params.get("mine"), ["all", "going", "hosting", "calls"], "all"));
  const [page, setPage] = useState(1);
  const query: MeetupParams = { q: q || undefined, when, sort: when === "past" ? undefined : sort, mode: mode ?? undefined, mine: mine === "all" ? undefined : mine, page, limit: 18 };
  const meetups = useMeetups(query, { refetchInterval: 20_000 });
  const reset = () => setPage(1);
  return (
    <div>
      <PageHero
        eyebrow="Meetups"
        title={<>Plans with a <span className="text-gradient">live chance</span> of happening.</>}
        description="Every plan needs a minimum. Watch the odds move as people commit, and join the ones that will happen."
        image={SCENES.play}
        actions={
          <ButtonLink href="/app/meetups/new" size="lg" icon={<CalendarPlus className="size-5" />}>
            Host a meetup
          </ButtonLink>
        }
      >
        <SearchInput value={q} onChange={(value) => { setQ(value); reset(); router.replace(value ? `/app/meetups?q=${encodeURIComponent(value)}` : "/app/meetups"); }} placeholder="Search by title, place or city" className="max-w-xl" />
      </PageHero>
      <div className="mb-5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented
            label="When"
            value={when}
            onChange={(value) => { setWhen(value); reset(); }}
            items={[
              { value: "upcoming", label: "Upcoming" },
              { value: "week", label: "This week" },
              { value: "past", label: "Past" },
            ]}
          />
          {when !== "past" && (
            <Segmented
              label="Sort"
              value={sort}
              onChange={(value) => { setSort(value); reset(); }}
              items={[
                { value: "soon", label: "Soonest" },
                { value: "likely", label: "Most likely" },
                { value: "close", label: "Almost there" },
                { value: "new", label: "Newest" },
              ]}
            />
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => { setMode(null); reset(); }} className={clsx("rounded-full border px-3 py-1.5 text-sm", mode === null ? "border-fog-50 bg-fog-50 text-ink-950" : "border-ink-600 text-fog-300 hover:text-fog-50")}>
            All kinds
          </button>
          {GUILD_MODES.map((value) => (
            <button key={value} type="button" onClick={() => { setMode(value); reset(); }} className={clsx("rounded-full border px-3 py-1.5 text-sm", mode === value ? "border-fog-50 bg-fog-50 text-ink-950" : "border-ink-600 text-fog-300 hover:text-fog-50")}>
              {MODE_LABELS[value]}
            </button>
          ))}
          {me.data?.profile && (
            <span className="ml-auto">
              <Segmented
                label="Mine"
                value={mine}
                onChange={(value) => { setMine(value); reset(); }}
                items={[
                  { value: "all", label: "Everything" },
                  { value: "going", label: "I'm going" },
                  { value: "hosting", label: "I'm hosting" },
                  { value: "calls", label: "I called" },
                ]}
              />
            </span>
          )}
        </div>
      </div>
      {meetups.isLoading && <SkeletonList rows={3} />}
      {meetups.data?.items.length === 0 && (
        <EmptyArt art="ticket" title="No meetups match" description="Try another filter, or host the plan you wish existed." action={<ButtonLink href="/app/meetups/new">Host a meetup</ButtonLink>} />
      )}
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {meetups.data?.items.map((meetup) => (
          <MeetupCard key={meetup.id} meetup={meetup} />
        ))}
      </div>
      <div className="mt-8 flex justify-center gap-3">
        {page > 1 && (
          <Button variant="secondary" onClick={() => setPage(page - 1)}>
            Previous
          </Button>
        )}
        {meetups.data?.hasMore && (
          <Button variant="secondary" onClick={() => setPage(page + 1)}>
            More meetups
          </Button>
        )}
      </div>
    </div>
  );
}

export default function MeetupsPage() {
  return (
    <Suspense fallback={<SkeletonList rows={3} />}>
      <Meetups />
    </Suspense>
  );
}
