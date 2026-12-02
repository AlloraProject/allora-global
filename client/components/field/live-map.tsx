"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { GeolocateControl, LngLatBounds, Map as MapLibreMap, Marker, NavigationControl, ScaleControl, setWorkerUrl, type GeoJSONSource, type MapLayerMouseEvent } from "maplibre-gl";
import { groupPoints, INDIVIDUAL_ZOOM, ROAD_ZOOM, positionAtTime, speedLabel, type LngLat, type MotionMode } from "@allora-global/shared/field";
import { api } from "@/lib/api";
import { useRenderSupport } from "@/components/three/support";
import { Portrait } from "./avatar";
import "maplibre-gl/dist/maplibre-gl.css";

const STYLE = "https://tiles.openfreemap.org/styles/dark";

interface FieldPerson {
  id: string;
  handle: string;
  name: string;
  portrait: string;
  bio: string;
  skill: string;
  level: number;
  score: number;
  badges: string[];
  state: string;
  city: string;
  lon: number;
  lat: number;
}

interface PresencePerson extends FieldPerson {
  moving: boolean;
  mode: MotionMode | null;
  speedMps: number | null;
  path: LngLat[] | null;
  destination: { lon: number; lat: number } | null;
  opening: boolean;
}

interface Presence {
  roadZoom: number;
  motionRevealed: boolean;
  states: Array<{ name: string; count: number }>;
  people: PresencePerson[];
}

interface ViewBox {
  west: number;
  south: number;
  east: number;
  north: number;
  zoom: number;
}

interface StateFeature {
  type: "Feature";
  properties: { name: string; count?: number };
  geometry: { type: string; coordinates: unknown };
}

interface Collection {
  type: "FeatureCollection";
  features: StateFeature[];
}

function zoomBand(zoom: number): string {
  if (zoom < INDIVIDUAL_ZOOM) return "States";
  if (zoom < ROAD_ZOOM) return "Cities";
  return "Streets";
}

function boundsOf(geometry: { coordinates: unknown }): LngLatBounds | null {
  const bounds = new LngLatBounds();
  let count = 0;
  const walk = (node: unknown) => {
    if (!Array.isArray(node)) return;
    if (node.length >= 2 && typeof node[0] === "number" && typeof node[1] === "number") {
      bounds.extend([node[0], node[1]]);
      count += 1;
      return;
    }
    for (const child of node) walk(child);
  };
  walk(geometry.coordinates);
  return count > 0 ? bounds : null;
}

function brandMark(): HTMLImageElement {
  const logo = document.createElement("img");
  logo.src = "/brand-mark.svg";
  logo.alt = "";
  logo.className = "field-pin-logo";
  return logo;
}

/** A photo, or the person's initial when they have not added one. */
function faceNode(person: PresencePerson, className: string): HTMLElement {
  if (!person.portrait) {
    const letter = document.createElement("span");
    letter.className = className;
    letter.textContent = person.name.trim().slice(0, 1).toUpperCase() || "?";
    return letter;
  }
  const img = document.createElement("img");
  img.alt = "";
  img.src = person.portrait;
  img.className = className;
  return img;
}

function pinElement(person: PresencePerson): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = person.opening ? "field-pin is-opening" : "field-pin";
  const logo = brandMark();
  if (person.opening) logo.classList.add("is-live");
  const img = faceNode(person, "field-pin-avatar");
  const stem = document.createElement("span");
  stem.className = "field-pin-stem";
  const dot = document.createElement("span");
  dot.className = "field-pin-dot";
  button.append(logo, img, stem, dot);
  return button;
}

function destinationElement(): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "field-dest";
  const logo = brandMark();
  logo.classList.add("is-live");
  const label = document.createElement("span");
  label.className = "field-dest-label";
  label.textContent = "Destination";
  button.append(logo, label);
  return button;
}

function clusterElement(members: PresencePerson[]): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "field-cluster";
  const faces = document.createElement("span");
  faces.className = "field-cluster-faces";
  for (const person of members.slice(0, 3)) {
    faces.append(faceNode(person, "field-cluster-face"));
  }
  const count = document.createElement("strong");
  count.textContent = String(members.length);
  button.append(brandMark(), faces, count);
  return button;
}

