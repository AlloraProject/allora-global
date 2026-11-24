/**
 * Street, address and spot search inside a city, for the optional third step of the place picker.
 * It asks Photon (OpenStreetMap data, built for search-as-you-type). Results are cached, requests
 * are short-lived and capped, and any failure simply means "no street suggestions right now":
 * state and city never depend on it.
 */
import type { StreetDto } from "@allora-global/shared/contracts";
import { findState, haversineKm } from "@allora-global/shared/social";

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    name?: string;
    street?: string;
    housenumber?: string;
    city?: string;
    district?: string;
    locality?: string;
    county?: string;
    state?: string;
    countrycode?: string;
    type?: string;
    osm_value?: string;
  };
}

export interface StreetSearch {
  search(args: { q: string; city: string; state: string; lat: number; lon: number }): Promise<{ items: StreetDto[]; available: boolean }>;
  reverse(lat: number, lon: number): Promise<string | null>;
}

const CACHE_LIMIT = 800;
const CACHE_MS = 24 * 3_600_000;

/** "fast_food" → "Fast food". */
function describe(kind: string | undefined): string {
  if (!kind || kind === "yes") return "";
  const text = kind.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const AREA_TYPES = new Set(["city", "county", "state", "country"]);
const MAX_ITEMS = 8;
const MAX_STREETS = 4;

export function createStreetSearch(options: { baseUrl: string | null; timeoutMs?: number }): StreetSearch {
  const base = options.baseUrl?.replace(/\/$/, "") || null;
  const timeout = options.timeoutMs ?? 5_000;
  const cache = new Map<string, { at: number; items: StreetDto[] }>();
  let inFlight = 0;

  async function get(url: URL): Promise<PhotonFeature[] | null> {
    if (inFlight >= 8) return null;
    inFlight += 1;
    try {
      const response = await fetch(url, { headers: { accept: "application/json", "user-agent": "AlloraGlobal/1.0 (place picker)" }, signal: AbortSignal.timeout(timeout) });
      if (!response.ok) return null;
      const body = (await response.json()) as { features?: PhotonFeature[] };
      return body.features ?? [];
    } catch {
      return null;
    } finally {
      inFlight -= 1;
    }
  }

  return {
    async search({ q, city, state, lat, lon }) {
      const query = q.trim();
      if (!base || query.length < 3) return { items: [], available: Boolean(base) };
      const key = `${query.toLowerCase()}|${city.toLowerCase()}|${state.toLowerCase()}`;
      const hit = cache.get(key);
      if (hit && Date.now() - hit.at < CACHE_MS) return { items: hit.items, available: true };

      const request = (extra: Record<string, string>) => {
        const url = new URL(`${base}/api/`);
        url.searchParams.set("q", `${query} ${city}`);
        url.searchParams.set("lat", String(lat));
        url.searchParams.set("lon", String(lon));
        url.searchParams.set("lang", "en");
        // Keep results inside roughly 45 km of the chosen city.
        url.searchParams.set("bbox", [lon - 0.55, lat - 0.42, lon + 0.55, lat + 0.42].join(","));
        for (const [key, value] of Object.entries(extra)) url.searchParams.set(key, value);
        return get(url);
      };
      // Streets by name first, then named spots (cafés, parks, stations) and addresses.
      const [streets, spots] = await Promise.all([request({ layer: "street", limit: "10" }), request({ limit: "12" })]);
      if (!streets && !spots) return { items: [], available: false };

      const wanted = findState(state)?.name ?? state;
      const seen = new Set<string>();
      const items: StreetDto[] = [];
      const usable = (feature: PhotonFeature): [number, number] | null => {
        const p = feature.properties ?? {};
        const point = feature.geometry?.coordinates;
        if (!point || (p.countrycode && p.countrycode !== "US")) return null;
        if (p.state && findState(p.state)?.name !== wanted) return null;
        return haversineKm(lat, lon, point[1], point[0]) <= 60 ? point : null;
      };
      const add = (key: string, label: string, detail: string, point: [number, number]) => {
        if (!label || seen.has(key) || items.length >= MAX_ITEMS) return;
        seen.add(key);
        items.push({ label: label.slice(0, 120), detail: detail.slice(0, 80), lat: point[1], lon: point[0] });
      };

      // One entry per street name and neighbourhood, however many segments the map has.
      for (const feature of streets ?? []) {
        const p = feature.properties ?? {};
        const point = usable(feature);
        if (!point || !p.name || items.length >= MAX_STREETS) continue;
        const area = p.district ?? p.locality ?? p.city ?? "";
        add(`street|${p.name.toLowerCase()}|${area.toLowerCase()}`, p.name, ["Street", area].filter(Boolean).join(" · "), point);
      }
      for (const feature of spots ?? []) {
        const p = feature.properties ?? {};
        const point = usable(feature);
        if (!point || p.type === "street" || AREA_TYPES.has(p.type ?? "")) continue;
        const address = [p.housenumber, p.street].filter(Boolean).join(" ");
        const label = p.name ? (address ? `${p.name}, ${address}` : p.name) : address;
        const kind = p.type === "house" && !p.name ? "Address" : describe(p.osm_value);
        add(`spot|${label.toLowerCase()}|${Math.round(point[1] * 500)}|${Math.round(point[0] * 500)}`, label, [kind, p.district ?? p.locality ?? ""].filter(Boolean).join(" · "), point);
      }
      if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
      cache.set(key, { at: Date.now(), items });
      return { items, available: true };
    },

    /** Street or neighbourhood name at a point, when the service answers. */
    async reverse(lat, lon) {
      if (!base) return null;
      const url = new URL(`${base}/reverse`);
      url.searchParams.set("lat", String(lat));
      url.searchParams.set("lon", String(lon));
      url.searchParams.set("lang", "en");
      const features = await get(url);
      const p = features?.[0]?.properties;
      if (!p) return null;
      const named = p.type === "street" ? p.name : undefined;
      return p.street ?? named ?? p.district ?? p.locality ?? null;
    },
  };
}
