"use client";

import Link from "next/link";
import clsx from "clsx";
import { CalendarClock, Globe2, Lock, MapPin, Sparkles, Users } from "lucide-react";
import type { GroupCardDto, MeetupCardDto, OfferDto, PersonCardDto } from "@allora-global/shared/contracts";
import { MODE_LABELS } from "@allora-global/shared/domain";
import { modeColorVar } from "@/components/ui/badges";
import { eventTime, until } from "@/lib/format";
import { Avatar, AvatarStack } from "./avatar";
import { FollowButton } from "./follow-button";
import { InterestChip } from "./interests";
import { ChancePill, FillBar } from "./meters";

export function ModeTag({ mode, className }: { mode: keyof typeof MODE_LABELS; className?: string }) {
  return (
    <span className={clsx("inline-flex items-center gap-1.5 rounded-full bg-ink-950/70 px-2.5 py-1 text-[11px] font-semibold text-fog-100 backdrop-blur", className)}>
      <span className="size-2 rounded-full" style={{ background: modeColorVar(mode) }} aria-hidden="true" />
      {MODE_LABELS[mode]}
    </span>
  );
}

export function ShowcaseTag() {
  return (
    <span className="rounded-full border border-white/15 bg-ink-950/60 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-fog-300 backdrop-blur" title="Seeded community member or plan, shown so the platform is never empty">
      Showcase
    </span>
  );
}

export function MeetupCard({ meetup, compact = false }: { meetup: MeetupCardDto; compact?: boolean }) {
  const need = Math.max(0, meetup.minGoing - meetup.going);
  const open = meetup.status === "open";
  const time = eventTime(meetup.startsAt, meetup);
  return (
    <Link href={`/app/meetups/${meetup.id}`} className="card card-hover group flex flex-col">
      <div className={clsx("cover", compact ? "aspect-[16/8]" : "aspect-[16/9]")}>
        <img src={meetup.cover} alt="" loading="lazy" />
        <div className="absolute left-3 top-3 z-10 flex flex-wrap gap-1.5">
          <ModeTag mode={meetup.mode} />
          {meetup.isShowcase && <ShowcaseTag />}
        </div>
        <ChancePill value={meetup.chance} status={meetup.status} className="absolute right-3 top-3 z-10" />
        <div className="absolute inset-x-3 bottom-3 z-10">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ember-200">
            {time.day} · {time.clock}
            {time.zone && ` ${time.zone}`}
          </p>
          <h3 className="mt-0.5 line-clamp-2 font-display text-lg font-semibold leading-tight text-white">{meetup.title}</h3>
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-center gap-2 text-xs text-fog-300">
          {meetup.online ? <Globe2 className="size-3.5 shrink-0 text-fog-500" /> : <MapPin className="size-3.5 shrink-0 text-fog-500" />}
          <span className="truncate">{meetup.placeLabel}</span>
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="text-fog-200">
              <span className="num font-semibold text-fog-50">{meetup.going}</span> going · needs <span className="num">{meetup.minGoing}</span>
            </span>
            {open ? (
              <span className={need > 0 ? "text-ember-300" : "text-signal-300"}>{need > 0 ? `${need} more to happen` : "Minimum met"}</span>
            ) : (
              <span className="text-fog-500">{until(meetup.startsAt)}</span>
            )}
          </div>
          <FillBar going={meetup.going} min={meetup.minGoing} capacity={meetup.capacity} />
        </div>
        <div className="mt-auto flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-2">
            <AvatarStack people={meetup.attendees} max={4} size="xs" total={meetup.going} />
            <span className="truncate text-xs text-fog-400">by {meetup.host.name}</span>
          </span>
          <span className="flex shrink-0 items-center gap-2 text-xs">
            {meetup.myRsvp && <span className="rounded-full bg-signal-400/15 px-2 py-0.5 font-medium text-signal-200">{meetup.myRsvp === "going" ? "You're going" : meetup.myRsvp === "maybe" ? "Maybe" : "Not going"}</span>}
            {meetup.myCall !== null ? (
              <span className="rounded-full bg-pulse-500/15 px-2 py-0.5 font-medium text-pulse-300">Your call {Math.round(meetup.myCall * 100)}%</span>
            ) : open && meetup.calls > 0 ? (
              <span className="flex items-center gap-1 text-fog-400">
                <Sparkles className="size-3" /> {meetup.calls} calls
              </span>
            ) : null}
          </span>
        </div>
      </div>
    </Link>
  );
}

