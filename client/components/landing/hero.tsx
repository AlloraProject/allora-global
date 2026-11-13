"use client";

import { ArrowRight, PlayCircle, Sparkles, Target, Users } from "lucide-react";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { compact } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { useLeaderboard, useMeetups, usePublicStats } from "@/lib/social";
import { Earth } from "@/components/three/Earth";
import { ButtonLink } from "@/components/ui/button";
import { AvatarStack } from "@/components/social/avatar";
import { chanceColor } from "@/components/social/meters";

function Floating({ className, delay = 0, children }: { className: string; delay?: number; children: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay, duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }} className={`absolute z-10 ${className}`}>
      <div style={{ animation: `float ${6 + delay * 2}s ease-in-out infinite` }}>{children}</div>
    </motion.div>
  );
}

export function Hero() {
  const me = useMe();
  const stats = usePublicStats();
  const live = useMeetups({ when: "callable", sort: "close", limit: 6 });
  const top = useLeaderboard("foresight");
  const featured = live.data?.items.find((meetup) => meetup.going < meetup.minGoing) ?? live.data?.items[0];
  const people = (top.data?.items ?? []).slice(0, 6).map((row) => row.person);
  const leader = top.data?.items[0];
  const s = stats.data;
  return (
    <section className="relative overflow-hidden">
      <div className="hero-glow absolute inset-0" aria-hidden="true" />
      <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 pb-14 pt-12 md:px-6 lg:grid-cols-[1.05fr_1fr] lg:pb-20 lg:pt-20">
        <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
          <p className="glass mb-6 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium text-fog-100">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-signal-400 opacity-75" />
              <span className="relative inline-flex size-2 rounded-full bg-signal-400" />
            </span>
            Forecast live on the Allora Network
          </p>
          <h1 className="font-display text-5xl font-bold leading-[0.95] tracking-tight text-white md:text-7xl">
            Plans that <span className="text-gradient">actually happen.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-fog-200 md:text-xl">
            Every meetup shows its live chance of happening. Join the ones about to fill, call the ones that won&apos;t, and spend your evenings on plans that show up.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            {me.data ? (
              <ButtonLink href="/app" size="lg" icon={<ArrowRight className="size-5" />}>
                Open the app
              </ButtonLink>
            ) : (
              <ButtonLink href="/register" size="lg" icon={<ArrowRight className="size-5" />}>
                Get started free
              </ButtonLink>
            )}
            <ButtonLink href="#how" variant="secondary" size="lg" icon={<PlayCircle className="size-5" />}>
              See how it works
            </ButtonLink>
          </div>
          <div className="mt-10 flex flex-wrap items-center gap-4">
            {people.length > 0 && <AvatarStack people={people} max={6} size="sm" />}
            <p className="text-sm text-fog-300">
              {s ? (
                <>
                  <span className="font-semibold text-fog-50">{compact(s.members)}</span> members in <span className="font-semibold text-fog-50">{s.states}</span> states ·{" "}
                  <span className="font-semibold text-fog-50">{compact(s.happenedMeetups)}</span> plans happened
                </>
              ) : (
                "Join people near you making plans that happen."
              )}
            </p>
          </div>
        </motion.div>

        <div className="relative mx-auto aspect-square w-full max-w-[620px]">
          <div className="absolute inset-[5%] overflow-hidden rounded-[36px] border border-ink-700 shadow-[0_0_120px_-20px_rgb(111_240_211/0.35)]">
            <Earth broadcast spin className="h-full w-full" />
          </div>
          {featured && (
            <Floating className="-left-2 top-[8%] w-64 sm:-left-6" delay={0.3}>
              <div className="glass rounded-[18px] p-3 shadow-2xl">
                <div className="flex items-center gap-3">
                  <img src={featured.cover} alt="" className="size-12 rounded-[12px] object-cover" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">{featured.title}</p>
                    <p className="text-xs text-fog-300">
                      {featured.going}/{featured.minGoing} going
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <span className="text-xs text-fog-400">Chance it happens</span>
                  <span className="font-display text-xl font-bold" style={{ color: chanceColor(featured.chance) }}>
                    {Math.round(featured.chance * 100)}%
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink-700">
                  <div className="h-full rounded-full" style={{ width: `${featured.chance * 100}%`, background: chanceColor(featured.chance) }} />
                </div>
              </div>
            </Floating>
          )}
          {leader && (
            <Floating className="-right-1 bottom-[14%] sm:-right-4" delay={0.6}>
              <div className="glass flex items-center gap-3 rounded-[18px] px-4 py-3 shadow-2xl">
                <span className="relative">
                  <img src={leader.person.portrait} alt="" className="size-10 rounded-full object-cover" />
                  <span className="absolute -bottom-1 -right-1 grid size-5 place-items-center rounded-full bg-pulse-500 text-white">
                    <Target className="size-3" />
                  </span>
                </span>
                <span>
                  <span className="block text-sm font-semibold text-white">{leader.person.name}</span>
                  <span className="block text-xs text-signal-300">Top forecaster · +{leader.value} Foresight</span>
                </span>
              </div>
            </Floating>
          )}
          <Floating className="right-[6%] top-[4%]" delay={0.9}>
            <div className="glass flex items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold text-ember-200 shadow-2xl">
              <Users className="size-3.5" /> 1 more to happen
            </div>
          </Floating>
          <Floating className="bottom-[2%] left-[10%]" delay={1.2}>
            <div className="glass flex items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold text-signal-200 shadow-2xl">
              <Sparkles className="size-3.5" /> It&apos;s on! Address unlocked
            </div>
          </Floating>
        </div>
      </div>

      {s && (
        <div className="relative mx-auto max-w-7xl px-4 md:px-6">
          <dl className="glass grid grid-cols-2 gap-6 rounded-[24px] px-6 py-5 md:grid-cols-5">
            {[
              { label: "Members", value: compact(s.members) },
              { label: "Groups", value: compact(s.groups) },
              { label: "Upcoming plans", value: compact(s.upcomingMeetups) },
              { label: "Plans that happened", value: compact(s.happenedMeetups) },
              { label: "Calls made", value: compact(s.callsMade) },
            ].map((item) => (
              <div key={item.label}>
                <dt className="text-xs text-fog-400">{item.label}</dt>
                <dd className="mt-1 font-display text-3xl font-bold text-white">{item.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </section>
  );
}