export function LiveMap() {
  const { reducedMotion } = useRenderSupport();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const pins = useRef(new Map<string, { marker: Marker; button: HTMLButtonElement }>());
  const peopleRef = useRef<PresencePerson[]>([]);
  const revealedRef = useRef(false);
  const statesRef = useRef<Collection | null>(null);
  const [view, setView] = useState<ViewBox | null>(null);
  const [ready, setReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [selectedState, setSelectedState] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const directory = useQuery({
    queryKey: ["field", "people"],
    queryFn: () => api<{ items: FieldPerson[] }>("/api/field/people"),
    staleTime: 60_000,
  });

  const presence = useQuery({
    queryKey: ["field", "presence", view],
    enabled: view !== null,
    queryFn: () => {
      const box = view!;
      const params = new URLSearchParams({
        west: String(box.west),
        south: String(box.south),
        east: String(box.east),
        north: String(box.north),
        zoom: String(box.zoom),
      });
      return api<Presence>(`/api/field/presence?${params.toString()}`);
    },
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;
    setWorkerUrl("/maplibre-gl-worker.mjs");
    const map = new MapLibreMap({
      container,
      style: STYLE,
      center: [-98.5, 39.5],
      zoom: 3.4,
      maxPitch: 0,
      cooperativeGestures: true,
      attributionControl: { compact: true },
    });
    map.addControl(new NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new GeolocateControl({ positionOptions: { enableHighAccuracy: false, maximumAge: 10_000 }, trackUserLocation: true, showUserLocation: true }), "top-right");
    map.addControl(new ScaleControl({ unit: "metric", maxWidth: 120 }), "bottom-left");
    mapRef.current = map;

    const publish = () => {
      const bounds = map.getBounds();
      const next: ViewBox = {
        west: Number(bounds.getWest().toFixed(4)),
        south: Number(bounds.getSouth().toFixed(4)),
        east: Number(bounds.getEast().toFixed(4)),
        north: Number(bounds.getNorth().toFixed(4)),
        zoom: Number(map.getZoom().toFixed(2)),
      };
      setView((current) => (current && current.west === next.west && current.south === next.south && current.east === next.east && current.north === next.north && current.zoom === next.zoom ? current : next));
    };

    let timer = 0;
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(publish, 140);
    };

    map.on("load", () => {
      setReady(true);
      void fetch("/maps/us-states.json")
        .then((response) => response.json() as Promise<Collection>)
        .then((collection) => {
          statesRef.current = collection;
          map.addSource("states", { type: "geojson", data: collection });
          map.addLayer({
            id: "states-fill",
            type: "fill",
            source: "states",
            paint: {
              "fill-color": ["interpolate", ["linear"], ["coalesce", ["get", "count"], 0], 0, "#121a2b", 1, "#16343a", 3, "#1f6f62"],
              "fill-opacity": ["interpolate", ["linear"], ["zoom"], 3, 0.55, 8, 0.28, 12, 0.08, 14, 0],
            },
          });
          map.addLayer({
            id: "states-line",
            type: "line",
            source: "states",
            paint: {
              "line-color": "#8aa0c8",
              "line-width": ["interpolate", ["linear"], ["zoom"], 3, 0.6, 8, 1.2],
              "line-opacity": ["interpolate", ["linear"], ["zoom"], 3, 0.85, 12, 0.35, 14, 0],
            },
          });
          map.on("click", "states-fill", (event: MapLayerMouseEvent) => {
            const name = event.features?.[0]?.properties?.name;
            if (typeof name !== "string") return;
            setSelectedState(name);
            if (map.getZoom() >= 8) return;
            const feature = statesRef.current?.features.find((item) => item.properties.name === name);
            const bounds = feature ? boundsOf(feature.geometry) : null;
            if (bounds) map.fitBounds(bounds, { padding: 40, maxZoom: 7.5, duration: reducedMotion ? 0 : 800 });
          });
          map.on("mouseenter", "states-fill", () => {
            map.getCanvas().style.cursor = "pointer";
          });
          map.on("mouseleave", "states-fill", () => {
            map.getCanvas().style.cursor = "";
          });
          publish();
        })
        .catch(() => setMapError("The state boundaries could not be loaded."));
    });
    map.on("moveend", schedule);
    map.on("error", () => {
      if (!map.isStyleLoaded()) setMapError("The map could not be loaded. Check the connection and try again.");
    });

    const observer = new ResizeObserver(() => map.resize());
    observer.observe(container);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      for (const pin of pins.current.values()) pin.marker.remove();
      pins.current.clear();
      map.remove();
      mapRef.current = null;
    };
  }, [reducedMotion]);

  useEffect(() => {
    const map = mapRef.current;
    const collection = statesRef.current;
    if (!map || !collection || !map.getSource("states")) return;
    const counts = new Map((presence.data?.states ?? []).map((row) => [row.name, row.count]));
    const next: Collection = {
      type: "FeatureCollection",
      features: collection.features.map((feature) => ({
        ...feature,
        properties: { ...feature.properties, count: counts.get(feature.properties.name) ?? 0 },
      })),
    };
    (map.getSource("states") as GeoJSONSource).setData(next);
    if (map.getLayer("states-line")) {
      map.setPaintProperty("states-line", "line-color", ["case", ["==", ["get", "name"], selectedState ?? ""], "#ffbd61", "#8aa0c8"]);
    }
  }, [presence.data?.states, selectedState, ready]);

  useEffect(() => {
    const map = mapRef.current;
    const people = presence.data?.people ?? [];
    peopleRef.current = people.filter((person) => person.moving);
    revealedRef.current = Boolean(presence.data?.motionRevealed);
    if (!map) return;
    const seen = new Set<string>();
    const groups = groupPoints(people, map.getZoom());
    for (const group of groups) {
      if (group.clustered) {
        const id = `cluster:${group.lon.toFixed(3)}:${group.lat.toFixed(3)}`;
        seen.add(id);
        let pin = pins.current.get(id);
        if (!pin) {
          const button = clusterElement(group.items);
          button.addEventListener("click", (event) => {
            event.stopPropagation();
            map.flyTo({ center: [group.lon, group.lat], zoom: Math.min(map.getZoom() + 3.5, 14.5), essential: true });
          });
          const marker = new Marker({ element: button, anchor: "bottom" }).setLngLat([group.lon, group.lat]).addTo(map);
          pin = { marker, button };
          pins.current.set(id, pin);
        } else pin.marker.setLngLat([group.lon, group.lat]);
        pin.button.setAttribute("aria-label", `${group.items.length} people on this point. Zoom in to separate them.`);
        continue;
      }
      const person = group.items[0];
      if (!person) continue;
      seen.add(person.id);
      let pin = pins.current.get(person.id);
      if (!pin) {
        const button = pinElement(person);
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          setSelectedId(person.id);
          setSelectedState(person.state);
        });
        const marker = new Marker({ element: button, anchor: "bottom" }).setLngLat([person.lon, person.lat]).addTo(map);
        pin = { marker, button };
        pins.current.set(person.id, pin);
      } else if (!person.moving) {
        pin.marker.setLngLat([person.lon, person.lat]);
      }
      pin.button.classList.toggle("is-selected", person.id === selectedId);
      pin.button.classList.toggle("is-opening", person.opening);
      const motion = person.moving && person.mode && person.speedMps ? speedLabel(person.mode, person.speedMps) : null;
      pin.button.setAttribute("aria-label", motion ? `${person.name}, ${motion}` : `${person.name}, ${person.city}, ${person.state}${person.opening ? ", opening" : ""}`);
      if (person.destination) {
        const destId = `dest:${person.id}`;
        seen.add(destId);
        let dest = pins.current.get(destId);
        if (!dest) {
          const button = destinationElement();
          button.addEventListener("click", (event) => {
            event.stopPropagation();
            setSelectedId(person.id);
            map.flyTo({ center: [person.destination!.lon, person.destination!.lat], zoom: Math.max(map.getZoom(), 12), essential: true });
          });
          const marker = new Marker({ element: button, anchor: "center" }).setLngLat([person.destination.lon, person.destination.lat]).addTo(map);
          dest = { marker, button };
          pins.current.set(destId, dest);
        } else dest.marker.setLngLat([person.destination.lon, person.destination.lat]);
        dest.button.setAttribute("aria-label", `${person.name} destination`);
      }
    }
    for (const [id, pin] of pins.current) {
      if (seen.has(id)) continue;
      pin.marker.remove();
      pins.current.delete(id);
    }
  }, [presence.data, selectedId, ready]);

  useEffect(() => {
    if (!presence.data?.motionRevealed) return;
    let frame = 0;
    let timer = 0;
    const tick = () => {
      if (!revealedRef.current) return;
      const now = Date.now();
      for (const person of peopleRef.current) {
        if (!person.moving || !person.path || person.speedMps === null) continue;
        pins.current.get(person.id)?.marker.setLngLat(positionAtTime(person.path, person.speedMps, now));
      }
    };
    if (reducedMotion) timer = window.setInterval(tick, 2000);
    else {
      const loop = () => {
        tick();
        frame = requestAnimationFrame(loop);
      };
      frame = requestAnimationFrame(loop);
    }
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(timer);
    };
  }, [presence.data?.motionRevealed, reducedMotion]);

  const people = directory.data?.items ?? [];
  const residents = people.filter((person) => person.state === selectedState);
  const board = [...people].sort((a, b) => b.score - a.score).slice(0, 8);
  const movingNow = new Map((presence.data?.motionRevealed ? presence.data.people.filter((person) => person.moving) : []).map((person) => [person.id, person]));
  const needle = query.trim().toLowerCase();
  const matches = needle
    ? people.filter((person) => `${person.name} ${person.handle} ${person.city} ${person.state}`.toLowerCase().includes(needle)).slice(0, 6)
    : [];
  const states = useMemo(() => {
    const counts = new Map<string, number>();
    for (const person of people) counts.set(person.state, (counts.get(person.state) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [people]);

  function focusPerson(person: FieldPerson, zoom: number) {
    setSelectedId(person.id);
    setSelectedState(person.state);
    mapRef.current?.flyTo({ center: [person.lon, person.lat], zoom, essential: true, duration: reducedMotion ? 0 : 900 });
  }

  function focusState(name: string) {
    setSelectedState(name);
    const feature = statesRef.current?.features.find((item) => item.properties.name === name);
    const bounds = feature ? boundsOf(feature.geometry) : null;
    if (bounds) mapRef.current?.fitBounds(bounds, { padding: 40, maxZoom: 7.5, duration: reducedMotion ? 0 : 800 });
  }

  const zoom = view?.zoom ?? 3.4;
  const moversInView = movingNow.size;

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_20rem]">
      <div className="panel overflow-hidden p-2">
        <div className="field-map relative h-[min(72dvh,760px)] overflow-hidden rounded-[12px] bg-ink-950">
          <div ref={containerRef} className="h-full w-full" role="application" aria-label="Map of the United States" />
          <p className="pointer-events-none absolute left-3 top-3 max-w-xs rounded-[12px] bg-ink-950/80 px-3 py-2 text-[11px] leading-relaxed text-fog-200">
            Portraits and the mark stay on the map when you zoom out. A pulse is an opening. A lone mark is a destination. More than 10 people on one point become a group. Zoom to the street to see movement.
          </p>
          {!ready && !mapError && <p className="absolute bottom-16 left-3 rounded-lg bg-ink-950/80 px-3 py-2 text-xs text-fog-300">Loading the map…</p>}
          {mapError && <p className="absolute bottom-16 left-3 max-w-sm rounded-lg bg-ink-950/90 px-3 py-2 text-xs text-warn">{mapError}</p>}
          <p className="pointer-events-none absolute bottom-8 left-3 rounded-full bg-ink-950/75 px-2.5 py-1 text-[11px] text-fog-200">
            <span className="num">{zoom.toFixed(1)}</span> · {zoomBand(zoom)}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-2 pb-1 pt-2">
          <p className="text-[11px] leading-relaxed text-fog-500">
            OpenStreetMap, via OpenFreeMap. People stay where they are until the map is at street zoom. The location control stays on this device.
          </p>
          <button
            type="button"
            className="text-[11px] text-signal-300 hover:underline"
            onClick={() => mapRef.current?.flyTo({ center: [-98.5, 39.5], zoom: 3.4, duration: reducedMotion ? 0 : 700 })}
          >
            Whole country
          </button>
        </div>
        <p className="sr-only" aria-live="polite">
          {presence.data?.motionRevealed && moversInView > 0 ? `${moversInView} ${moversInView === 1 ? "person is" : "people are"} on roads in this view.` : ""}
        </p>
      </div>
      <aside className="panel flex max-h-[min(72dvh,760px)] flex-col gap-3 overflow-auto p-4">
        <label className="flex flex-col gap-1.5">
          <span className="eyebrow">Find someone</span>
          <input className="field" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, city, or state" />
        </label>
        {matches.length > 0 && (
          <ul className="flex flex-col gap-1">
            {matches.map((person) => (
              <li key={person.id}>
                <button type="button" className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-ink-800" onClick={() => focusPerson(person, 11)}>
                  <Portrait src={person.portrait} name={person.name} className="size-7" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-fog-50">{person.name}</span>
                    <span className="block truncate text-[11px] text-fog-500">{person.city}, {person.state}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {presence.data?.motionRevealed && (
          <p className="rounded-[10px] border border-signal-600/40 bg-signal-500/10 px-3 py-2 text-xs text-signal-200">
            {moversInView > 0 ? `${moversInView} ${moversInView === 1 ? "person is" : "people are"} on roads in this view.` : "Street zoom. Nobody is on a road in this view."}
          </p>
        )}
        <div>
          <p className="eyebrow">States</p>
          <div className="mt-2 flex max-h-28 flex-wrap gap-1 overflow-auto">
            {states.map(([name, count]) => (
              <button
                key={name}
                type="button"
                aria-pressed={selectedState === name}
                onClick={() => focusState(name)}
                className={`rounded-full border px-2 py-0.5 text-[11px] ${selectedState === name ? "border-ember-400 text-ember-200" : "border-ink-600 text-fog-300 hover:text-fog-50"}`}
              >
                {name} <span className="num text-fog-500">{count}</span>
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="eyebrow">{selectedState ?? "Standing"}</p>
          <h2 className="text-lg font-semibold text-fog-50">{selectedState ? "People here" : "Published standing"}</h2>
        </div>
        <ul className="flex flex-col gap-2">
          {(selectedState ? residents : board).map((person) => {
            const motion = movingNow.get(person.id);
            return (
              <li key={person.id} className={`rounded-[12px] border p-3 ${selectedId === person.id ? "border-ember-400/70" : "border-ink-750"}`}>
                <button type="button" className="flex w-full gap-3 text-left" onClick={() => focusPerson(person, 11)}>
                  <Portrait src={person.portrait} name={person.name} />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-fog-50">{person.name}</span>
                    <span className="block text-xs text-fog-400">@{person.handle} · {person.skill}</span>
                    <span className="mt-1 block text-xs text-fog-300">
                      {person.city} · level {person.level} · <span className="num">{person.score}</span>
                    </span>
                    {motion?.mode && motion.speedMps !== null && <span className="mt-1 block text-xs text-signal-300">{speedLabel(motion.mode, motion.speedMps)}</span>}
                  </span>
                </button>
                <p className="mt-2 text-xs leading-relaxed text-fog-400">{person.bio}</p>
                <div className="mt-2 flex flex-wrap items-center gap-1">
                  {person.badges.map((badge) => (
                    <span key={badge} className="rounded-full border border-ink-600 px-2 py-0.5 text-[10px] uppercase tracking-wide text-fog-300">
                      {badge}
                    </span>
                  ))}
                  <button type="button" className="ml-auto text-[11px] text-signal-300 hover:underline" onClick={() => focusPerson(person, 16.2)}>
                    Zoom to street
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        {selectedState && residents.length === 0 && <p className="text-sm text-fog-400">Nobody is published in {selectedState}.</p>}
        {directory.isError && <p className="text-sm text-warn">The directory could not be loaded.</p>}
      </aside>
    </div>
  );
}
