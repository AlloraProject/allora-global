"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Ban, CalendarClock, Check, ChevronDown, Clock, Globe2, HelpCircle, Lock, MapPin, Share2, Users, X } from "lucide-react";
import { useState } from "react";
import type { MeetupDetailDto, RsvpStatus } from "@allora-global/shared/contracts";
import { api, errorMessage } from "@/lib/api";
import { eventTime, relative, signed, until } from "@/lib/format";
import { socialKeys, useMeetup } from "@/lib/social";
import { keys, useMe } from "@/lib/queries";
import { Button, ButtonLink } from "@/components/ui/button";
import { ErrorState, SkeletonList } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { Avatar, AvatarStack } from "@/components/social/avatar";
import { CallWidget, ForecastBreakdown } from "@/components/social/call-widget";
import { ModeTag, ShowcaseTag } from "@/components/social/cards";
import { InterestChip } from "@/components/social/interests";
import { ChanceGauge, FillBar } from "@/components/social/meters";
import { Thread } from "@/components/social/thread";
import { Countdown } from "@/components/ui/data";

export default function MeetupPage() {
  const { id } = useParams<{ id: string }>();
  const me = useMe();
  const meetup = useMeetup(id);
  const queryClient = useQueryClient();
  const toast = useToast();
  const [showForecast, setShowForecast] = useState(false);
  const set = (detail: MeetupDetailDto) => queryClient.setQueryData(socialKeys.meetup(id), detail);
  const rsvp = useMutation({
    mutationFn: (status: RsvpStatus | "none") => api<MeetupDetailDto>(`/api/meetups/${id}/rsvp`, { method: "POST", body: { status } }),
    onSuccess: (detail, status) => {
      set(detail);
      void queryClient.invalidateQueries({ queryKey: ["meetups"] });
      void queryClient.invalidateQueries({ queryKey: keys.me });
      void queryClient.invalidateQueries({ queryKey: socialKeys.progress });
      if (status === "going") {
        const short = detail.minGoing - detail.going;
        const confirmed = short > 0 ? `It needs ${short} more to happen; you'll hear the moment it does.` : "It has enough people, so it's on.";
        const unlocked = detail.address ? "The address is now visible to you." : detail.onlineUrl ? "The join link is now visible to you." : "";
        toast.push({ tone: "success", title: "You're going", description: `${confirmed} ${unlocked}`.trim() });
      }
    },
    onError: (error) => toast.push({ tone: "error", title: "Could not update your RSVP", description: errorMessage(error) }),
  });
  const cancel = useMutation({
    mutationFn: () => api<MeetupDetailDto>(`/api/meetups/${id}/cancel`, { method: "POST" }),
    onSuccess: set,
    onError: (error) => toast.push({ tone: "error", title: "Could not cancel", description: errorMessage(error) }),
  });

  if (meetup.isLoading) return <SkeletonList rows={4} />;
  if (meetup.error || !meetup.data) return <ErrorState error={meetup.error} title="Meetup not found" onRetry={() => meetup.refetch()} />;
  const m = meetup.data;
  const need = Math.max(0, m.minGoing - m.going);
  const open = m.status === "open";
  const settled = m.happened;
  const start = eventTime(m.startsAt, m);
  const end = eventTime(m.endsAt, m);
  const span = `${start.day} · ${start.clock}–${end.clock}${start.zone ? ` ${start.zone}` : ""}`;
  const share = async () => {
    const url = `${window.location.origin}/app/meetups/${m.id}`;
    try {
      if (navigator.share) await navigator.share({ title: m.title, url });
      else {
        await navigator.clipboard.writeText(url);
        toast.push({ tone: "success", title: "Link copied" });
      }
    } catch {
      return;
    }
  };

  return (
    <div className="mx-auto max-w-6xl">
      <section className="relative overflow-hidden rounded-[28px] border border-ink-700">
        <img src={m.cover} alt="" className="absolute inset-0 size-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/70 to-ink-950/10" />
        <div className="relative flex min-h-[320px] flex-col justify-end gap-4 p-6 md:min-h-[400px] md:p-10">
          <div className="flex flex-wrap gap-2">
            <ModeTag mode={m.mode} />
            {m.group && (
              <Link href={`/app/groups/${m.group.slug}`} className="rounded-full bg-ink-950/70 px-2.5 py-1 text-[11px] font-semibold text-fog-100 backdrop-blur hover:text-white">
                {m.group.name}
              </Link>
            )}
            {m.isShowcase && <ShowcaseTag />}
          </div>
          <h1 className="max-w-3xl font-display text-3xl font-bold leading-tight text-white md:text-5xl">{m.title}</h1>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-fog-100">
            <span className="flex items-center gap-2">
              <CalendarClock className="size-4 text-ember-300" /> {span}
            </span>
            <span className="flex items-center gap-2">
              {m.online ? <Globe2 className="size-4 text-ember-300" /> : <MapPin className="size-4 text-ember-300" />} {m.placeLabel}
            </span>
            <Link href={`/app/u/${m.host.handle}`} className="flex items-center gap-2 hover:text-white">
              <Avatar src={m.host.portrait} name={m.host.name} size="sm" /> Hosted by {m.host.name}
            </Link>
          </div>
        </div>
      </section>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_380px]">
        <div className="flex flex-col gap-6">
          {m.status === "cancelled" && <div className="rounded-[16px] border border-bad/40 bg-bad/10 p-4 text-sm text-bad">The host cancelled this meetup. Calls on it are void.</div>}
          {m.status === "not_enough" && (
            <div className="rounded-[16px] border border-ember-500/40 bg-ember-500/10 p-4 text-sm text-ember-100">
              It needed {m.minGoing} people and had {m.going} when RSVPs closed, so it didn&apos;t happen. Calls are settled.
            </div>
          )}
          {(m.status === "happening" || m.status === "completed") && (
            <div className="rounded-[16px] border border-signal-500/40 bg-signal-500/10 p-4 text-sm text-signal-100">
              {m.status === "happening" ? "Confirmed: enough people committed. See you there." : "This meetup happened."}
            </div>
          )}

          <section className="card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-display text-2xl font-bold text-fog-50">
                  {m.going} going <span className="text-base font-normal text-fog-400">of {m.minGoing} needed · {m.capacity} max</span>
                </p>
                {open && <p className={clsx("text-sm", need > 0 ? "text-ember-300" : "text-signal-300")}>{need > 0 ? `${need} more ${need === 1 ? "person" : "people"} to happen` : "The minimum is met"}</p>}
              </div>
              {open && (
                <p className="text-sm text-fog-400">
                  RSVPs close in <Countdown to={m.rsvpDeadline} className="font-semibold" />
                </p>
              )}
            </div>
            <div className="mt-4">
              <FillBar going={m.going} min={m.minGoing} capacity={m.capacity} />
            </div>
            {m.canRsvp && (
              <div className="mt-5 grid grid-cols-3 gap-2">
                {(
                  [
                    { status: "going", label: "Going", icon: Check },
                    { status: "maybe", label: "Maybe", icon: HelpCircle },
                    { status: "declined", label: "Can't", icon: X },
                  ] as const
                ).map((option) => (
                  <Button
                    key={option.status}
                    variant={m.myRsvp === option.status ? (option.status === "going" ? "signal" : "secondary") : "ghost"}
                    className={clsx("border border-ink-600", m.myRsvp === option.status && "ring-2 ring-signal-400/40")}
                    icon={<option.icon className="size-4" />}
                    loading={rsvp.isPending && rsvp.variables === option.status}
                    onClick={() => rsvp.mutate(m.myRsvp === option.status ? "none" : option.status)}
                  >
                    {option.label}
                  </Button>
                ))}
              </div>
            )}
            {!me.data && open && (
              <ButtonLink href={`/login?next=/app/meetups/${m.id}`} className="mt-5">
                Sign in to RSVP
              </ButtonLink>
            )}
            {m.isHost && open && <p className="mt-4 text-sm text-fog-400">You&apos;re hosting, so you count as going.</p>}
          </section>

          <section className="card p-5">
            <h2 className="font-display text-lg font-semibold text-fog-50">About</h2>
            <p className="mt-2 whitespace-pre-line text-fog-200">{m.description || "No details yet."}</p>
            {m.interests.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {m.interests.map((slug) => (
                  <InterestChip key={slug} slug={slug} />
                ))}
              </div>
            )}
            <div className="mt-5 grid gap-3 rounded-[14px] border border-ink-700 bg-ink-900/60 p-4 text-sm">
              <p className="flex items-center gap-2 text-fog-200">
                <Clock className="size-4 text-fog-400" /> {span} · starts {until(m.startsAt)}
              </p>
              {m.address ? (
                <p className="flex items-center gap-2 text-fog-50">
                  <MapPin className="size-4 text-signal-300" /> {m.address}
                </p>
              ) : m.onlineUrl ? (
                <a href={m.onlineUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-signal-300 hover:underline">
                  <Globe2 className="size-4" /> Join link
                </a>
              ) : (
                <p className="flex items-center gap-2 text-fog-400">
                  <Lock className="size-4" /> The exact {m.online ? "link" : "address"} is shared with people who are going.
                </p>
              )}
            </div>
          </section>

          <section className="card p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-fog-50">Who&apos;s coming</h2>
              <AvatarStack people={m.rsvps.going} max={8} size="sm" total={m.going} />
            </div>
            <div className="mt-4 flex flex-wrap gap-3">
              {m.rsvps.going.map((person) => (
                <Link key={person.id} href={`/app/u/${person.handle}`} className="flex items-center gap-2 rounded-full border border-ink-700 bg-ink-850 py-1 pl-1 pr-3 text-sm text-fog-100 hover:border-ink-500">
                  <Avatar src={person.portrait} name={person.name} size="sm" /> {person.name}
                  {person.id === m.host.id && <span className="text-[10px] uppercase tracking-wider text-ember-300">host</span>}
                </Link>
              ))}
            </div>
            {m.rsvps.maybe.length > 0 && (
              <p className="mt-4 text-sm text-fog-400">
                Maybe: {m.rsvps.maybe.map((person) => person.name).join(", ")}
              </p>
            )}
          </section>

          <section id="chat" className="card p-5">
            <h2 className="mb-4 font-display text-lg font-semibold text-fog-50">Chat</h2>
            {m.discussionId ? <Thread discussionId={m.discussionId} placeholder="Ask a question or say hi" emptyText="No messages yet. Ask the host something." /> : <p className="text-sm text-fog-500">Chat is closed.</p>}
          </section>
        </div>

        <aside className="flex flex-col gap-6 lg:sticky lg:top-24 lg:self-start">
          <section className="card flex flex-col items-center p-5">
            <ChanceGauge value={m.chance} low={m.chanceLow} high={m.chanceHigh} size={260} settled={settled} />
            <button type="button" onClick={() => setShowForecast(!showForecast)} className="mt-3 flex items-center gap-1 text-xs text-fog-400 hover:text-fog-100">
              How this is forecast <ChevronDown className={clsx("size-3.5 transition-transform", showForecast && "rotate-180")} />
            </button>
            {showForecast && (
              <div className="mt-4 w-full">
                <ForecastBreakdown workers={m.forecast} crowd={m.crowd} />
                <p className="mt-3 text-[11px] leading-relaxed text-fog-500">
                  Four models each give a chance; they&apos;re combined with weights that follow how well each one called past meetups, the way Allora weighs its inference workers.
                  {m.forecastAt && ` Updated ${relative(m.forecastAt)}.`}
                </p>
              </div>
            )}
          </section>

          {m.canCall && (
            <section className="card p-5">
              <h2 className="font-display text-lg font-semibold text-fog-50">Will it happen?</h2>
              <p className="mb-4 mt-1 text-sm text-fog-400">Make your call before RSVPs close. Beat the network to earn Foresight.</p>
              <CallWidget meetup={m} />
            </section>
          )}
          {!m.canCall && m.myCall !== null && (
            <section className="card p-5">
              <h2 className="font-display text-lg font-semibold text-fog-50">Your call</h2>
              <p className="mt-2 text-fog-200">
                You said <span className="font-semibold text-fog-50">{Math.round(m.myCall * 100)}%</span>
                {m.myCallNetwork !== null && <> when the network said {Math.round(m.myCallNetwork * 100)}%</>}.
              </p>
              {m.myCallPoints !== null && (
                <p className={clsx("mt-2 font-display text-3xl font-bold", m.myCallPoints >= 0 ? "text-signal-300" : "text-bad")}>{signed(m.myCallPoints)} Foresight</p>
              )}
            </section>
          )}

          {m.recentCalls.length > 0 && (
            <section className="card p-5">
              <h2 className="font-display text-lg font-semibold text-fog-50">Recent calls</h2>
              <ul className="mt-3 flex flex-col gap-2.5">
                {m.recentCalls.map((entry) => (
                  <li key={entry.person.id + entry.at} className="flex items-center gap-3 text-sm">
                    <Avatar src={entry.person.portrait} name={entry.person.name} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-fog-200">{entry.person.name}</span>
                    <span className={clsx("num rounded-full px-2 py-0.5 text-xs font-semibold", entry.probability >= 0.5 ? "bg-signal-400/15 text-signal-200" : "bg-bad/15 text-bad")}>
                      {entry.probability >= 0.5 ? "Yes" : "No"} {Math.round(Math.max(entry.probability, 1 - entry.probability) * 100)}%
                    </span>
                    {entry.points !== null && <span className={clsx("num text-xs", entry.points >= 0 ? "text-signal-300" : "text-bad")}>{signed(entry.points)}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="card flex flex-col gap-2 p-5">
            <Button variant="secondary" icon={<Share2 className="size-4" />} onClick={share}>
              Share this meetup
            </Button>
            {m.isHost && (m.status === "open" || m.status === "happening") && (
              <Button variant="danger" icon={<Ban className="size-4" />} loading={cancel.isPending} onClick={() => { if (window.confirm("Cancel this meetup? Everyone who joined will be told.")) cancel.mutate(); }}>
                Cancel meetup
              </Button>
            )}
            <p className="mt-1 flex items-center gap-1.5 text-xs text-fog-500">
              <Users className="size-3.5" /> {m.calls} {m.calls === 1 ? "person has" : "people have"} called it · {m.maybe} maybe
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
