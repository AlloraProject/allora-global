"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import clsx from "clsx";
import { X } from "lucide-react";
import { Suspense, useEffect, useState } from "react";
import { MODE_LABELS, type GuildMode } from "@allora-global/shared/domain";
import { INTEREST_CATEGORIES, INTERESTS, SCENES } from "@allora-global/shared/social";
import { interestLabel } from "@/lib/icons";
import { useGroups, useMeetups, usePeople, useSearch } from "@/lib/social";
import { ButtonLink } from "@/components/ui/button";
import { SkeletonList } from "@/components/ui/feedback";
import { GroupCard, MeetupCard, PersonCard } from "@/components/social/cards";
import { InterestChip } from "@/components/social/interests";
import { EmptyArt, PageHero, SearchInput, SectionTitle } from "@/components/social/layout";

const MODE_TILES: Array<{ mode: GuildMode; image: string; text: string }> = [
  { mode: "play", image: SCENES.play, text: "Pickup games, rides, runs" },
  { mode: "learn", image: SCENES.learn, text: "Study groups, classes, clubs" },
  { mode: "social", image: SCENES.social, text: "Dinners, jams, nights out" },
  { mode: "work", image: SCENES.work, text: "Sprints, pitch practice" },
  { mode: "build", image: SCENES.build, text: "Prototypes, makers, hacks" },
];

function Row({ title, description, href, children }: { title: string; description?: string; href?: string; children: React.ReactNode }) {
  return (
    <section>
      <SectionTitle title={title} description={description} action={href && <ButtonLink href={href} variant="ghost" size="sm">See all</ButtonLink>} />
      {children}
    </section>
  );
}

function Results({ q }: { q: string }) {
  const results = useSearch(q);
  if (results.isLoading) return <SkeletonList rows={3} />;
  const data = results.data;
  if (!data || data.meetups.length + data.groups.length + data.people.length === 0) return <EmptyArt art="globe" title={`Nothing for “${q}”`} description="Try a city, a sport, or a hobby. Or start the group you were looking for." action={<ButtonLink href="/app/groups/new">Start a group</ButtonLink>} />;
  return (
    <div className="flex flex-col gap-10">
      {data.meetups.length > 0 && (
        <Row title="Meetups" href={`/app/meetups?q=${encodeURIComponent(q)}`}>
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {data.meetups.map((meetup) => (
              <MeetupCard key={meetup.id} meetup={meetup} />
            ))}
          </div>
        </Row>
      )}
      {data.groups.length > 0 && (
        <Row title="Groups" href={`/app/groups?q=${encodeURIComponent(q)}`}>
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {data.groups.map((group) => (
              <GroupCard key={group.id} group={group} />
            ))}
          </div>
        </Row>
      )}
      {data.people.length > 0 && (
        <Row title="People" href={`/app/people?q=${encodeURIComponent(q)}`}>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {data.people.map((person) => (
              <PersonCard key={person.id} person={person} />
            ))}
          </div>
        </Row>
      )}
    </div>
  );
}

function ByInterest({ slug }: { slug: string }) {
  const meetups = useMeetups({ interest: slug, when: "upcoming", sort: "likely", limit: 6 });
  const groups = useGroups({ interest: slug });
  const people = usePeople({ interest: slug });
  const empty = !meetups.isLoading && !groups.isLoading && !people.isLoading && (meetups.data?.items.length ?? 0) + (groups.data?.items.length ?? 0) + (people.data?.items.length ?? 0) === 0;
  return (
    <div className="flex flex-col gap-10">
      {empty && <EmptyArt art="ticket" title={`No ${interestLabel(slug).toLowerCase()} yet`} description="Be the first. Host a meetup or start a group, and people who love it will find you." action={<ButtonLink href="/app/meetups/new">Host a meetup</ButtonLink>} />}
      {(meetups.data?.items.length ?? 0) > 0 && (
        <Row title="Meetups">
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {meetups.data?.items.map((meetup) => (
              <MeetupCard key={meetup.id} meetup={meetup} />
            ))}
          </div>
        </Row>
      )}
      {(groups.data?.items.length ?? 0) > 0 && (
        <Row title="Groups">
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {groups.data?.items.slice(0, 6).map((group) => (
              <GroupCard key={group.id} group={group} />
            ))}
          </div>
        </Row>
      )}
      {(people.data?.items.length ?? 0) > 0 && (
        <Row title="People who love it">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {people.data?.items.slice(0, 8).map((person) => (
              <PersonCard key={person.id} person={person} />
            ))}
          </div>
        </Row>
      )}
    </div>
  );
}

