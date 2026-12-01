"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Globe2, MapPin } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import type { MeetupDetailDto } from "@allora-global/shared/contracts";
import { GUILD_MODES, MODE_LABELS, type GuildMode } from "@allora-global/shared/domain";
import { COVERS, coverFor, forecastMeetup, imageSrc, INTERESTS, placeShort } from "@allora-global/shared/social";
import { api, errorMessage } from "@/lib/api";
import { useMe } from "@/lib/queries";
import { useGroups } from "@/lib/social";
import { day, clock } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Select, Textarea } from "@/components/ui/form";
import { SkeletonList } from "@/components/ui/feedback";
import { PlacePicker, type PlaceValue } from "@/components/ui/place-picker";
import { ImagePicker } from "@/components/social/image-picker";
import { InterestChip } from "@/components/social/interests";
import { ChanceGauge } from "@/components/social/meters";
import { ModeTag } from "@/components/social/cards";

const HOUR = 3_600_000;

function localDate(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function NewMeetup() {
  const me = useMe();
  const router = useRouter();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const myGroups = useGroups({ mine: true });
  const tomorrow = new Date(Date.now() + 26 * HOUR);
  // Starts at the host's own city; they can hold it anywhere.
  const home = me.data?.profile?.place;
  const [picked, setPicked] = useState<PlaceValue | null | undefined>(undefined);
  const place: PlaceValue | null = picked !== undefined ? picked : home?.city && home.state ? { state: home.state, city: home.city, street: null, lat: home.lat, lon: home.lon } : null;
  const placeLabel = place ? (place.street ? `${place.street}, ${place.city}` : placeShort(place)) : "";
  const [form, setForm] = useState({
    title: "",
    description: "",
    mode: "social" as GuildMode,
    interests: [] as string[],
    coverKey: null as string | null,
    groupSlug: params.get("group") ?? "",
    date: localDate(tomorrow),
    time: "18:30",
    hours: 2,
    closeHours: 2,
    online: false,
    address: "",
    onlineUrl: "",
    capacity: 10,
    minGoing: 4,
  });
  const startsAt = useMemo(() => new Date(`${form.date}T${form.time}`), [form.date, form.time]);
  const deadline = new Date(startsAt.getTime() - form.closeHours * HOUR);
  const preview = forecastMeetup({
    going: 1,
    maybe: 0,
    minGoing: form.minGoing,
    capacity: form.capacity,
    hoursOpen: 0,
    hoursLeft: Math.max(0, (deadline.getTime() - Date.now()) / HOUR),
    hostHosted: 0,
    hostHappened: 0,
    baseRate: 0.62,
    calls: [],
  });
  const cover = imageSrc(form.coverKey) ?? COVERS[coverFor(form.interests, form.mode)];
  const create = useMutation({
    mutationFn: () =>
      api<MeetupDetailDto>("/api/meetups", {
        method: "POST",
        body: {
          title: form.title,
          description: form.description,
          mode: form.mode,
          interests: form.interests,
          coverKey: form.coverKey,
          groupSlug: form.groupSlug || null,
          startsAt: startsAt.toISOString(),
          endsAt: new Date(startsAt.getTime() + form.hours * HOUR).toISOString(),
          rsvpDeadline: deadline.toISOString(),
          placeLabel: form.online ? "Online" : placeLabel.slice(0, 120),
          city: form.online ? null : (place?.city ?? null),
          state: form.online ? null : (place?.state ?? null),
          lat: form.online ? null : (place?.lat ?? null),
          lon: form.online ? null : (place?.lon ?? null),
          address: form.online ? null : form.address || null,
          onlineUrl: form.online ? form.onlineUrl || null : null,
          capacity: form.capacity,
          minGoing: form.minGoing,
        },
      }),
    onSuccess: async (meetup) => {
      await queryClient.invalidateQueries({ queryKey: ["meetups"] });
      router.push(`/app/meetups/${meetup.id}`);
    },
  });
  const suggestions = INTERESTS.filter((interest) => interest.mode === form.mode);
  const valid = form.title.trim().length >= 3 && (form.online || place !== null) && startsAt.getTime() > Date.now() + 15 * 60_000 && deadline.getTime() > Date.now() + 5 * 60_000;

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="font-display text-3xl font-bold text-fog-50 md:text-4xl">Host a meetup</h1>
      <p className="mt-1 text-fog-400">Set a minimum. If enough people commit before RSVPs close, it happens. Everyone sees the live chance.</p>
      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_360px]">
        <div className="flex flex-col gap-6">
          <section className="card flex flex-col gap-4 p-5">
            <Field label="What's the plan?">{(a) => <Input {...a} value={form.title} maxLength={100} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Saturday morning tennis doubles" className="text-lg" />}</Field>
            <Field label="Details">{(a) => <Textarea {...a} rows={4} maxLength={4000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="What to bring, skill level, how it works." />}</Field>
            <div>
              <p className="mb-2 text-xs font-medium text-fog-200">Kind</p>
              <div className="flex flex-wrap gap-1.5">
                {GUILD_MODES.map((mode) => (
                  <button key={mode} type="button" onClick={() => setForm({ ...form, mode, interests: [] })} className={clsx("rounded-full border px-3 py-1.5 text-sm", form.mode === mode ? "border-fog-50 bg-fog-50 text-ink-950" : "border-ink-600 text-fog-300")}>
                    {MODE_LABELS[mode]}
                  </button>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {suggestions.map((interest) => (
                  <InterestChip
                    key={interest.slug}
                    slug={interest.slug}
                    active={form.interests.includes(interest.slug)}
                    onClick={() => setForm({ ...form, interests: form.interests.includes(interest.slug) ? form.interests.filter((s) => s !== interest.slug) : [...form.interests, interest.slug].slice(0, 6) })}
                  />
                ))}
              </div>
            </div>
            {(myGroups.data?.items.length ?? 0) > 0 && (
              <Field label="Post in a group (optional)">
                {(a) => (
                  <Select {...a} value={form.groupSlug} onChange={(e) => setForm({ ...form, groupSlug: e.target.value })}>
                    <option value="">No group, just me</option>
                    {myGroups.data?.items.filter((group) => group.myStatus === "active").map((group) => (
                      <option key={group.slug} value={group.slug}>
                        {group.name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            )}
          </section>

          <section className="card flex flex-col gap-4 p-5">
            <h2 className="font-display text-lg font-semibold text-fog-50">When</h2>
            <div className="grid gap-4 sm:grid-cols-4">
              <Field label="Date">{(a) => <Input {...a} type="date" value={form.date} min={localDate(new Date())} onChange={(e) => setForm({ ...form, date: e.target.value })} />}</Field>
              <Field label="Starts">{(a) => <Input {...a} type="time" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} />}</Field>
              <Field label="Length">
                {(a) => (
                  <Select {...a} value={form.hours} onChange={(e) => setForm({ ...form, hours: Number(e.target.value) })}>
                    {[1, 1.5, 2, 3, 4, 6, 8].map((hours) => (
                      <option key={hours} value={hours}>
                        {hours} {hours === 1 ? "hour" : "hours"}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="RSVPs close">
                {(a) => (
                  <Select {...a} value={form.closeHours} onChange={(e) => setForm({ ...form, closeHours: Number(e.target.value) })}>
                    <option value={0.5}>30 min before</option>
                    <option value={2}>2 hours before</option>
                    <option value={6}>6 hours before</option>
                    <option value={24}>1 day before</option>
                  </Select>
                )}
              </Field>
            </div>
            <p className="text-xs text-fog-400">
              {day(startsAt.toISOString())} at {clock(startsAt.toISOString())}. RSVPs and calls close {day(deadline.toISOString())} at {clock(deadline.toISOString())}; that&apos;s when it settles.
            </p>
          </section>

          <section className="card flex flex-col gap-4 p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-fog-50">Where</h2>
              <div className="flex rounded-full border border-ink-600 p-1 text-sm">
                <button type="button" onClick={() => setForm({ ...form, online: false })} className={clsx("flex items-center gap-1.5 rounded-full px-3 py-1", !form.online && "bg-fog-50 text-ink-950")}>
                  <MapPin className="size-3.5" /> In person
                </button>
                <button type="button" onClick={() => setForm({ ...form, online: true })} className={clsx("flex items-center gap-1.5 rounded-full px-3 py-1", form.online && "bg-fog-50 text-ink-950")}>
                  <Globe2 className="size-3.5" /> Online
                </button>
              </div>
            </div>
            {form.online ? (
              <Field label="Video link" hint="Only people who are going see it.">{(a) => <Input {...a} value={form.onlineUrl} onChange={(e) => setForm({ ...form, onlineUrl: e.target.value })} placeholder="https://…" />}</Field>
            ) : (
              <>
                <PlacePicker
                  value={place}
                  onChange={setPicked}
                  streetLabel="Venue, street or spot"
                  streetHint="Search for the park, café, court or street. Everyone sees this."
                />
                {place && (
                  <p className="flex items-center gap-2 rounded-[12px] bg-fog-50/[0.04] px-3.5 py-2.5 text-sm text-fog-200">
                    <MapPin className="size-4 shrink-0 text-accent" /> Shown to everyone as <span className="text-fog-50">{placeLabel}</span>
                  </p>
                )}
                <Field label="Directions for people who are going" hint="Private: only people who RSVP as going see this. A unit number, which court, where to park.">
                  {(a) => <Input {...a} value={form.address} maxLength={200} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Court 3, by the north gate" />}
                </Field>
              </>
            )}
          </section>

          <section className="card flex flex-col gap-5 p-5">
            <h2 className="font-display text-lg font-semibold text-fog-50">Size</h2>
            <Field label={`Minimum to happen: ${form.minGoing} people (including you)`}>
              {(a) => <input {...a} type="range" min={2} max={Math.min(50, form.capacity)} value={form.minGoing} onChange={(e) => setForm({ ...form, minGoing: Number(e.target.value) })} className="accent-ember-400" />}
            </Field>
            <Field label={`Capacity: ${form.capacity} people`}>
              {(a) => <input {...a} type="range" min={2} max={60} value={form.capacity} onChange={(e) => { const capacity = Number(e.target.value); setForm({ ...form, capacity, minGoing: Math.min(form.minGoing, capacity) }); }} className="accent-signal-400" />}
            </Field>
          </section>

          <section className="card flex flex-col gap-4 p-5">
            <ImagePicker kind="cover" value={form.coverKey} onChange={(coverKey) => setForm({ ...form, coverKey })} label="Cover image (we pick one from your interests if you don't)" />
          </section>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="card overflow-hidden">
            <div className="cover aspect-[16/10]">
              <img src={cover} alt="" />
              <div className="absolute left-3 top-3 z-10">
                <ModeTag mode={form.mode} />
              </div>
              <div className="absolute inset-x-3 bottom-3 z-10">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ember-200">
                  {day(startsAt.toISOString())} · {clock(startsAt.toISOString())}
                </p>
                <p className="font-display text-xl font-semibold leading-tight text-white">{form.title || "Your plan"}</p>
              </div>
            </div>
            <div className="flex flex-col items-center gap-2 p-5">
              <ChanceGauge value={preview.probability} low={preview.low} high={preview.high} size={220} label="starting chance" />
              <p className="text-center text-xs text-fog-400">You count as the first person going. The chance rises as people commit and falls as the deadline gets close without them.</p>
            </div>
          </div>
          <FormError message={create.error ? errorMessage(create.error) : null} />
          <Button size="lg" className="mt-4 w-full" onClick={() => create.mutate()} loading={create.isPending} disabled={!valid}>
            Publish meetup
          </Button>
        </aside>
      </div>
    </div>
  );
}

export default function NewMeetupPage() {
  return (
    <Suspense fallback={<SkeletonList rows={4} />}>
      <NewMeetup />
    </Suspense>
  );
}
