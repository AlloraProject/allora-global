import { and, between, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { resolvePortrait } from "@allora-global/shared/field";
import {
  ROAD_ZOOM,
  motionIsRevealed,
  portraitUrl,
  positionAtTime,
  type LngLat,
  type MotionMode,
} from "@allora-global/shared/field";
import { coarsen, levelForXp } from "@allora-global/shared/social";
import { privacyOf, shownPlace } from "../social/persons";
import type { DbExecutor } from "../../platform/db/client";
import { fieldPeople, profiles } from "../../platform/db/schema";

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
  /** Where a published route ends. Present even when the moving position is hidden. */
  destination: { lon: number; lat: number } | null;
  /** This profile is offering a seat. */
  opening: boolean;
  /** The signed-in member, standing at the device fix they saved. */
  self: boolean;
  /** A real account that can be messaged. Directory profiles are not. */
  messageable: boolean;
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

function destinationOf(path: LngLat[] | null): { lon: number; lat: number } | null {
  const last = path?.[path.length - 1];
  return last ? { lon: last[0], lat: last[1] } : null;
}

function placed(row: PersonRow, moving: boolean, point?: LngLat): PresencePerson {
  const base = summary(row);
  return {
    ...base,
    lon: point ? point[0] : row.lon,
    lat: point ? point[1] : row.lat,
    moving,
    mode: moving ? row.motion : null,
    speedMps: moving ? row.speedMps : null,
    path: moving ? row.path : null,
    destination: destinationOf(row.path),
    opening: row.badges.includes("Host"),
    self: false,
    messageable: false,
  };
}
function inside(lon: number, lat: number, box: PresenceQuery): boolean {
  return lon >= box.west && lon <= box.east && lat >= box.south && lat <= box.north;
}

export async function listFieldPeople(db: DbExecutor, state?: string): Promise<FieldSummary[]> {
  const rows = state
    ? await db.select().from(fieldPeople).where(eq(fieldPeople.stateName, state)).orderBy(desc(fieldPeople.score))
    : await db.select().from(fieldPeople).orderBy(desc(fieldPeople.score)).limit(200);
  return rows.map(summary);
}

async function membersHere(db: DbExecutor, box: PresenceQuery, viewerId: string | null): Promise<PresencePerson[]> {
  const rows = await db
    .select()
    .from(profiles)
    .where(and(isNotNull(profiles.placeLat), isNotNull(profiles.placeLon), isNotNull(profiles.placeLabel), eq(profiles.isShowcase, false)));
  const people: PresencePerson[] = [];
  for (const row of rows) {
    if (row.placeLat === null || row.placeLon === null || !row.placeLabel) continue;
    const self = row.userId === viewerId;
    const privacy = privacyOf(row);
    if (!self && !privacy.showOnEarth) continue;
    const point = self ? { lat: row.placeLat, lon: row.placeLon } : coarsen(row.placeLat, row.placeLon, privacy.location);
    if (!point || !inside(point.lon, point.lat, box)) continue;
    const place = shownPlace(row, self);
    const messageable = !self && !row.isDemo && privacy.messages !== "nobody";
    people.push({
      id: `member:${row.userId}`,
      handle: row.handle,
      name: row.displayName,
      portrait: resolvePortrait(row.handle, row.avatarKey) ?? "",
      bio: row.bio,
      skill: row.headline || (self ? "You" : "Member"),
      level: levelForXp(row.xp),
      score: row.xp,
      badges: self ? ["You"] : [],
      state: place.state ?? "",
      city: place.city ?? place.state ?? "",
      lon: point.lon,
      lat: point.lat,
      moving: false,
      mode: null,
      speedMps: null,
      path: null,
      destination: null,
      opening: false,
      self,
      messageable,
    });
  }
  return people;
}

export async function fieldPresence(db: DbExecutor, box: PresenceQuery, now: Date, viewerId: string | null = null) {
  const span = Math.max(box.east - box.west, box.north - box.south);
  const revealed = motionIsRevealed(box.zoom, span);
  const counts = await db
    .select({ state: fieldPeople.stateName, count: sql<number>`count(*)::int` })
    .from(fieldPeople)
    .groupBy(fieldPeople.stateName);

  const states = counts.map((row) => ({ name: row.state, count: Number(row.count) }));

  const stationary = await db
    .select()
    .from(fieldPeople)
    .where(and(isNull(fieldPeople.motion), between(fieldPeople.lat, box.south, box.north), between(fieldPeople.lon, box.west, box.east)))
    .limit(250);

  const movers = revealed
    ? await db.select().from(fieldPeople).where(sql`${fieldPeople.motion} is not null`)
    : await db
        .select()
        .from(fieldPeople)
        .where(and(sql`${fieldPeople.motion} is not null`, between(fieldPeople.lat, box.south, box.north), between(fieldPeople.lon, box.west, box.east)))
        .limit(80);

  const people: PresencePerson[] = stationary.map((row) => placed(row, false));

  for (const row of movers) {
    const route = row.path;
    if (revealed && row.motion && row.speedMps && route && route.length >= 2) {
      const point = positionAtTime(route, row.speedMps, now.getTime());
      if (!inside(point[0], point[1], box)) continue;
      people.push(placed(row, true, point));
      continue;
    }
    if (!inside(row.lon, row.lat, box)) continue;
    people.push(placed(row, false));
  }

  people.push(...(await membersHere(db, box, viewerId)));

  return { roadZoom: ROAD_ZOOM, motionRevealed: revealed, states, people };
}
