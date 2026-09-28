"use client";

import dynamic from "next/dynamic";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { BrandLoader } from "@/components/brand/loader";
import { Portrait } from "@/components/field/avatar";
import { LiveDesk, type DeskStory } from "@/components/site/live-desk";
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
  bio: string;
  skill: string;
  badges: string[];
  handle: string;
  self: boolean;
  messageable: boolean;
  moving: boolean;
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
    bio: person.bio,
    skill: person.skill,
    badges: person.badges,
    handle: person.handle,
    self: person.self,
    messageable: person.messageable,
    moving: person.moving,
  };
}

interface LiveFeed {
  stories: Array<DeskStory & { personId: string; dwellMs: number }>;
  refreshInMs: number;
  error: string | null;
}

export function Earth({
  className = "h-full w-full",
  broadcast = false,
  spin = false,
  interactive = false,
}: {
  className?: string;
  broadcast?: boolean;
  spin?: boolean;
  interactive?: boolean;
}) {
  const { ready, webgl, reducedMotion } = useRenderSupport();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const presence = useQuery({
    queryKey: ["field", "earth"],
    queryFn: () => api<{ people: PresencePerson[] }>("/api/field/presence?west=-179&south=-80&east=179&north=80&zoom=2"),
    staleTime: 60_000,
  });
  const news = useQuery({
    queryKey: ["news", "live"],
    enabled: broadcast,
    queryFn: () => api<LiveFeed>("/api/news/live"),
    refetchInterval: (query) => query.state.data?.refreshInMs ?? 60_000,
  });
  const stories = news.data?.stories ?? [];
  const [storyIndex, setStoryIndex] = useState(0);
  const story = stories.length > 0 ? stories[storyIndex % stories.length]! : null;
  useEffect(() => {
    if (!story) return;
    const timer = window.setTimeout(() => setStoryIndex((current) => current + 1), story.dwellMs);
    return () => window.clearTimeout(timer);
  }, [story]);
  const people = useMemo(() => (presence.data?.people ?? []).map(toPerson), [presence.data]);
  const highlightId = story && people.some((person) => person.id === story.personId) ? story.personId : null;
  const selected = people.find((person) => person.id === selectedId) ?? null;
  const self = people.find((person) => person.self) ?? null;
  const link = interactive && selected && self && selected.id !== self.id ? { from: { lat: self.lat, lon: self.lon }, to: { lat: selected.lat, lon: selected.lon } } : null;

  return (
    <div className={`relative ${className}`}>
      {!ready || !webgl ? (
        <BrandLoader label="Loading Earth" />
      ) : (
        <EarthScene
          people={people}
          reducedMotion={reducedMotion}
          selectedId={selectedId}
          highlightId={broadcast ? highlightId : null}
          spin={spin}
          interactive={interactive}
          link={link}
          onSelect={(group) => setSelectedId(group[0]?.id ?? null)}
          className="h-full w-full"
        />
      )}
      {!broadcast && (
        <p className="pointer-events-none absolute left-3 top-3 max-w-xs rounded-[12px] bg-ink-950/75 px-3 py-2 text-[11px] leading-relaxed text-fog-200">
          Drag to move around Earth. Portraits stand on real regions. A pulse is an opening. Destination means the end of a route. More than 10 people on one region become a group until you move closer.
        </p>
      )}
      {broadcast && story && <LiveDesk story={story} />}
      {broadcast && !story && news.data?.error && (
        <p className="absolute bottom-3 left-3 text-[11px] text-fog-400">{news.data.error}</p>
      )}
      {selected && !broadcast && (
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
