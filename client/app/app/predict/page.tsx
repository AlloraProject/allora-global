"use client";

import Link from "next/link";
import clsx from "clsx";
import { Eye, Sparkles, Target, Trophy } from "lucide-react";
import { ILLUSTRATIONS } from "@allora-global/shared/social";
import { signed, until } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { useLeaderboard, useMeetups, useMyCalls, useProgress } from "@/lib/social";
import { ButtonLink } from "@/components/ui/button";
import { SkeletonList } from "@/components/ui/feedback";
import { Avatar } from "@/components/social/avatar";
import { MeetupCard } from "@/components/social/cards";
import { EmptyArt, SectionTitle, StatTile } from "@/components/social/layout";

export default function PredictPage() {
  const me = useMe();
  const signedIn = Boolean(me.data?.profile);
  const progress = useProgress(signedIn);
  const closing = useMeetups({ when: "callable", limit: 9 }, { refetchInterval: 20_000 });
  const contested = useMeetups({ when: "callable", sort: "close", limit: 6 });
  const mine = useMyCalls(signedIn);
  const top = useLeaderboard("foresight");
  const resolved = (mine.data?.items ?? []).filter((item) => item.points !== null);
  const beat = resolved.filter((item) => (item.points ?? 0) > 0).length;
  const open = (mine.data?.items ?? []).filter((item) => item.points === null);
  const uncalled = (closing.data?.items ?? []).filter((meetup) => meetup.myCall === null && meetup.host.id !== me.data?.user.id);

  return (
    <div>
      <section className="relative mb-8 overflow-hidden rounded-[28px] border border-ink-700 bg-ink-900">
        <div className="hero-glow absolute inset-0" aria-hidden="true" />
        <div className="relative grid items-center gap-6 p-6 md:grid-cols-[1.3fr_1fr] md:p-10">
          <div>
            <p className="eyebrow mb-3 text-signal-300">Predict</p>
            <h1 className="font-display text-3xl font-bold leading-[1.05] text-white md:text-5xl">
              Will it happen? <span className="text-gradient">Make the call.</span>
            </h1>
            <p className="mt-4 max-w-xl text-base text-fog-200 md:text-lg">
              Every plan has a network forecast built the way Allora weighs its models. Say how likely it is to happen. If you know better than the network, you earn Foresight and climb the board.
            </p>
            <div className="mt-6 grid max-w-xl grid-cols-3 gap-3 text-sm">
              {[
                { icon: Target, title: "Call it", text: "Yes or no, and how sure." },
                { icon: Eye, title: "Watch it", text: "RSVPs move the odds live." },
                { icon: Trophy, title: "Score it", text: "Beat the network, gain Foresight." },
              ].map((step) => (
                <div key={step.title} className="glass rounded-[16px] p-3">
                  <step.icon className="size-5 text-signal-300" />
                  <p className="mt-2 font-semibold text-fog-50">{step.title}</p>
                  <p className="text-xs text-fog-400">{step.text}</p>
                </div>
              ))}
            </div>
          </div>
          <img src={ILLUSTRATIONS.dial} alt="" className="mx-auto w-64 rounded-[28px] md:w-80" style={{ animation: "float 7s ease-in-out infinite" }} />
        </div>
      </section>

      {signedIn && (
        <div className="mb-10 grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatTile label="Your Foresight" value={signed(progress.data?.foresight ?? 0)} hint={progress.data?.foresightRank ? `Rank #${progress.data.foresightRank}` : "Ranked once a call settles"} accent="signal" />
          <StatTile label="Calls made" value={mine.data?.items.length ?? 0} hint={`${open.length} still open`} accent="pulse" />
          <StatTile label="Beat the network" value={resolved.length ? `${beat}/${resolved.length}` : "–"} hint="settled calls" accent="sky" />
          <StatTile label="Waiting for you" value={uncalled.length} hint="plans you haven't called" accent="ember" />
        </div>
      )}

      <section className="mb-10">
        <SectionTitle title="Closing soon" description="Calls lock when RSVPs close. Get yours in." action={<ButtonLink href="/app/meetups?sort=soon" variant="ghost" size="sm">All meetups</ButtonLink>} />
        {closing.isLoading && <SkeletonList rows={2} />}
        {closing.data?.items.length === 0 && <EmptyArt art="dial" title="Nothing to call right now" description="New plans appear all the time. Host one and let people call it." />}
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {closing.data?.items.map((meetup) => (
            <MeetupCard key={meetup.id} meetup={meetup} />
          ))}
        </div>
      </section>

      <div className="grid gap-8 lg:grid-cols-[1.3fr_1fr]">
        <section>
          <SectionTitle title="On the edge" description="Plans closest to their minimum. These are the hardest calls." />
          <div className="flex flex-col gap-3">
            {contested.data?.items.map((meetup) => (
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
                  <p className="text-[11px] text-fog-500">network</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
        <section>
          <SectionTitle title="Top forecasters" action={<ButtonLink href="/app/leaderboard" variant="ghost" size="sm">Leaderboards</ButtonLink>} />
          <div className="card divide-y divide-ink-700/70">
            {top.data?.items.slice(0, 8).map((row) => (
              <Link key={row.person.id} href={`/app/u/${row.person.handle}`} className="flex items-center gap-3 p-3 hover:bg-ink-800/60">
                <span className={clsx("w-6 text-center font-display font-bold", row.rank <= 3 ? "text-ember-300" : "text-fog-500")}>{row.rank}</span>
                <Avatar src={row.person.portrait} name={row.person.name} size="md" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-fog-100">{row.person.name}</span>
                <span className={clsx("num text-sm font-bold", row.value >= 0 ? "text-signal-300" : "text-bad")}>{signed(row.value)}</span>
              </Link>
            ))}
          </div>
        </section>
      </div>

      {signedIn && (mine.data?.items.length ?? 0) > 0 && (
        <section className="mt-10">
          <SectionTitle title="Your calls" description="Settled calls show the Foresight you earned or lost." />
          <div className="grid gap-3 md:grid-cols-2">
            {mine.data!.items.slice(0, 10).map((item) => (
              <Link key={item.meetup.id} href={`/app/meetups/${item.meetup.id}`} className="card card-hover flex items-center gap-4 p-3">
                <img src={item.meetup.cover} alt="" className="size-14 rounded-[12px] object-cover" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-fog-50">{item.meetup.title}</p>
                  <p className="text-xs text-fog-400">
                    You {Math.round(item.probability * 100)}% · network {Math.round(item.network * 100)}%
                  </p>
                </div>
                {item.points === null ? (
                  <span className="flex items-center gap-1 rounded-full bg-ink-700 px-2.5 py-1 text-xs text-fog-300">
                    <Sparkles className="size-3" /> open
                  </span>
                ) : (
                  <span className={clsx("num rounded-full px-2.5 py-1 text-sm font-bold", item.points >= 0 ? "bg-signal-400/15 text-signal-300" : "bg-bad/15 text-bad")}>{signed(item.points)}</span>
                )}
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="card mt-10 grid gap-6 p-6 md:grid-cols-3">
        <div>
          <p className="font-display text-lg font-semibold text-fog-50">How Foresight is scored</p>
          <p className="mt-2 text-sm text-fog-300">We use the Brier score, the same proper scoring rule Allora uses for its forecasters. Your score is compared with the network&apos;s at the moment you called.</p>
        </div>
        <div className="text-sm text-fog-300">
          <p className="font-semibold text-fog-100">Agree with the network</p>
          <p className="mt-1">Score near zero. Calls only pay when you know something the forecast doesn&apos;t.</p>
        </div>
        <div className="text-sm text-fog-300">
          <p className="font-semibold text-fog-100">Be confident and right</p>
          <p className="mt-1">Earn the most. Confident and wrong costs the most, so honest odds win over time.</p>
        </div>
      </section>
    </div>
  );
}
