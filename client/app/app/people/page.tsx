"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { INTERESTS, SCENES } from "@allora-global/shared/social";
import { useMe } from "@/lib/queries";
import { usePeople, useSuggestedPeople } from "@/lib/social";
import { Button } from "@/components/ui/button";
import { SkeletonList } from "@/components/ui/feedback";
import { PersonCard } from "@/components/social/cards";
import { InterestChip } from "@/components/social/interests";
import { EmptyArt, PageHero, SearchInput, SectionTitle, Segmented } from "@/components/social/layout";

type Sort = "active" | "level" | "foresight" | "new";

export default function PeoplePage() {
  return (
    <Suspense fallback={<SkeletonList rows={3} />}>
      <People />
    </Suspense>
  );
}

function People() {
  const me = useMe();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [interest, setInterest] = useState<string | null>(params.get("interest"));
  const [sort, setSort] = useState<Sort>("active");
  const [page, setPage] = useState(1);
  const people = usePeople({ q: q || undefined, interest: interest ?? undefined, sort, page });
  const suggested = useSuggestedPeople(Boolean(me.data?.profile));
  const mine = me.data?.profile?.interests ?? [];
  const chips = [...new Set([...mine, ...INTERESTS.slice(0, 18).map((i) => i.slug)])].slice(0, 20);
  return (
    <div>
      <PageHero eyebrow="People" title="Find your people." description="Follow people who do the things you love. Message them, make them an offer, or invite them to a plan." image={SCENES.learn}>
        <SearchInput value={q} onChange={(value) => { setQ(value); setPage(1); }} placeholder="Search by name, handle, intro or city" className="max-w-xl" />
      </PageHero>
      {suggested.data && suggested.data.items.length > 0 && !q && !interest && (
        <section className="mb-10">
          <SectionTitle title="Suggested for you" description="People who share your interests" />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {suggested.data.items.slice(0, 4).map((person) => (
              <PersonCard key={person.id} person={person} />
            ))}
          </div>
        </section>
      )}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="scrollbar-none flex max-w-full gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setInterest(null)}
            aria-pressed={interest === null}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${interest === null ? "border-signal-400 bg-signal-400/15 text-signal-200" : "border-ink-600 bg-ink-800/70 text-fog-200"}`}
          >
            Everyone
          </button>
          {chips.map((slug) => (
            <InterestChip key={slug} slug={slug} size="md" active={interest === slug} onClick={() => { setInterest(interest === slug ? null : slug); setPage(1); }} />
          ))}
        </div>
        <Segmented
          label="Sort"
          value={sort}
          onChange={(value) => { setSort(value); setPage(1); }}
          items={[
            { value: "active", label: "Active" },
            { value: "level", label: "Top level" },
            { value: "foresight", label: "Foresight" },
            { value: "new", label: "New" },
          ]}
        />
      </div>
      {people.isLoading && <SkeletonList rows={3} />}
      {people.data?.items.length === 0 && <EmptyArt art="globe" title="Nobody matches that yet" description="Try a different interest, or invite friends to join." />}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {people.data?.items.map((person) => (
          <PersonCard key={person.id} person={person} />
        ))}
      </div>
      <div className="mt-6 flex justify-center gap-3">
        {page > 1 && (
          <Button variant="secondary" onClick={() => setPage(page - 1)}>
            Previous
          </Button>
        )}
        {people.data?.hasMore && (
          <Button variant="secondary" onClick={() => setPage(page + 1)}>
            More people
          </Button>
        )}
      </div>
    </div>
  );
}
