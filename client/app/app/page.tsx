"use client";

import Link from "next/link";
import clsx from "clsx";
import { ArrowRight, CalendarPlus, Compass, Globe2, Handshake, MessageSquare, Target, Users } from "lucide-react";
import { SCENES } from "@allora-global/shared/social";
import { signed, until } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { useGroups, useLeaderboard, useMeetups, useMyTopics, usePerson, useProgress, useSuggestedPeople } from "@/lib/social";
import { ButtonLink } from "@/components/ui/button";
import { SkeletonList } from "@/components/ui/feedback";
import { Earth } from "@/components/three/Earth";
import { Avatar } from "@/components/social/avatar";
import { MeetupCard, PersonCard } from "@/components/social/cards";
import { SectionTitle } from "@/components/social/layout";
import { BadgeMedal } from "@/components/social/medal";
import { LevelRing } from "@/components/social/meters";

function greeting() {
  const hour = new Date().getHours();
  return hour < 5 ? "Up late" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

const ACTIONS = [
  { href: "/app/meetups/new", label: "Host a meetup", text: "Set a minimum, watch it fill", icon: CalendarPlus, tone: "from-ember-400/30 to-ember-600/5 text-ember-200" },
  { href: "/app/predict", label: "Make a call", text: "Will it happen? Earn Foresight", icon: Target, tone: "from-pulse-400/30 to-pulse-600/5 text-pulse-200" },
  { href: "/app/groups", label: "Find a group", text: "Your regulars are out there", icon: Users, tone: "from-signal-400/30 to-signal-600/5 text-signal-200" },
  { href: "/app/offers?new=1", label: "Post an offer", text: "Teach, help, or ask", icon: Handshake, tone: "from-sky-400/30 to-sky-600/5 text-sky-200" },
];

export default function HomePage() {
  const me = useMe();
  const profile = me.data?.profile;
  const myId = me.data?.user.id;
  const state = profile?.place?.label.split(",").map((part) => part.trim())[1];
  const progress = useProgress(Boolean(profile));
  const person = usePerson(profile?.handle ?? "");
  const going = useMeetups({ mine: "going", when: "upcoming", limit: 6 });
  const callable = useMeetups({ when: "callable", sort: "close", limit: 12 }, { refetchInterval: 30_000 });
  const nearby = useMeetups({ state: state || undefined, when: "upcoming", sort: "likely", limit: 6 });
  const myGroups = useGroups({ mine: true });
  const topics = useMyTopics(Boolean(profile));
  const suggested = useSuggestedPeople(Boolean(profile));
  const weekly = useLeaderboard("weekly");
  const toCall = (callable.data?.items ?? []).filter((meetup) => meetup.myCall === null && meetup.host.id !== myId).slice(0, 4);
  const nextBadges = (person.data?.badges ?? []).filter((badge) => !badge.awardedAt).slice(0, 3);
  const p = progress.data;

  return (
    <div className="flex flex-col gap-10">
      <section className="relative overflow-hidden rounded-[28px] border border-ink-700">
        <img src={SCENES.hero} alt="" className="absolute inset-0 size-full object-cover opacity-40" />
        <div className="absolute inset-0 bg-gradient-to-r from-ink-950 via-ink-950/90 to-ink-950/40" />
        <div className="relative grid gap-8 p-6 md:p-10 xl:grid-cols-[1.1fr_1fr]">
          <div>
            <p className="eyebrow mb-3 text-signal-300">Home</p>
            <h1 className="font-display text-3xl font-bold leading-tight text-white md:text-5xl">
              {greeting()}, {profile?.displayName.split(" ")[0] ?? "friend"}.
            </h1>
            <p className="mt-3 max-w-lg text-fog-200">
              {(going.data?.items.length ?? 0) > 0
                ? `You have ${going.data!.items.length} plan${going.data!.items.length === 1 ? "" : "s"} coming up${toCall.length ? ` and ${toCall.length} call${toCall.length === 1 ? "" : "s"} to make` : ""}.`
                : "Nothing on your calendar yet. Find a plan that's about to happen, or host your own."}
            </p>
            {p && (
              <div className="mt-6 flex flex-wrap items-center gap-5">
                <LevelRing level={p.level} ratio={p.ratio} size={84} title={`${p.intoLevel} of ${p.forNext} XP to the next level`} />
                <div>
                  <p className="font-display text-xl font-semibold text-fog-50">{p.title}</p>
                  <p className="text-sm text-fog-300">
                    {p.xp} XP · {p.forNext - p.intoLevel} to level {p.level + 1}
                  </p>
                  <p className="mt-1 text-sm text-fog-400">
                    <span className={clsx("font-semibold", p.foresight >= 0 ? "text-signal-300" : "text-bad")}>{signed(p.foresight)}</span> Foresight
                    {p.foresightRank && ` · #${p.foresightRank}`} · <span className="text-ember-200">+{p.weeklyXp}</span> XP this week
                  </p>
                </div>
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {ACTIONS.map((action) => (
              <Link key={action.href} href={action.href} className={clsx("glass group flex flex-col justify-between gap-6 rounded-[20px] bg-gradient-to-br p-4 transition-transform hover:-translate-y-0.5", action.tone)}>
                <action.icon className="size-6" />
                <span>
                  <span className="block font-display text-lg font-semibold text-white">{action.label}</span>
                  <span className="block text-xs text-fog-300">{action.text}</span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section>
        <SectionTitle title="Your next plans" description="Meetups you're going to or hosting." action={<ButtonLink href="/app/meetups?mine=going" variant="ghost" size="sm">All</ButtonLink>} />
        {going.isLoading && <SkeletonList rows={1} />}
        {going.data?.items.length === 0 && (
          <div className="card flex flex-wrap items-center justify-between gap-4 p-5">
            <p className="text-fog-300">No plans yet. The fastest way in: join one that only needs one or two more people.</p>
            <ButtonLink href="/app/meetups?sort=close" icon={<Compass className="size-4" />}>
              Almost there
            </ButtonLink>
          </div>
        )}
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {going.data?.items.map((meetup) => (
            <MeetupCard key={meetup.id} meetup={meetup} />
          ))}
        </div>
      </section>

      {toCall.length > 0 && (
        <section>
          <SectionTitle title="Calls waiting for you" description="Will these fill before RSVPs close? Beat the network to earn Foresight." action={<ButtonLink href="/app/predict" variant="ghost" size="sm">Predict</ButtonLink>} />
          <div className="grid gap-3 md:grid-cols-2">
            {toCall.map((meetup) => (
              <Link key={meetup.id} href={`/app/meetups/${meetup.id}`} className="card card-hover flex items-center gap-4 p-3">
                <img src={meetup.cover} alt="" className="size-16 rounded-[14px] object-cover" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-fog-50">{meetup.title}</p>
                  <p className="text-xs text-fog-400">
                    {meetup.going}/{meetup.minGoing} committed · closes {until(meetup.rsvpDeadline)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-display text-2xl font-bold text-fog-50">{Math.round(meetup.chance * 100)}%</p>
                  <p className="text-[11px] text-pulse-300">Call it</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-8 xl:grid-cols-[1.4fr_1fr]">
        <section>
          <SectionTitle title={state ? `Happening in ${state}` : "Most likely to happen"} description="Plans with the best odds right now." action={<ButtonLink href="/app/explore" variant="ghost" size="sm">Explore</ButtonLink>} />
          <div className="grid gap-5 sm:grid-cols-2">
            {(nearby.data?.items ?? []).slice(0, 4).map((meetup) => (
              <MeetupCard key={meetup.id} meetup={meetup} compact />
            ))}
          </div>
          {nearby.data?.items.length === 0 && <p className="text-sm text-fog-500">Nothing in {state} yet. Be the first to host here.</p>}
        </section>
        <section className="flex flex-col">
          <SectionTitle title="People on Earth" description="Drag to look around. Tap someone to say hi." action={<ButtonLink href="/app/earth" variant="ghost" size="sm" icon={<Globe2 className="size-4" />}>Full screen</ButtonLink>} />
          <div className="card relative min-h-[360px] flex-1 overflow-hidden">
            <Earth interactive />
          </div>
        </section>
      </div>

      <div className="grid gap-8 xl:grid-cols-[1.4fr_1fr]">
        <section>
          <SectionTitle title="From your groups" action={<ButtonLink href="/app/groups" variant="ghost" size="sm">Groups</ButtonLink>} />
          {(myGroups.data?.items.length ?? 0) === 0 ? (
            <div className="card flex flex-wrap items-center justify-between gap-4 p-5">
              <p className="text-fog-300">Groups are where plans come from. Join one near you.</p>
              <ButtonLink href="/app/groups" icon={<Users className="size-4" />}>
                Find your regulars
              </ButtonLink>
            </div>
          ) : (
            <div className="card divide-y divide-ink-700/70">
              {(topics.data?.items ?? []).slice(0, 6).map((topic) => (
                <Link key={topic.id} href={`/app/discussions/${topic.id}`} className="flex items-start gap-3 p-4 hover:bg-ink-800/60">
                  <Avatar src={topic.author.portrait} name={topic.author.name} size="md" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-fog-400">{topic.group?.name}</span>
                    <span className="block truncate font-medium text-fog-50">{topic.title}</span>
                    <span className="line-clamp-1 block text-sm text-fog-400">{topic.body}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-xs text-fog-400">
                    <MessageSquare className="size-3.5" /> {topic.replyCount}
                  </span>
                </Link>
              ))}
              {topics.data?.items.length === 0 && <p className="p-4 text-sm text-fog-500">Quiet so far. Start a discussion in one of your groups.</p>}
            </div>
          )}
        </section>
        <section className="flex flex-col gap-6">
          {nextBadges.length > 0 && (
            <div>
              <SectionTitle title="Badges to earn next" action={profile && <ButtonLink href={`/app/u/${profile.handle}?tab=badges`} variant="ghost" size="sm">All badges</ButtonLink>} />
              <div className="card flex flex-col gap-3 p-4">
                {nextBadges.map((badge) => (
                  <div key={badge.slug} className="flex items-center gap-3">
                    <BadgeMedal badge={badge} size="sm" />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-fog-100">{badge.title}</span>
                      <span className="block text-xs text-fog-400">{badge.description}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div>
            <SectionTitle title="Top this week" action={<ButtonLink href="/app/leaderboard" variant="ghost" size="sm">Leaderboards</ButtonLink>} />
            <div className="card divide-y divide-ink-700/70">
              {(weekly.data?.items ?? []).slice(0, 5).map((row) => (
                <Link key={row.person.id} href={`/app/u/${row.person.handle}`} className="flex items-center gap-3 p-3 hover:bg-ink-800/60">
                  <span className="w-5 text-center font-display font-bold text-fog-500">{row.rank}</span>
                  <Avatar src={row.person.portrait} name={row.person.name} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-sm text-fog-100">{row.person.name}</span>
                  <span className="num text-sm font-semibold text-ember-200">+{row.value} XP</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      </div>

      {(suggested.data?.items.length ?? 0) > 0 && (
        <section>
          <SectionTitle title="People to meet" description="They share your interests." action={<ButtonLink href="/app/people" variant="ghost" size="sm">People <ArrowRight className="size-3.5" /></ButtonLink>} />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {suggested.data?.items.slice(0, 4).map((personCard) => (
              <PersonCard key={personCard.id} person={personCard} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
