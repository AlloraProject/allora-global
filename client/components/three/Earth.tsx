"use client";

import dynamic from "next/dynamic";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { api } from "@/lib/api";
import { BrandLoader } from "@/components/brand/loader";
import { Portrait } from "@/components/field/avatar";
import { useRenderSupport } from "./support";
import type { EarthPerson } from "./EarthScene";

const EarthScene = dynamic(() => import("./EarthScene"), {
  ssr: false,
  loading: () => <BrandLoader label="Loading Earth" />,
});

interface PresencePerson {
  id: string;
  name: string;
  portrait: string;
  city: string;
  state: string;
  lon: number;
  lat: number;
  opening: boolean;
  destination: { lon: number; lat: number } | null;
}

function toPerson(person: PresencePerson): EarthPerson {
  const atDestination = person.destination !== null;
  return {
    id: person.id,
    name: person.name,
    portrait: person.portrait,
    city: person.city,
    state: person.state,
    lon: person.destination?.lon ?? person.lon,
    lat: person.destination?.lat ?? person.lat,
    opening: person.opening,
    atDestination,
  };
}

export function Earth({ className = "h-full w-full" }: { className?: string }) {
  const { ready, webgl, reducedMotion } = useRenderSupport();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const presence = useQuery({
    queryKey: ["field", "earth"],
    queryFn: () => api<{ people: PresencePerson[] }>("/api/field/presence?west=-179&south=-80&east=179&north=80&zoom=2"),
    staleTime: 60_000,
  });
  const people = useMemo(() => (presence.data?.people ?? []).map(toPerson), [presence.data]);
  const selected = people.find((person) => person.id === selectedId) ?? null;

  return (
    <div className={`relative ${className}`}>
      {!ready || !webgl ? (
        <BrandLoader label="Loading Earth" />
      ) : (
        <EarthScene people={people} reducedMotion={reducedMotion} selectedId={selectedId} onSelect={(person) => setSelectedId(person.id)} className="h-full w-full" />
      )}
      <p className="pointer-events-none absolute left-3 top-3 max-w-xs rounded-[12px] bg-ink-950/75 px-3 py-2 text-[11px] leading-relaxed text-fog-200">
        Drag to move around Earth. Portraits stand on real regions. A pulse is an opening. Destination means the end of a route. More than 10 people on one region become a group until you move closer.
      </p>
      {selected && (
        <div className="absolute bottom-3 left-3 right-3 flex items-center gap-3 rounded-[12px] bg-ink-950/85 p-3 sm:right-auto sm:max-w-sm">
          <Portrait src={selected.portrait} name={selected.name} />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-fog-50">{selected.name}</p>
            <p className="truncate text-xs text-fog-400">
              {selected.city}, {selected.state}
            </p>
            <p className="mt-1 text-xs text-fog-200">
              {selected.opening ? "Opening. They are hosting a seat in this region." : selected.atDestination ? "This is the region their route ends in." : "This is the region they are in."}
            </p>
          </div>
        </div>
      )}
      <p className="pointer-events-none absolute right-3 top-3 text-[10px] text-fog-500">Earth image: NASA Blue Marble</p>
    </div>
  );
}