function Discover() {
  const almost = useMeetups({ when: "upcoming", sort: "close", limit: 6 });
  const week = useMeetups({ when: "week", sort: "likely", limit: 6 });
  const fresh = useGroups({ sort: "new" });
  const people = usePeople({});
  return (
    <div className="flex flex-col gap-12">
      <section>
        <SectionTitle title="Pick a vibe" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {MODE_TILES.map((tile) => (
            <Link key={tile.mode} href={`/app/meetups?mode=${tile.mode}`} className="group relative aspect-[3/4] overflow-hidden rounded-[22px] border border-ink-700">
              <img src={tile.image} alt="" className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-105" />
              <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/30 to-transparent" />
              <div className="absolute inset-x-4 bottom-4">
                <p className="font-display text-2xl font-bold text-white">{MODE_LABELS[tile.mode]}</p>
                <p className="text-xs text-fog-200">{tile.text}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>
      <Row title="Almost there" description="One or two more people and these happen. Be the one." href="/app/meetups?sort=close">
        {almost.isLoading && <SkeletonList rows={1} />}
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {almost.data?.items.map((meetup) => (
            <MeetupCard key={meetup.id} meetup={meetup} />
          ))}
        </div>
      </Row>
      <Row title="Most likely this week" description="The network's best bets for the next seven days." href="/app/meetups?when=week&sort=likely">
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {week.data?.items.map((meetup) => (
            <MeetupCard key={meetup.id} meetup={meetup} compact />
          ))}
        </div>
      </Row>
      <Row title="New groups" href="/app/groups">
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {fresh.data?.items.slice(0, 6).map((group) => (
            <GroupCard key={group.id} group={group} />
          ))}
        </div>
      </Row>
      <Row title="People" href="/app/people">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {people.data?.items.slice(0, 8).map((person) => (
            <PersonCard key={person.id} person={person} />
          ))}
        </div>
      </Row>
    </div>
  );
}

function Explore() {
  const params = useSearchParams();
  const router = useRouter();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [interest, setInterest] = useState<string | null>(params.get("interest"));
  const [category, setCategory] = useState<string>(INTEREST_CATEGORIES[0]!.slug);
  useEffect(() => {
    setQ(params.get("q") ?? "");
  }, [params]);
  const searching = q.trim().length >= 2;
  return (
    <div>
      <PageHero
        eyebrow="Explore"
        title={<>What do you feel like <span className="text-gradient">doing</span>?</>}
        description="Search plans, groups and people, or browse by what you love."
        image={SCENES.city}
      >
        <SearchInput
          value={q}
          onChange={(value) => {
            setQ(value);
            router.replace(value ? `/app/explore?q=${encodeURIComponent(value)}` : "/app/explore");
          }}
          placeholder="Try “tennis”, “Brooklyn” or “book club”"
          className="max-w-xl"
        />
      </PageHero>
      {!searching && (
        <section className="mb-10">
          <div className="scrollbar-none mb-3 flex gap-1 overflow-x-auto">
            {INTEREST_CATEGORIES.map((item) => (
              <button
                key={item.slug}
                type="button"
                onClick={() => setCategory(item.slug)}
                className={clsx("shrink-0 rounded-full px-3 py-1.5 text-sm", category === item.slug ? "bg-fog-50 text-ink-950" : "text-fog-300 hover:text-fog-50")}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {INTERESTS.filter((item) => item.category === category).map((item) => (
              <InterestChip key={item.slug} slug={item.slug} size="md" active={interest === item.slug} onClick={() => setInterest(interest === item.slug ? null : item.slug)} />
            ))}
          </div>
          {interest && (
            <button type="button" onClick={() => setInterest(null)} className="mt-4 flex items-center gap-1.5 rounded-full bg-signal-400/15 px-3 py-1.5 text-sm text-signal-200">
              Showing {interestLabel(interest)} <X className="size-3.5" />
            </button>
          )}
        </section>
      )}
      {searching ? <Results q={q.trim()} /> : interest ? <ByInterest slug={interest} /> : <Discover />}
    </div>
  );
}

export default function ExplorePage() {
  return (
    <Suspense fallback={<SkeletonList rows={3} />}>
      <Explore />
    </Suspense>
  );
}
