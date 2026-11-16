"use client";

import Link from "next/link";
import { motion } from "motion/react";
import clsx from "clsx";
import {
  ArrowRight,
  BellRing,
  CalendarPlus,
  ChevronDown,
  Crown,
  Eye,
  Gauge,
  Handshake,
  Lock,
  MapPin,
  MessageCircleOff,
  PartyPopper,
  ShieldCheck,
  Target,
  Trophy,
  UserCheck,
  Users,
  Wallet,
} from "lucide-react";
import type { ReactNode } from "react";
import { MODE_LABELS, type GuildMode } from "@allora-global/shared/domain";
import { BADGES, ILLUSTRATIONS, INTERESTS, LEVEL_TITLES, SCENES } from "@allora-global/shared/social";
import { interestIcon } from "@/lib/icons";
import { signed } from "@/lib/format";
import { useConfig, useMe, useNetworkStatus } from "@/lib/queries";
import { useGroups, useLeaderboard, useMeetups } from "@/lib/social";
import { ButtonLink } from "@/components/ui/button";
import { LiveTag, SimulatedTag } from "@/components/ui/badges";
import { Avatar } from "@/components/social/avatar";
import { GroupCard, MeetupCard } from "@/components/social/cards";
import { BadgeMedal } from "@/components/social/medal";
import { Hero } from "@/components/landing/hero";
import { OddsDemo } from "@/components/landing/odds-demo";
import { ModelStage } from "@/components/landing/model-stage";

function Section({ id, eyebrow, title, description, children, className }: { id?: string; eyebrow: string; title: ReactNode; description?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section id={id} className={clsx("mx-auto max-w-7xl scroll-mt-20 px-4 py-20 md:px-6 md:py-28", className)}>
      <motion.div initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-80px" }} transition={{ duration: 0.55 }} className="mb-12 max-w-3xl">
        <p className="eyebrow mb-3 text-signal-300">{eyebrow}</p>
        <h2 className="font-display text-4xl font-bold leading-[1.02] text-white md:text-6xl">{title}</h2>
        {description && <p className="mt-5 text-lg leading-relaxed text-fog-300 md:text-xl">{description}</p>}
      </motion.div>
      {children}
    </section>
  );
}

function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={{ duration: 0.5, delay }} className={className}>
      {children}
    </motion.div>
  );
}

const PAINS = [
  { icon: Users, title: "Everyone waits for everyone", text: "Nobody commits until they know who else is coming, so nobody commits." },
  { icon: MessageCircleOff, title: "Plans fizzle at the last minute", text: "Three people drop on the day. The court is booked. You're there alone." },
  { icon: Eye, title: "You can't tell what's real", text: "Ten maybes and a thumbs-up. Is this happening or not?" },
];

const STEPS = [
  { image: SCENES.play, icon: CalendarPlus, title: "Find or host a plan", text: "Pickup basketball, a book club, a Thursday focus sprint. Browse what's near you or post your own in under a minute." },
  { image: SCENES.social, icon: Users, title: "Set a minimum", text: "Every plan says how many people it needs. It only happens if enough people commit before RSVPs close." },
  { image: SCENES.learn, icon: Gauge, title: "Watch the live chance", text: "AI forecasts the odds from RSVPs, the host's track record, the crowd's calls and similar plans. One more yes can tip it." },
  { image: SCENES.city, icon: PartyPopper, title: "It happens", text: "Minimum met: the address unlocks, the chat lights up, everyone shows up. Didn't fill? Nobody wasted a Saturday." },
];

const VIBES: Array<{ mode: GuildMode; image: string; text: string }> = [
  { mode: "play", image: SCENES.play, text: "Pickup games, rides, runs, paddles" },
  { mode: "learn", image: SCENES.learn, text: "Study hours, language swaps, classes" },
  { mode: "social", image: SCENES.social, text: "Supper clubs, jams, night markets" },
  { mode: "work", image: SCENES.work, text: "Focus sprints, pitch practice" },
  { mode: "build", image: SCENES.build, text: "Prototype tables, maker nights" },
];

