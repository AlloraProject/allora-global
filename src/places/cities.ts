/**
 * US cities and towns, bundled with the app (GeoNames cities1000, CC BY 4.0; rebuild with
 * scripts/build-places.ts). State and city pickers and the nearest-city lookup read this list,
 * so choosing a location never depends on an outside service.
 */
import type { CityDto } from "@allora-global/shared/contracts";
import { findState, haversineKm, US_STATE_LIST } from "@allora-global/shared/social";
import data from "./us-cities.json" with { type: "json" };

export interface City extends CityDto {
  /** IANA time zone, e.g. "America/Chicago". */
  zone: string;
  /** Lower-cased name without punctuation, for matching. */
  key: string;
}

const normalise = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const file = data as unknown as { zones: string[]; cities: Record<string, Array<[string, number, number, number, number]>> };

const BY_STATE = new Map<string, City[]>();
const ALL: City[] = [];
for (const state of US_STATE_LIST) {
  const rows = (file.cities[state.code] ?? []).map(([name, lat, lon, population, zone]) => ({
    name,
    state: state.name,
    stateCode: state.code,
    lat,
    lon,
    population,
    zone: file.zones[zone] ?? "America/New_York",
    key: normalise(name),
  }));
  BY_STATE.set(state.code, rows);
  ALL.push(...rows);
}
const BY_POPULATION = [...ALL].sort((a, b) => b.population - a.population);

const toDto = ({ name, state, stateCode, lat, lon, population }: City): CityDto => ({ name, state, stateCode, lat, lon, population });

/** Cities whose name starts with the query come first, then names containing it; bigger places first. */
export function searchCities(args: { q?: string; state?: string | null; limit?: number }): CityDto[] {
  const limit = Math.min(50, Math.max(1, args.limit ?? 12));
  const state = findState(args.state);
  const pool = state ? (BY_STATE.get(state.code) ?? []) : BY_POPULATION;
  const q = normalise(args.q ?? "");
  if (!q) return pool.slice(0, limit).map(toDto);
  const starts: City[] = [];
  const contains: City[] = [];
  for (const city of pool) {
    if (city.key.startsWith(q)) starts.push(city);
    else if (city.key.includes(q)) contains.push(city);
    if (starts.length >= limit) break;
  }
  return [...starts, ...contains].slice(0, limit).map(toDto);
}

/** Exact city by name inside a state. */
export function findCity(name: string, state: string | null | undefined): City | null {
  const found = findState(state);
  if (!found) return null;
  const key = normalise(name);
  return (BY_STATE.get(found.code) ?? []).find((city) => city.key === key) ?? null;
}

/** The closest listed city to a point, with its distance. Favours real towns over tiny places far away. */
export function nearestCity(lat: number, lon: number): (City & { distanceKm: number }) | null {
  let best: City | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const city of ALL) {
    if (Math.abs(city.lat - lat) > 1.5 || Math.abs(city.lon - lon) > 2) continue;
    const distance = haversineKm(lat, lon, city.lat, city.lon);
    if (distance < bestScore) {
      best = city;
      bestScore = distance;
      bestDistance = distance;
    }
  }
  return best && bestDistance <= 120 ? { ...best, distanceKm: bestDistance } : null;
}

/** A city named anywhere in free text ("near Austin"), preferring the member's own state and bigger places. */
export function cityInText(text: string, preferState: string | null | undefined): City | null {
  const haystack = ` ${normalise(text)} `;
  const prefer = findState(preferState)?.code ?? null;
  const pools = prefer ? [BY_STATE.get(prefer) ?? [], BY_POPULATION.slice(0, 600)] : [BY_POPULATION.slice(0, 600)];
  for (const pool of pools) {
    for (const city of pool) {
      if (city.key.length < 4) continue;
      if (haystack.includes(` in ${city.key} `) || haystack.includes(` near ${city.key} `) || haystack.includes(` around ${city.key} `) || haystack.includes(` at ${city.key} `)) return city;
    }
  }
  return null;
}

export const cityCount = ALL.length;
