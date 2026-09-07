import { and, between, desc, eq, isNull, sql } from "drizzle-orm";
import {
  INDIVIDUAL_ZOOM,
  ROAD_ZOOM,
  motionIsRevealed,
  portraitUrl,
  positionAtTime,
  type LngLat,
  type MotionMode,
} from "@allora-global/shared/field";
import type { DbExecutor } from "../../platform/db/client";
import { fieldPeople } from "../../platform/db/schema";

export interface FieldSummary {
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

export interface PresencePerson extends FieldSummary {
  moving: boolean;
  mode: MotionMode | null;
  speedMps: number | null;
  path: LngLat[] | null;
}

export interface PresenceQuery {
  west: number;
  south: number;
  east: number;
  north: number;
  zoom: number;
}

type PersonRow = typeof fieldPeople.$inferSelect;

function summary(row: PersonRow): FieldSummary {
  return {
    id: row.id,
    handle: row.handle,
    name: row.name,
    portrait: portraitUrl(row.portrait),
    bio: row.bio,
    skill: row.skill,
    level: row.level,
    score: row.score,
    badges: row.badges,
    state: row.stateName,
    city: row.city,
    lon: row.lon,
    lat: row.lat,
  };
}

function inside(lon: number, lat: number, box: PresenceQuery): boolean {
  return lon >= box.west && lon <= box.east && lat >= box.south && lat <= box.north;
}

export async function listFieldPeople(db: DbExecutor, state?: string): Promise<FieldSummary[]> {
  const rows = state
    ? await db.select().from(fieldPeople).where(eq(fieldPeople.stateName, state)).orderBy(desc(fieldPeople.score))
    : await db.select().from(fieldPeople).orderBy(desc(fieldPeople.score)).limit(100);
  return rows.map(summary);
}

export async function fieldPresence(db: DbExecutor, box: PresenceQuery, now: Date) {
  const span = Math.max(box.east - box.west, box.north - box.south);
  const revealed = motionIsRevealed(box.zoom, span);
  const counts = await db
    .select({ state: fieldPeople.stateName, count: sql<number>`count(*)::int` })
    .from(fieldPeople)
    .groupBy(fieldPeople.stateName);

  const states = counts.map((row) => ({ name: row.state, count: Number(row.count) }));
  if (box.zoom < INDIVIDUAL_ZOOM) {
    return { roadZoom: ROAD_ZOOM, motionRevealed: false as const, states, people: [] as PresencePerson[] };
  }

  const stationary = await db
    .select()
    .from(fieldPeople)
    .where(and(isNull(fieldPeople.motion), between(fieldPeople.lat, box.south, box.north), between(fieldPeople.lon, box.west, box.east)))
    .limit(80);

  const movers = revealed
    ? await db.select().from(fieldPeople).where(sql`${fieldPeople.motion} is not null`)
    : await db
        .select()
        .from(fieldPeople)
        .where(and(sql`${fieldPeople.motion} is not null`, between(fieldPeople.lat, box.south, box.north), between(fieldPeople.lon, box.west, box.east)))
        .limit(40);

  const people: PresencePerson[] = stationary.map((row) => ({ ...summary(row), moving: false, mode: null, speedMps: null, path: null }));

  for (const row of movers) {
    const base = summary(row);
    const route = row.path;
    if (revealed && row.motion && row.speedMps && route && route.length >= 2) {
      const point = positionAtTime(route, row.speedMps, now.getTime());
      if (!inside(point[0], point[1], box)) continue;
      people.push({
        ...base,
        lon: point[0],
        lat: point[1],
        moving: true,
        mode: row.motion,
        speedMps: row.speedMps,
        path: route,
      });
      continue;
    }
    if (!inside(row.lon, row.lat, box)) continue;
    people.push({ ...base, moving: false, mode: null, speedMps: null, path: null });
  }

  return { roadZoom: ROAD_ZOOM, motionRevealed: revealed, states, people };
}
