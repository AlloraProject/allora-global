"use client";

import { geoAlbersUsa, geoCentroid, geoPath } from "d3-geo";
import { useEffect, useMemo, useState } from "react";
import { DEMO_PEOPLE, DEMO_ROUTES, personById } from "@/lib/demo-field";
import { useRenderSupport } from "@/components/three/support";
import { Button } from "@/components/ui/button";
import { Portrait } from "./avatar";

interface StateFeature {
  type: "Feature";
  properties: { name: string };
  geometry: { type: string; coordinates: unknown };
}

interface Collection {
  type: "FeatureCollection";
  features: StateFeature[];
}

const WIDTH = 960;
const HEIGHT = 560;

function projectPoint(projection: ReturnType<typeof geoAlbersUsa>, lon: number, lat: number): [number, number] | null {
  const point = projection([lon, lat]);
  return point ? [point[0], point[1]] : null;
}

export function UsMap() {
  const { reducedMotion } = useRenderSupport();
  const [collection, setCollection] = useState<Collection | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const [me, setMe] = useState<{ lon: number; lat: number } | null>(null);
  const [trail, setTrail] = useState<Array<{ lon: number; lat: number }>>([]);
  const [following, setFollowing] = useState(false);
  const [locationNote, setLocationNote] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;
    fetch("/maps/us-states.json")
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json() as Promise<Collection>;
      })
      .then((data) => {
        if (!cancel) setCollection(data);
      })
      .catch(() => {
        if (!cancel) setFailed(true);
      });
    return () => {
      cancel = true;
    };
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    let frame = 0;
    const loop = () => {
      setNow(performance.now());
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [reducedMotion]);

  const layout = useMemo(() => {
    if (!collection) return null;
    const projection = geoAlbersUsa().fitExtent(
      [
        [16, 16],
        [WIDTH - 16, HEIGHT - 16],
      ],
      collection as never,
    );
    const path = geoPath(projection);
    const centers = new Map<string, [number, number]>();
    for (const feature of collection.features) {
      const center = projection(geoCentroid(feature as never));
      if (center) centers.set(feature.properties.name, [center[0], center[1]]);
    }
    const counts = new Map<string, number>();
    for (const person of DEMO_PEOPLE) counts.set(person.state, (counts.get(person.state) ?? 0) + 1);
    return { projection, path, centers, counts };
  }, [collection]);

  useEffect(() => {
    if (!following || !navigator.geolocation) return;
    const watch = navigator.geolocation.watchPosition(
      (position) => {
        const next = { lon: position.coords.longitude, lat: position.coords.latitude };
        setMe(next);
        setTrail((points) => [...points, next].slice(-24));
        setLocationNote("Your location is drawn on this device only. It is not uploaded.");
      },
      () => {
        setFollowing(false);
        setLocationNote("Location permission was denied. Sample routes keep moving.");
      },
      { enableHighAccuracy: false, maximumAge: 5_000, timeout: 10_000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [following]);

  const residents = DEMO_PEOPLE.filter((person) => person.state === selected);
  const mePoint = layout && me ? projectPoint(layout.projection, me.lon, me.lat) : null;
  const trailPoints = layout ? trail.map((point) => projectPoint(layout.projection, point.lon, point.lat)).filter((point): point is [number, number] => point !== null) : [];
  const board = [...DEMO_PEOPLE].sort((a, b) => b.score - a.score);

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_20rem]">
      <div className="panel overflow-hidden p-3">
        {failed && <p className="p-6 text-sm text-warn">The state map could not be loaded.</p>}
        {!collection && !failed && <p className="p-6 text-sm text-fog-400">Loading the state map…</p>}
        {collection && layout && (
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="h-auto w-full" role="img" aria-label="Sample activity by US state">
            <defs>
              <filter id="field-glow" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="2.2" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
            {collection.features.map((feature) => {
              const name = feature.properties.name;
              const count = layout.counts.get(name) ?? 0;
              const d = layout.path(feature as never);
              if (!d) return null;
              return (
                <path
                  key={name}
                  d={d}
                  tabIndex={0}
                  role="button"
                  aria-label={name}
                  aria-pressed={selected === name}
                  onClick={() => setSelected(name)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setSelected(name);
                    }
                  }}
                  fill={selected === name ? "#1f6f62" : count > 0 ? "#16343a" : "#121a2b"}
                  stroke={selected === name ? "#ffbd61" : "#2a3a55"}
                  strokeWidth={selected === name ? 1.6 : 0.8}
                  className="cursor-pointer outline-none focus-visible:stroke-signal-300"
                />
              );
            })}
            {DEMO_ROUTES.map((route) => {
              const from = layout.centers.get(route.from);
              const to = layout.centers.get(route.to);
              const person = personById(route.personId);
              if (!from || !to || !person) return null;
              const linear = reducedMotion ? 0.45 : (now / 1000 / route.seconds) % 1;
              const progress = linear * linear * (3 - 2 * linear);
              const beam = [0, 0.02, 0.045, 0.08, 0.12].map((lag) => {
                const t = Math.max(0, progress - lag);
                return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t] as const;
              });
              const head = beam[0]!;
              return (
                <g key={route.id} filter="url(#field-glow)">
                  <line x1={from[0]} y1={from[1]} x2={head[0]} y2={head[1]} stroke="#7ef3dc" strokeWidth="7" strokeLinecap="round" opacity="0.16" />
                  <line x1={from[0]} y1={from[1]} x2={head[0]} y2={head[1]} stroke="#e9fff8" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="5 9" strokeDashoffset={reducedMotion ? 0 : -now / 35} />
                  <polyline points={beam.map(([x, y]) => `${x},${y}`).join(" ")} fill="none" stroke="#9ff7ea" strokeWidth="2.2" strokeLinecap="round" />
                  <circle cx={head[0]} cy={head[1]} r="4.4" fill="#e9fff8" />
                  <title>{`${person.name} · simulated route ${route.from} to ${route.to}`}</title>
                </g>
              );
            })}
            {trailPoints.length > 1 && (
              <polyline points={trailPoints.map(([x, y]) => `${x},${y}`).join(" ")} fill="none" stroke="#ffbd61" strokeWidth="2" strokeLinecap="round" opacity="0.85" />
            )}
            {mePoint && (
              <g>
                <circle cx={mePoint[0]} cy={mePoint[1]} r="11" fill="none" stroke="#ffbd61" strokeWidth="1" opacity="0.7">
                  {!reducedMotion && <animate attributeName="r" values="7;14;7" dur="2.4s" repeatCount="indefinite" />}
                </circle>
                <circle cx={mePoint[0]} cy={mePoint[1]} r="3.2" fill="#ffbd61" />
                <title>Your browser location. Not shared.</title>
              </g>
            )}
          </svg>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 px-2 pb-1">
          <p className="text-[11px] text-fog-500">Sample routes only. The bright trails are a drawing of those routes, not live tracking.</p>
          <Button
            size="sm"
            variant={following ? "primary" : "secondary"}
            onClick={() => {
              if (!navigator.geolocation) {
                setLocationNote("This browser has no location service. Sample routes keep moving.");
                return;
              }
              setFollowing((on) => !on);
              if (following) setLocationNote("Location following is off. Sample routes keep moving.");
            }}
          >
            {following ? "Stop following my location" : "Follow my location"}
          </Button>
        </div>
        {locationNote && <p className="px-2 pb-2 text-[11px] text-fog-300">{locationNote}</p>}
        {me && !mePoint && layout && <p className="px-2 pb-2 text-[11px] text-fog-300">That location is outside this map of the states.</p>}
      </div>
      <aside className="panel flex flex-col gap-3 p-4">
        <p className="eyebrow">Sample residents</p>
        <h2 className="text-lg font-semibold text-fog-50">{selected ?? "Select a state"}</h2>
        {selected && residents.length === 0 && <p className="text-sm text-fog-400">No sample person is based in {selected}.</p>}
        {!selected && <p className="text-sm text-fog-400">States with sample people are highlighted. Select one to see skills, level, and badges.</p>}
        <p className="eyebrow pt-2">Leaderboard</p>
        <ol className="flex flex-col gap-1.5">
          {board.map((person, index) => (
            <li key={person.id} className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate text-fog-200">
                <span className="num text-fog-500">{index + 1}</span> {person.name}
              </span>
              <span className="num text-signal-300">{person.score}</span>
            </li>
          ))}
        </ol>
        <ul className="flex flex-col gap-3">
          {residents.map((person) => (
            <li key={person.id} className="flex gap-3 rounded-[12px] border border-ink-750 p-3">
              <Portrait seed={person.id} />
              <div className="min-w-0">
                <p className="text-sm font-medium text-fog-50">{person.name}</p>
                <p className="text-xs text-fog-400">@{person.handle} · {person.skill}</p>
                <p className="mt-1 text-xs text-fog-300">
                  Level {person.level} · score {person.score}
                </p>
                <p className="mt-1 flex flex-wrap gap-1">
                  {person.badges.map((badge) => (
                    <span key={badge} className="rounded-full border border-ink-600 px-2 py-0.5 text-[10px] uppercase tracking-wide text-fog-300">
                      {badge}
                    </span>
                  ))}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