export function GroupCard({ group }: { group: GroupCardDto }) {
  return (
    <Link href={`/app/groups/${group.slug}`} className="card card-hover group flex flex-col">
      <div className="cover aspect-[16/7]">
        <img src={group.banner} alt="" loading="lazy" />
        <div className="absolute left-3 top-3 z-10 flex gap-1.5">
          <ModeTag mode={group.mode} />
          {group.isShowcase && <ShowcaseTag />}
        </div>
        {group.visibility === "private" && (
          <span className="absolute right-3 top-3 z-10 flex items-center gap-1 rounded-full bg-ink-950/70 px-2 py-1 text-[11px] text-fog-200">
            <Lock className="size-3" /> Private
          </span>
        )}
      </div>
      <div className="relative flex flex-1 flex-col gap-3 p-4 pt-8">
        <span className="absolute -top-7 left-4 grid size-14 place-items-center overflow-hidden rounded-[16px] border-4 border-ink-850 bg-gradient-to-br from-sky-500 via-pulse-500 to-signal-500 font-display text-xl font-bold text-white shadow-lg">
          {group.avatar ? <img src={group.avatar} alt="" className="size-full object-cover" /> : group.name.slice(0, 1)}
        </span>
        <div>
          <h3 className="font-display text-lg font-semibold leading-tight text-fog-50 group-hover:text-white">{group.name}</h3>
          <p className="mt-1 line-clamp-2 text-sm text-fog-300">{group.tagline || "A group on Allora Global."}</p>
        </div>
        <div className="mt-auto flex items-center justify-between gap-2 text-xs text-fog-400">
          <span className="flex items-center gap-2">
            <AvatarStack people={group.members} max={4} size="xs" total={group.memberCount} />
            <span className="flex items-center gap-1">
              <Users className="size-3.5" /> {group.memberCount}
            </span>
          </span>
          <span className="flex items-center gap-2">
            {group.upcoming > 0 && (
              <span className="flex items-center gap-1 text-signal-300">
                <CalendarClock className="size-3.5" /> {group.upcoming} upcoming
              </span>
            )}
            {group.state ? <span>{group.city ? `${group.city}, ${group.state}` : group.state}</span> : <span>Online</span>}
          </span>
        </div>
        {group.myStatus && (
          <span className="absolute right-4 top-3 rounded-full bg-signal-400/15 px-2 py-0.5 text-[11px] font-medium text-signal-200">{group.myStatus === "pending" ? "Requested" : group.myRole === "owner" ? "Owner" : "Member"}</span>
        )}
      </div>
    </Link>
  );
}

export function PersonCard({ person }: { person: PersonCardDto }) {
  return (
    <Link href={`/app/u/${person.handle}`} className="card card-hover flex flex-col gap-3 p-4">
      <div className="flex items-start gap-3">
        <Avatar src={person.portrait} name={person.name} size="lg" level={person.level} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-fog-50">{person.name}</p>
          <p className="truncate text-xs text-fog-400">@{person.handle}</p>
          {(person.city || person.state) && (
            <p className="mt-1 flex items-center gap-1 truncate text-xs text-fog-400">
              <MapPin className="size-3" /> {[person.city, person.state].filter(Boolean).join(", ")}
            </p>
          )}
        </div>
        <FollowButton handle={person.handle} following={person.following} />
      </div>
      {person.headline && <p className="line-clamp-2 text-sm text-fog-200">{person.headline}</p>}
      <div className="flex flex-wrap gap-1.5">
        {person.interests.slice(0, 3).map((slug) => (
          <InterestChip key={slug} slug={slug} />
        ))}
      </div>
      <div className="mt-auto flex items-center gap-4 border-t border-ink-700/70 pt-3 text-xs text-fog-400">
        <span>
          <span className="num font-semibold text-fog-100">{person.followers}</span> followers
        </span>
        <span>
          <span className={clsx("num font-semibold", person.foresight >= 0 ? "text-signal-300" : "text-bad")}>{person.foresight}</span> Foresight
        </span>
        {person.isShowcase && <span className="ml-auto text-[10px] uppercase tracking-wider text-fog-500">Showcase</span>}
        {person.followsYou && <span className="ml-auto rounded-full bg-ink-700 px-2 py-0.5 text-[10px] text-fog-200">Follows you</span>}
      </div>
    </Link>
  );
}

export function OfferCard({ offer, action }: { offer: OfferDto; action?: React.ReactNode }) {
  return (
    <article className="card flex flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <Link href={`/app/u/${offer.from.handle}`} className="flex min-w-0 items-center gap-2.5">
          <Avatar src={offer.from.portrait} name={offer.from.name} size="md" />
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-fog-50">{offer.from.name}</span>
            <span className="block truncate text-xs text-fog-400">{offer.placeLabel || "Anywhere"}</span>
          </span>
        </Link>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className={clsx("rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider", offer.kind === "offer" ? "bg-signal-400/15 text-signal-200" : "bg-ember-400/15 text-ember-200")}>
            {offer.kind === "offer" ? "Offering" : "Looking for"}
          </span>
          {offer.isShowcase && <ShowcaseTag />}
        </span>
      </div>
      <div>
        <h3 className="font-display text-lg font-semibold leading-snug text-fog-50">{offer.title}</h3>
        {offer.body && <p className="mt-1 line-clamp-3 text-sm text-fog-300">{offer.body}</p>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {offer.interests.slice(0, 3).map((slug) => (
          <InterestChip key={slug} slug={slug} />
        ))}
      </div>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-ink-700/70 pt-3 text-xs text-fog-400">
        <span className="flex flex-wrap gap-x-3 gap-y-1">
          {offer.whenText && <span>{offer.whenText}</span>}
          {offer.price && <span className="text-fog-200">{offer.price}</span>}
          {offer.responseCount > 0 && <span>{offer.responseCount} replies</span>}
        </span>
        {action}
      </div>
    </article>
  );
}
