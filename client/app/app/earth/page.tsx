"use client";

import { Eye, EyeOff, MapPin, MousePointerClick, Users } from "lucide-react";
import { useMe } from "@/lib/queries";
import { ButtonLink } from "@/components/ui/button";
import { Earth } from "@/components/three/Earth";

export default function EarthPage() {
  const me = useMe();
  const place = me.data?.profile?.place;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow mb-2 text-signal-300">People on Earth</p>
          <h1 className="font-display text-3xl font-bold text-fog-50 md:text-4xl">Who&apos;s out there right now</h1>
          <p className="mt-1 max-w-2xl text-fog-400">Drag to turn the globe and scroll to zoom. Tap a face to see what they&apos;re up to, message them, or invite them to something.</p>
        </div>
        <ButtonLink href="/app/settings?tab=location" variant="secondary" icon={<MapPin className="size-4" />}>
          {place ? `You're at ${place.label}` : "Put yourself on Earth"}
        </ButtonLink>
      </div>
      <div className="card relative h-[calc(100dvh-15rem)] min-h-[520px] overflow-hidden">
        <Earth interactive />
      </div>
      <div className="grid gap-3 text-sm md:grid-cols-3">
        <p className="card flex items-start gap-3 p-4 text-fog-300">
          <MousePointerClick className="mt-0.5 size-5 shrink-0 text-signal-300" />
          The globe only moves when you drag it, so the person you&apos;re looking at stays put.
        </p>
        <p className="card flex items-start gap-3 p-4 text-fog-300">
          <Users className="mt-0.5 size-5 shrink-0 text-ember-300" />
          More than ten people in one place show as a bubble with a count. Tap it to see everyone, or zoom in.
        </p>
        <p className="card flex items-start gap-3 p-4 text-fog-300">
          {place ? <Eye className="mt-0.5 size-5 shrink-0 text-sky-300" /> : <EyeOff className="mt-0.5 size-5 shrink-0 text-sky-300" />}
          Others see you only as precisely as your privacy settings allow (city by default). Your device location never leaves your browser unless you save it.
        </p>
      </div>
    </div>
  );
}
