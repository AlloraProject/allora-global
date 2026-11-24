/**
 * Builds src/places/us-cities.json, the bundled list of US cities and towns that powers the
 * State and City pickers and the nearest-city lookup. No network is needed at run time.
 *
 * Source: GeoNames "cities1000" (https://download.geonames.org/export/dump/cities1000.zip),
 * licensed CC BY 4.0. Unzip it, then:
 *
 *   npx tsx scripts/build-places.ts path/to/cities1000.txt
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const STATE_CODES = new Set(
  "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" "),
);

const source = process.argv[2];
if (!source) {
  console.error("Usage: npx tsx scripts/build-places.ts path/to/cities1000.txt");
  process.exit(1);
}

type Row = [name: string, lat: number, lon: number, population: number, zone: number];

const zones: string[] = [];
const zoneIndex = (zone: string) => {
  const found = zones.indexOf(zone);
  if (found >= 0) return found;
  zones.push(zone);
  return zones.length - 1;
};

const byState = new Map<string, Map<string, Row>>();
let kept = 0;
for (const line of readFileSync(resolve(source), "utf8").split("\n")) {
  const f = line.split("\t");
  if (f.length < 18 || f[8] !== "US" || f[6] !== "P") continue;
  const state = f[10]!;
  if (!STATE_CODES.has(state)) continue;
  const name = f[1]!.trim();
  const population = Number(f[14]);
  const seat = f[7] === "PPLC" || f[7]!.startsWith("PPLA");
  if (!name || (!seat && population < 1000)) continue;
  const row: Row = [name, Math.round(Number(f[4]) * 1e4) / 1e4, Math.round(Number(f[5]) * 1e4) / 1e4, population, zoneIndex(f[17]!)];
  const cities = byState.get(state) ?? new Map<string, Row>();
  const existing = cities.get(name.toLowerCase());
  if (!existing || existing[3] < population) cities.set(name.toLowerCase(), row);
  byState.set(state, cities);
}

const cities: Record<string, Row[]> = {};
for (const state of [...byState.keys()].sort()) {
  cities[state] = [...byState.get(state)!.values()].sort((a, b) => b[3] - a[3] || a[0].localeCompare(b[0]));
  kept += cities[state]!.length;
}

const out = resolve(import.meta.dirname, "../src/places/us-cities.json");
writeFileSync(out, `${JSON.stringify({ source: "GeoNames cities1000, CC BY 4.0", zones, cities })}\n`);
console.log(`Wrote ${kept} places in ${Object.keys(cities).length} states to ${out}`);
