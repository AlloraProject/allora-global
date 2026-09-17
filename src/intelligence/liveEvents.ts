import { broadcastDwells, refreshAfterMs } from "@allora-global/shared/field";

const USGS_FEED = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson";
const EONET_FEED = "https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=40";

export interface LiveStory {
  id: string;
  title: string;
  place: string;
  source: string;
  url: string | null;
  at: string;
  lat: number;
  lon: number;
  dwellMs: number;
}

export interface LiveDesk {
  stories: LiveStory[];
  refreshInMs: number;
  sources: string[];
  error: string | null;
}

interface Incoming {
  id: string;
  title: string;
  place: string;
  source: string;
  url: string | null;
  at: number;
  lat: number;
  lon: number;
}

function finitePoint(lat: unknown, lon: unknown): { lat: number; lon: number } | null {
  if (typeof lat !== "number" || typeof lon !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  if (lat === 0 && lon === 0) return null;
  return { lat, lon };
}

async function readJson(url: string): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(8_000), headers: { accept: "application/json" } });
  if (!response.ok) throw new Error(`${response.status}`);
  return response.json();
}

async function earthquakes(): Promise<Incoming[]> {
  const body = (await readJson(USGS_FEED)) as {
    features?: Array<{ id?: string; properties?: { title?: string; place?: string; time?: number; url?: string }; geometry?: { coordinates?: number[] } }>;
  };
  const stories: Incoming[] = [];
  for (const feature of body.features ?? []) {
    const coords = feature.geometry?.coordinates;
    const point = finitePoint(coords?.[1], coords?.[0]);
    const at = feature.properties?.time;
    const title = feature.properties?.title?.trim();
    if (!point || typeof at !== "number" || !title) continue;
    stories.push({
      id: `usgs:${feature.id ?? title}`,
      title,
      place: feature.properties?.place?.trim() || title,
      source: "USGS",
      url: feature.properties?.url ?? null,
      at,
      lat: point.lat,
      lon: point.lon,
    });
  }
  return stories;
}

async function earthEvents(): Promise<Incoming[]> {
  const body = (await readJson(EONET_FEED)) as {
    events?: Array<{
      id?: string;
      title?: string;
      link?: string;
      categories?: Array<{ title?: string }>;
      geometry?: Array<{ date?: string; type?: string; coordinates?: number[] }>;
    }>;
  };
  const stories: Incoming[] = [];
  for (const event of body.events ?? []) {
    const points = (event.geometry ?? []).filter((geometry) => geometry.type === "Point" && geometry.date);
    const latest = points.sort((a, b) => Date.parse(b.date ?? "") - Date.parse(a.date ?? ""))[0];
    const point = finitePoint(latest?.coordinates?.[1], latest?.coordinates?.[0]);
    const at = latest?.date ? Date.parse(latest.date) : Number.NaN;
    const title = event.title?.trim();
    if (!point || !Number.isFinite(at) || !title) continue;
    const category = event.categories?.[0]?.title;
    stories.push({
      id: `eonet:${event.id ?? title}`,
      title: category ? `${category}: ${title}` : title,
      place: category || title,
      source: "NASA EONET",
      url: event.link ?? null,
      at,
      lat: point.lat,
      lon: point.lon,
    });
  }
  return stories;
}

function publish(events: Incoming[]): LiveDesk {
  const chrono = [...events].sort((a, b) => a.at - b.at).slice(-16);
  const dwells = broadcastDwells(chrono.map((event) => event.at));
  const stories = chrono
    .map((event, index) => ({
      id: event.id,
      title: event.title,
      place: event.place,
      source: event.source,
      url: event.url,
      at: new Date(event.at).toISOString(),
      lat: event.lat,
      lon: event.lon,
      dwellMs: dwells[index] ?? 7_000,
    }))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return {
    stories,
    refreshInMs: refreshAfterMs(chrono.map((event) => event.at)),
    sources: [...new Set(stories.map((story) => story.source))],
    error: null,
  };
}

let cache: { storedAt: number; desk: LiveDesk } | null = null;

/** Live USGS earthquakes and open NASA Earth events. Cached for the feed's own rhythm. */
export async function liveDesk(now: number): Promise<LiveDesk> {
  if (cache && now - cache.storedAt < cache.desk.refreshInMs) return cache.desk;
  const results = await Promise.allSettled([earthquakes(), earthEvents()]);
  const events = results.flatMap((result) => (result.status === "fulfilled" ? result.value : []));
  const failed = results.filter((result) => result.status === "rejected").length;
  if (events.length === 0) {
    if (cache) return { ...cache.desk, refreshInMs: 60_000, error: "Live events could not be refreshed." };
    return { stories: [], refreshInMs: 60_000, sources: [], error: "Live events could not be loaded." };
  }
  const desk = publish(events);
  if (failed > 0) desk.error = "One live source did not answer. Showing the source that did.";
  cache = { storedAt: now, desk };
  return desk;
}
