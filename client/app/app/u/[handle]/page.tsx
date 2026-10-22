"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import clsx from "clsx";
import { CalendarDays, Globe, Handshake, Link2, MapPin, MessageCircle, Pencil, Phone, ShieldCheck, Wallet } from "lucide-react";
import { Suspense, useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { shortAddress } from "@/lib/format";
import { useConnections, useMeetups, useMyCalls, usePerson } from "@/lib/social";
import { Button, ButtonLink } from "@/components/ui/button";
import { ErrorState, SkeletonList } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { Avatar } from "@/components/social/avatar";
import { MeetupCard, PersonCard, ShowcaseTag } from "@/components/social/cards";
import { FollowButton } from "@/components/social/follow-button";
import { InterestChip } from "@/components/social/interests";
import { EmptyArt, Segmented, StatTile } from "@/components/social/layout";
import { BadgeMedal } from "@/components/social/medal";
import { LevelRing } from "@/components/social/meters";
import { OfferDialog } from "@/components/social/offer-dialog";
import { signed } from "@/lib/format";

type Tab = "overview" | "meetups" | "calls" | "badges" | "followers" | "following";

function Profile() {
  const { handle } = useParams<{ handle: string }>();
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const person = usePerson(handle);
  const [tab, setTab] = useState<Tab>((params.get("tab") as Tab) || "overview");
  const [offerOpen, setOfferOpen] = useState(false);
  const hosting = useMeetups({ host: handle, when: "upcoming", limit: 12 }, { enabled: tab === "meetups" || tab === "overview" });
  const past = useMeetups({ host: handle, when: "past", limit: 12 }, { enabled: tab === "meetups" });
  const followers = useConnections(handle, "followers", tab === "followers");
  const following = useConnections(handle, "following", tab === "following");
  const myCalls = useMyCalls(tab === "calls" && Boolean(person.data?.self));
  const message = useMutation({
    mutationFn: () => api<{ id: string }>("/api/messages/conversations", { method: "POST", body: { handle } }),
    onSuccess: (conversation) => router.push(`/app/messages?c=${conversation.id}`),
    onError: (error) => toast.push({ tone: "error", title: "Can't message", description: errorMessage(error) }),
  });

  if (person.isLoading) return <SkeletonList rows={4} />;
  if (person.error || !person.data) return <ErrorState error={person.error} onRetry={() => person.refetch()} title="Profile not found" />;
  const p = person.data;
  const links = Object.entries(p.links).filter(([, url]) => url);
  const earned = p.badges.filter((badge) => badge.awardedAt);

  return (
    <div className="mx-auto max-w-6xl">
      <section className="card overflow-hidden">
        <div className="relative h-44 md:h-64">
          {p.banner ? <img src={p.banner} alt="" className="size-full object-cover" /> : <div className="hero-glow size-full bg-ink-800" />}
          <div className="absolute inset-0 bg-gradient-to-t from-ink-900 via-transparent to-transparent" />
        </div>
        <div className="relative px-5 pb-6 md:px-8">
          <div className="-mt-16 flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-end gap-4">
              <Avatar src={p.portrait} name={p.name} size="2xl" ring />
              <div className="pb-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-2xl font-bold text-fog-50 md:text-3xl">{p.name}</h1>
                  {p.isShowcase && <ShowcaseTag />}
                  {p.phoneVerified && <ShieldCheck className="size-5 text-signal-300" aria-label="Verified phone" />}
                  {p.wallet && <Wallet className="size-5 text-pulse-300" aria-label="Linked Allora wallet" />}
                </div>
                <p className="text-sm text-fog-400">
                  @{p.handle}
                  {p.pronouns && ` · ${p.pronouns}`}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pb-2">
              {p.self ? (
                <ButtonLink href="/app/settings" variant="secondary" icon={<Pencil className="size-4" />}>
                  Edit profile
                </ButtonLink>
              ) : (
                <>
                  <FollowButton handle={p.handle} following={p.following} size="md" />
                  {p.canMessage && (
                    <Button variant="secondary" icon={<MessageCircle className="size-4" />} onClick={() => message.mutate()} loading={message.isPending}>
                      Message
                    </Button>
                  )}
                  {p.canOffer && (
                    <Button variant="secondary" icon={<Handshake className="size-4" />} onClick={() => setOfferOpen(true)}>
                      Make an offer
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>
          {p.headline && <p className="mt-4 max-w-3xl text-lg text-fog-100">{p.headline}</p>}
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-fog-400">
            {(p.city || p.state) && (
              <span className="flex items-center gap-1.5">
                <MapPin className="size-4" /> {[p.city, p.state].filter(Boolean).join(", ")}
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <CalendarDays className="size-4" /> Joined {new Date(p.joinedAt).toLocaleDateString(undefined, { month: "long", year: "numeric" })}
            </span>
            {p.phone && (
              <span className="flex items-center gap-1.5">
                <Phone className="size-4" /> {p.phone}
              </span>
            )}
            {p.wallet && (
              <span className="num flex items-center gap-1.5">
                <Wallet className="size-4" /> {shortAddress(p.wallet, 10, 4)}
              </span>
            )}
            {p.followsYou && <span className="rounded-full bg-ink-700 px-2 py-0.5 text-xs text-fog-200">Follows you</span>}
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-6">
            <LevelRing level={p.progress.level} ratio={p.progress.ratio} size={76} title={`${p.progress.intoLevel} of ${p.progress.forNext} XP to the next level`} />
            <div>
              <p className="font-display text-lg font-semibold text-fog-50">{p.progress.title}</p>
              <p className="text-sm text-fog-400">
                {p.progress.xp} XP · {p.progress.forNext - p.progress.intoLevel} to level {p.progress.level + 1}
              </p>
            </div>
            <div className="flex gap-6 text-sm">
              <button type="button" onClick={() => setTab("followers")} className="text-left">
                <span className="num block text-xl font-bold text-fog-50">{p.stats.followers}</span>
                <span className="text-fog-400">followers</span>
              </button>
              <button type="button" onClick={() => setTab("following")} className="text-left">
                <span className="num block text-xl font-bold text-fog-50">{p.stats.following}</span>
                <span className="text-fog-400">following</span>
              </button>
              <span>
                <span className={clsx("num block text-xl font-bold", p.foresight >= 0 ? "text-signal-300" : "text-bad")}>{signed(p.foresight)}</span>
                <span className="text-fog-400">Foresight{p.progress.foresightRank ? ` · #${p.progress.foresightRank}` : ""}</span>
              </span>
            </div>
          </div>
        </div>
      </section>

      <div className="mt-6">
        <Segmented
          label="Profile sections"
          value={tab}
          onChange={setTab}
          items={[
            { value: "overview", label: "Overview" },
            { value: "meetups", label: "Meetups" },
            ...(p.self ? [{ value: "calls" as const, label: "My calls" }] : []),
            { value: "badges", label: `Badges ${earned.length}/${p.badges.length}` },
            { value: "followers", label: "Followers" },
            { value: "following", label: "Following" },
          ]}
        />
      </div>

      <div className="mt-6">
        {tab === "overview" && (
          <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            <div className="flex flex-col gap-6">
              <section className="card p-5">
                <h2 className="font-display text-lg font-semibold text-fog-50">About</h2>
                <p className="mt-2 whitespace-pre-line text-fog-200">{p.hidden ? "Sign in to see this profile." : p.bio || "No bio yet."}</p>
                {p.languages.length > 0 && (
                  <p className="mt-3 flex items-center gap-2 text-sm text-fog-400">
                    <Globe className="size-4" /> {p.languages.join(", ")}
                  </p>
                )}
                {links.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {links.map(([kind, url]) => (
                      <a key={kind} href={url} target="_blank" rel="noreferrer nofollow" className="flex items-center gap-1.5 rounded-full border border-ink-600 px-3 py-1 text-xs capitalize text-fog-200 hover:text-fog-50">
                        <Link2 className="size-3.5" /> {kind}
                      </a>
                    ))}
                  </div>
                )}
              </section>
              <section className="card p-5">
                <h2 className="font-display text-lg font-semibold text-fog-50">Into</h2>
                <div className="mt-3 flex flex-wrap gap-2">
                  {p.interests.length === 0 && <p className="text-sm text-fog-500">No interests yet.</p>}
                  {p.interests.map((slug) => (
                    <InterestChip key={slug} slug={slug} size="md" />
                  ))}
                </div>
              </section>
              <section>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="font-display text-lg font-semibold text-fog-50">Hosting next</h2>
                  <button type="button" className="text-sm text-signal-300 hover:underline" onClick={() => setTab("meetups")}>
                    All meetups
                  </button>
                </div>
                {hosting.data?.items.length === 0 && <p className="text-sm text-fog-500">Nothing scheduled right now.</p>}
                <div className="grid gap-4 md:grid-cols-2">
                  {hosting.data?.items.slice(0, 4).map((meetup) => (
                    <MeetupCard key={meetup.id} meetup={meetup} compact />
                  ))}
                </div>
              </section>
            </div>
            <div className="flex flex-col gap-6">
              <div className="grid grid-cols-2 gap-3">
                <StatTile label="Hosted" value={p.stats.hosted} hint={`${p.stats.happened} happened`} accent="ember" />
                <StatTile label="Went to" value={p.stats.attended} hint="meetups that happened" accent="sky" />
                <StatTile label="Calls" value={p.stats.calls} hint={`${p.stats.beatNetwork} beat the network`} accent="pulse" />
                <StatTile label="Groups" value={p.stats.groups} accent="signal" />
              </div>
              <section className="card p-5">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-semibold text-fog-50">Badges</h2>
                  <button type="button" className="text-sm text-signal-300 hover:underline" onClick={() => setTab("badges")}>
                    See all
                  </button>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-4">
                  {earned.slice(0, 6).map((badge) => (
                    <BadgeMedal key={badge.slug} badge={badge} />
                  ))}
                  {earned.length === 0 && <p className="col-span-3 text-sm text-fog-500">No badges yet.</p>}
                </div>
              </section>
            </div>
          </div>
        )}
        {tab === "meetups" && (
          <div className="flex flex-col gap-8">
            <section>
              <h2 className="mb-3 font-display text-lg font-semibold text-fog-50">Upcoming</h2>
              {hosting.data?.items.length === 0 && <EmptyArt art="ticket" title="Nothing coming up" />}
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {hosting.data?.items.map((meetup) => (
                  <MeetupCard key={meetup.id} meetup={meetup} />
                ))}
              </div>
            </section>
            <section>
              <h2 className="mb-3 font-display text-lg font-semibold text-fog-50">Past</h2>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {past.data?.items.map((meetup) => (
                  <MeetupCard key={meetup.id} meetup={meetup} compact />
                ))}
              </div>
            </section>
          </div>
        )}
        {tab === "calls" && p.self && (
          <div className="flex flex-col gap-3">
            {myCalls.data?.items.length === 0 && <EmptyArt art="dial" title="No calls yet" description="Pick a plan and say whether it will happen." action={<ButtonLink href="/app/predict">Make a call</ButtonLink>} />}
            {myCalls.data?.items.map((item) => (
              <Link key={item.meetup.id} href={`/app/meetups/${item.meetup.id}`} className="card card-hover flex items-center gap-4 p-3">
                <img src={item.meetup.cover} alt="" className="size-14 rounded-[12px] object-cover" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-fog-50">{item.meetup.title}</p>
                  <p className="text-xs text-fog-400">
                    You said {Math.round(item.probability * 100)}% · network said {Math.round(item.network * 100)}%
                  </p>
                </div>
                {item.points === null ? (
                  <span className="rounded-full bg-ink-700 px-2.5 py-1 text-xs text-fog-300">Open</span>
                ) : (
                  <span className={clsx("num rounded-full px-2.5 py-1 text-sm font-bold", item.points >= 0 ? "bg-signal-400/15 text-signal-300" : "bg-bad/15 text-bad")}>{signed(item.points)}</span>
                )}
              </Link>
            ))}
          </div>
        )}
        {tab === "badges" && (
          <div className="card grid grid-cols-3 gap-6 p-6 sm:grid-cols-4 lg:grid-cols-6">
            {p.badges.map((badge) => (
              <BadgeMedal key={badge.slug} badge={badge} size="lg" />
            ))}
          </div>
        )}
        {(tab === "followers" || tab === "following") && (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {(tab === "followers" ? followers : following).data?.items.map((person) => (
              <PersonCard key={person.id} person={person} />
            ))}
            {(tab === "followers" ? followers : following).data?.items.length === 0 && (
              <div className="md:col-span-2 xl:col-span-3">
                <EmptyArt art="globe" title={tab === "followers" ? "No followers yet" : "Not following anyone yet"} />
              </div>
            )}
          </div>
        )}
      </div>
      {!p.self && <OfferDialog open={offerOpen} onClose={() => setOfferOpen(false)} toHandle={p.handle} toName={p.name} />}
    </div>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<SkeletonList rows={4} />}>
      <Profile />
    </Suspense>
  );
}
