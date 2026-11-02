"use client";

import clsx from "clsx";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { Suspense, useState } from "react";
import { GUILD_MODES, MODE_LABELS, type GuildMode } from "@allora-global/shared/domain";
import { SCENES, US_STATES } from "@allora-global/shared/social";
import { useMe } from "@/lib/queries";
import { useGroups } from "@/lib/social";
import { Button, ButtonLink } from "@/components/ui/button";
import { SkeletonList } from "@/components/ui/feedback";
import { GroupCard } from "@/components/social/cards";
import { EmptyArt, PageHero, SearchInput, SectionTitle, Segmented } from "@/components/social/layout";

type Sort = "popular" | "active" | "new";

function Groups() {
  const me = useMe();
  const router = useRouter();
  const params = useSearchParams();
  const signedIn = Boolean(me.data?.profile);
  const [q, setQ] = useState(params.get("q") ?? "");
  const [mode, setMode] = useState<GuildMode | null>((params.get("mode") as GuildMode | null) ?? null);
  const [state, setState] = useState(params.get("state") ?? "");
  const [sort, setSort] = useState<Sort>("popular");
  const [page, setPage] = useState(1);
  const mine = useGroups({ mine: true });
  const groups = useGroups({ q: q || undefined, mode: mode ?? undefined, state: state || undefined, sort, page });
  const myGroups = signedIn ? (mine.data?.items ?? []) : [];
  const reset = () => setPage(1);

  return (
    <div>
      <PageHero
        eyebrow="Groups"
        title={<>Find your <span className="text-gradient">regulars</span>.</>}
        description="Groups are the people you keep showing up with: a pickup crew, a book club, a Thursday sprint. Join one, or start the one your city is missing."
        image={SCENES.social}
        actions={
          <ButtonLink href="/app/groups/new" size="lg" icon={<Plus className="size-5" />}>
            Start a group
          </ButtonLink>
        }
      >
        <SearchInput
          value={q}
          onChange={(value) => {
            setQ(value);
            reset();
            router.replace(value ? `/app/groups?q=${encodeURIComponent(value)}` : "/app/groups");
          }}
          placeholder="Search groups by name, topic or city"
          className="max-w-xl"
        />
      </PageHero>

      {myGroups.length > 0 && !q && (
        <section className="mb-10">
          <SectionTitle title="Your groups" description="Where your next plans come from." />
          <div className="scrollbar-none -mx-1 flex snap-x gap-4 overflow-x-auto px-1 pb-2">
            {myGroups.map((group) => (
              <div key={group.id} className="w-[300px] shrink-0 snap-start">
                <GroupCard group={group} />
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="mb-5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => { setMode(null); reset(); }}
              className={clsx("rounded-full border px-3 py-1.5 text-sm", mode === null ? "border-fog-50 bg-fog-50 text-ink-950" : "border-ink-600 text-fog-300 hover:text-fog-50")}
            >
              All kinds
            </button>
            {GUILD_MODES.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => { setMode(value); reset(); }}
                className={clsx("rounded-full border px-3 py-1.5 text-sm", mode === value ? "border-fog-50 bg-fog-50 text-ink-950" : "border-ink-600 text-fog-300 hover:text-fog-50")}
              >
                {MODE_LABELS[value]}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select value={state} onChange={(event) => { setState(event.target.value); reset(); }} className="field h-10 w-auto rounded-full py-0" aria-label="State">
              <option value="">All states</option>
              {US_STATES.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <Segmented
              label="Sort"
              value={sort}
              onChange={(value) => { setSort(value); reset(); }}
              items={[
                { value: "popular", label: "Popular" },
                { value: "active", label: "Active" },
                { value: "new", label: "New" },
              ]}
            />
          </div>
        </div>
      </div>

      {groups.isLoading && <SkeletonList rows={3} />}
      {groups.data?.items.length === 0 && (
        <EmptyArt art="globe" title="No groups match" description="Nobody has started this one yet. It could be yours." action={<ButtonLink href="/app/groups/new">Start a group</ButtonLink>} />
      )}
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {groups.data?.items.map((group) => (
          <GroupCard key={group.id} group={group} />
        ))}
      </div>
      <div className="mt-8 flex justify-center gap-3">
        {page > 1 && (
          <Button variant="secondary" onClick={() => setPage(page - 1)}>
            Previous
          </Button>
        )}
        {groups.data?.hasMore && (
          <Button variant="secondary" onClick={() => setPage(page + 1)}>
            More groups
          </Button>
        )}
      </div>
    </div>
  );
}

export default function GroupsPage() {
  return (
    <Suspense fallback={<SkeletonList rows={3} />}>
      <Groups />
    </Suspense>
  );
}