const FAQ = [
  { q: "Is it free?", a: "Yes. Hosting, joining, calling and groups are free. Some matched plans can include a cost share, always shown up front." },
  { q: "How is the chance calculated?", a: "Four small models look at each plan: RSVP momentum, the host's track record, the crowd's calls and how similar plans went. Their votes are weighted by how well each has called real meetups, the same idea the Allora Network uses to combine AI models." },
  { q: "What's Foresight?", a: "Your score for calling whether plans happen. It compares your call with the network's forecast at the moment you made it, using the Brier score. Agree with the network and you score about zero; know better and you climb the leaderboard." },
  { q: "Who can see where I am?", a: "Only as much as you choose. Your location is city-level by default, and you can make it state-level, exact, or hidden. The exact address of a meetup is only shown to people who are going." },
  { q: "Do I need a crypto wallet?", a: "No. A verified Allora wallet is optional. It earns a badge and unlocks paid plans; everything else works without one." },
  { q: "What are the Showcase members?", a: "A seeded community so the platform is never empty on day one. They're clearly labelled, their plans and calls are real data in the app, and they never receive messages." },
];

export default function LandingPage() {
  const me = useMe();
  const config = useConfig();
  const network = useNetworkStatus();
  const live = useMeetups({ when: "callable", sort: "close", limit: 3 });
  const groups = useGroups({ sort: "popular" });
  const top = useLeaderboard("foresight");
  const marquee = INTERESTS.slice(0, 28);

  return (
    <div className="overflow-x-hidden">
      <Hero />

      <div className="relative mt-16 overflow-hidden border-y border-ink-800 bg-ink-950/60 py-5" aria-hidden="true">
        <div className="marquee flex w-max gap-3">
          {[...marquee, ...marquee].map((interest, index) => {
            const Icon = interestIcon(interest.slug);
            return (
              <span key={`${interest.slug}-${index}`} className="flex items-center gap-2 rounded-full border border-ink-700 bg-ink-900 px-4 py-2 text-sm text-fog-200">
                <Icon className="size-4 text-signal-300" /> {interest.label}
              </span>
            );
          })}
        </div>
      </div>

      <Section eyebrow="The problem" title={<>Group chats are where <span className="text-ember-300">plans go to die.</span></>}>
        <div className="grid gap-5 md:grid-cols-3">
          {PAINS.map((pain, index) => (
            <Reveal key={pain.title} delay={index * 0.08}>
              <div className="card h-full p-6">
                <pain.icon className="size-7 text-ember-300" />
                <p className="mt-4 font-display text-2xl font-semibold text-white">{pain.title}</p>
                <p className="mt-2 text-fog-300">{pain.text}</p>
              </div>
            </Reveal>
          ))}
        </div>
        <Reveal className="mt-10">
          <p className="max-w-3xl font-display text-2xl leading-snug text-fog-100 md:text-3xl">
            Allora Global fixes the waiting game. Every plan has a <span className="text-signal-300">minimum</span> and a <span className="text-gradient">live chance of happening</span>, so you can see which plans are real and be the yes that tips them over.
          </p>
        </Reveal>
      </Section>

      <Section id="how" eyebrow="How it works" title="Four steps from “anyone up for…?” to actually there.">
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          {STEPS.map((step, index) => (
            <Reveal key={step.title} delay={index * 0.08}>
              <div className="card h-full overflow-hidden">
                <div className="cover aspect-[4/3]">
                  <img src={step.image} alt="" loading="lazy" />
                  <span className="absolute left-4 top-4 z-10 grid size-10 place-items-center rounded-full bg-white font-display text-lg font-bold text-ink-950">{index + 1}</span>
                </div>
                <div className="p-5">
                  <step.icon className="size-6 text-signal-300" />
                  <p className="mt-3 font-display text-xl font-semibold text-white">{step.title}</p>
                  <p className="mt-2 text-sm leading-relaxed text-fog-300">{step.text}</p>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </Section>

      <Section id="odds" eyebrow="Will it happen?" title={<>Play with the <span className="text-gradient">odds.</span></>} description="Move the sliders. This is the same forecast every plan in the app runs, recalculated as people RSVP and make calls.">
        <OddsDemo />
        {(live.data?.items.length ?? 0) > 0 && (
          <div className="mt-16">
            <p className="mb-5 flex items-center gap-2 font-display text-2xl font-semibold text-white">
              <span className="relative flex size-2.5">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-signal-400 opacity-75" />
                <span className="relative inline-flex size-2.5 rounded-full bg-signal-400" />
              </span>
              Live right now
            </p>
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {live.data?.items.map((meetup) => (
                <MeetupCard key={meetup.id} meetup={meetup} />
              ))}
            </div>
          </div>
        )}
      </Section>

      <Section id="predict" eyebrow="Predict" title={<>Call it. <span className="text-gradient">Beat the network.</span> Climb the board.</>} description="Think the pickup game will fill? Think the book club won't? Make your call before RSVPs close. If you know something the forecast doesn't, you earn Foresight.">
        <div className="grid items-center gap-8 lg:grid-cols-[1fr_1.1fr]">
          <Reveal>
            <div className="card relative overflow-hidden p-8">
              <img src={ILLUSTRATIONS.trophy} alt="" className="mx-auto w-64 rounded-[28px]" style={{ animation: "float 7s ease-in-out infinite" }} />
              <div className="mt-6 grid grid-cols-3 gap-3 text-center">
                {[
                  { icon: Target, title: "Call it", text: "Yes or no, and how sure" },
                  { icon: Gauge, title: "Watch it", text: "RSVPs move the odds" },
                  { icon: Trophy, title: "Score it", text: "Beat the network" },
                ].map((item) => (
                  <div key={item.title}>
                    <item.icon className="mx-auto size-6 text-pulse-300" />
                    <p className="mt-2 font-semibold text-white">{item.title}</p>
                    <p className="text-xs text-fog-400">{item.text}</p>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>
          <Reveal delay={0.1}>
            <div className="card divide-y divide-ink-700/70">
              <p className="flex items-center justify-between p-4 font-display text-lg font-semibold text-white">
                Foresight leaderboard <Crown className="size-5 text-ember-300" />
              </p>
              {(top.data?.items ?? []).slice(0, 6).map((row) => (
                <div key={row.person.id} className="flex items-center gap-3 p-4">
                  <span className={clsx("w-6 text-center font-display text-lg font-bold", row.rank <= 3 ? "text-ember-300" : "text-fog-500")}>{row.rank}</span>
                  <Avatar src={row.person.portrait} name={row.person.name} size="md" level={row.person.level} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-fog-50">{row.person.name}</span>
                    <span className="block truncate text-xs text-fog-400">{[row.person.city, row.person.state].filter(Boolean).join(", ")}</span>
                  </span>
                  <span className="num font-bold text-signal-300">{signed(row.value)}</span>
                </div>
              ))}
            </div>
          </Reveal>
        </div>
      </Section>

      <Section id="groups" eyebrow="Groups" title={<>Find your <span className="text-gradient">regulars.</span></>} description="Groups are the people you keep showing up with. Join one with a tap, chat between plans, and get told the moment a new one is posted.">
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {(groups.data?.items ?? []).slice(0, 6).map((group, index) => (
            <Reveal key={group.id} delay={(index % 3) * 0.06}>
              <GroupCard group={group} />
            </Reveal>
          ))}
        </div>
      </Section>

      <Section eyebrow="Everything you're into" title={<>One app for <span className="text-gradient">every kind</span> of plan.</>} description="From dawn runs to supper clubs. If you can do it with a few other people, you can make it happen here.">
        <ModelStage />
        <div className="mt-12 grid grid-cols-2 gap-3 md:grid-cols-5">
          {VIBES.map((vibe, index) => (
            <Reveal key={vibe.mode} delay={index * 0.05}>
              <div className="group relative aspect-[3/4] overflow-hidden rounded-[22px] border border-ink-700">
                <img src={vibe.image} alt="" loading="lazy" className="absolute inset-0 size-full object-cover transition-transform duration-700 group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/20 to-transparent" />
                <div className="absolute inset-x-4 bottom-4">
                  <p className="font-display text-2xl font-bold text-white">{MODE_LABELS[vibe.mode]}</p>
                  <p className="text-xs text-fog-200">{vibe.text}</p>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </Section>

      <Section eyebrow="People on Earth" title={<>See who&apos;s around. <span className="text-gradient">On your terms.</span></>}>
        <div className="grid items-center gap-10 lg:grid-cols-2">
          <Reveal>
            <img src={ILLUSTRATIONS.globe} alt="" className="mx-auto w-full max-w-md rounded-[32px]" style={{ animation: "float 8s ease-in-out infinite" }} />
          </Reveal>
          <div className="flex flex-col gap-4">
            {[
              { icon: MapPin, title: "Real places, not virtual zones", text: "Put yourself on the globe where you actually are, and find plans and people nearby." },
              { icon: Lock, title: "You choose the precision", text: "City by default. Make it state-level, exact, or hidden. Meetup addresses unlock only for people who are going." },
              { icon: BellRing, title: "Say hi, or send an invite", text: "Tap a face to see what they're up to, message them, or invite them to a plan in two taps." },
            ].map((item, index) => (
              <Reveal key={item.title} delay={index * 0.08}>
                <div className="card flex gap-4 p-5">
                  <item.icon className="mt-1 size-6 shrink-0 text-signal-300" />
                  <span>
                    <span className="block font-display text-xl font-semibold text-white">{item.title}</span>
                    <span className="mt-1 block text-fog-300">{item.text}</span>
                  </span>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </Section>

      <Section eyebrow="Levels and badges" title={<>Show up. <span className="text-gradient">Level up.</span></>} description="Every plan you host, join, call or help happen earns XP. Badges mark the moments: your first call, your first plan that happened, the group you grew to 25.">
        <div className="grid gap-8 lg:grid-cols-[1fr_1.4fr]">
          <Reveal>
            <div className="card p-6">
              <p className="mb-4 font-display text-xl font-semibold text-white">The ladder</p>
              <ol className="flex flex-col gap-2">
                {LEVEL_TITLES.map((title, index) => (
                  <li key={title} className="flex items-center gap-3">
                    <span className="grid size-8 place-items-center rounded-full bg-gradient-to-br from-sky-500 to-signal-400 font-display text-sm font-bold text-ink-950" style={{ opacity: 0.45 + (index / LEVEL_TITLES.length) * 0.55 }}>
                      {index + 1}
                    </span>
                    <span className="text-fog-100">{title}</span>
                  </li>
                ))}
              </ol>
            </div>
          </Reveal>
          <Reveal delay={0.1}>
            <div className="card grid grid-cols-3 gap-6 p-6 sm:grid-cols-5">
              {BADGES.map((badge) => (
                <BadgeMedal key={badge.slug} badge={{ ...badge, awardedAt: "earned" }} />
              ))}
            </div>
          </Reveal>
        </div>
      </Section>

      <Section id="allora" eyebrow="Built on Allora" title={<>Forecasts that <span className="text-gradient">earn their trust.</span></>} description="The Allora Network is a decentralized network of AI models that get better by being scored against reality. Allora Global brings that idea to your weekend: many models, weighted by how right they've been.">
        <div className="grid gap-5 lg:grid-cols-3">
          <Reveal>
            <div className="card h-full p-6">
              <p className="flex items-center gap-2 text-sm text-fog-400">
                Allora block height <LiveTag />
              </p>
              <p className="mt-2 font-display text-4xl font-bold text-white">{network.data?.reachable ? network.data.latestBlockHeight?.toLocaleString() : network.isLoading ? "…" : "offline"}</p>
              <p className="mt-1 text-sm text-fog-400">{network.data?.chainId ?? config.data?.chain.chainId ?? "allora-testnet-1"}</p>
              <p className="mt-4 text-sm text-fog-300">Read live from the Allora chain. Link a verified Allora wallet to unlock paid plans and the On Chain badge.</p>
            </div>
          </Reveal>
          <Reveal delay={0.08}>
            <div className="card h-full p-6">
              <Wallet className="size-6 text-pulse-300" />
              <p className="mt-3 font-display text-xl font-semibold text-white">Many models, one honest number</p>
              <p className="mt-2 text-sm text-fog-300">Each plan's chance blends several forecasters. The ones that called past plans well get more say, the rest less, automatically, the way Allora weighs its inference workers.</p>
            </div>
          </Reveal>
          <Reveal delay={0.16}>
            <div className="card h-full p-6">
              <p className="font-display text-xl font-semibold text-white">What&apos;s live in this deployment</p>
              <ul className="mt-3 space-y-2.5 text-sm text-fog-300">
                <li className="flex items-start gap-2">
                  <LiveTag /> Chain reads and wallet ownership proofs.
                </li>
                <li className="flex items-start gap-2">
                  <LiveTag label="Real" /> Accounts, meetups, groups, calls and their scores.
                </li>
                <li className="flex items-start gap-2">
                  <SimulatedTag /> The AI-matching topic runs locally{config.data?.executionMode === "simulation" ? ", and ALLO balances are simulated" : ""}.
                </li>
              </ul>
              <Link href="/research" className="mt-4 inline-flex items-center gap-1 text-sm text-signal-300 hover:underline">
                Research and evidence <ArrowRight className="size-3.5" />
              </Link>
            </div>
          </Reveal>
        </div>
      </Section>

      <Section eyebrow="Trust" title="Built so showing up feels safe.">
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          {[
            { icon: UserCheck, title: "Verified phones", text: "Add and verify a phone number for a trusted badge on your profile." },
            { icon: ShieldCheck, title: "Block and privacy controls", text: "Choose who can message you, make offers, see your calls and find you." },
            { icon: Lock, title: "Addresses stay private", text: "Exact meeting points are shared only with people who are going." },
            { icon: Handshake, title: "Clear terms", text: "Any cost share or deposit is shown before you say yes. Nothing hidden." },
          ].map((item, index) => (
            <Reveal key={item.title} delay={index * 0.06}>
              <div className="card h-full p-6">
                <item.icon className="size-6 text-signal-300" />
                <p className="mt-3 font-display text-xl font-semibold text-white">{item.title}</p>
                <p className="mt-2 text-sm text-fog-300">{item.text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </Section>

      <Section eyebrow="Questions" title="Good questions.">
        <div className="mx-auto flex max-w-3xl flex-col gap-3">
          {FAQ.map((item) => (
            <details key={item.q} className="group card p-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-display text-lg font-semibold text-white">
                {item.q}
                <ChevronDown className="size-5 shrink-0 text-fog-400 transition-transform group-open:rotate-180" />
              </summary>
              <p className="mt-3 leading-relaxed text-fog-300">{item.a}</p>
            </details>
          ))}
        </div>
      </Section>

      <section className="mx-auto max-w-7xl px-4 pb-24 md:px-6">
        <div className="relative overflow-hidden rounded-[36px] border border-ink-700">
          <img src={SCENES.hero} alt="" className="absolute inset-0 size-full object-cover opacity-50" />
          <div className="absolute inset-0 bg-gradient-to-r from-ink-950 via-ink-950/80 to-ink-950/30" />
          <div className="relative flex flex-col items-start gap-6 p-8 md:p-16">
            <h2 className="max-w-2xl font-display text-4xl font-bold leading-[1.02] text-white md:text-6xl">
              Your next plan is <span className="text-gradient">one yes away.</span>
            </h2>
            <p className="max-w-xl text-lg text-fog-200">Join free, pick what you love, and see what&apos;s about to happen near you tonight.</p>
            <ButtonLink href={me.data ? "/app" : "/register"} size="lg" icon={<ArrowRight className="size-5" />}>
              {me.data ? "Open the app" : "Get started free"}
            </ButtonLink>
          </div>
        </div>
      </section>
    </div>
  );
}
