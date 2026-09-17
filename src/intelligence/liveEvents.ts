import { desc, eq, isNotNull } from "drizzle-orm";
import { broadcastDwells, refreshAfterMs } from "@allora-global/shared/field";
import type { DbExecutor } from "../platform/db/client";
import { communityPosts, fieldPeople } from "../platform/db/schema";

const US_STATES = new Set([
  "Alabama",
  "Alaska",
  "Arizona",
  "Arkansas",
  "California",
  "Colorado",
  "Connecticut",
  "Delaware",
  "District of Columbia",
  "Florida",
  "Georgia",
  "Hawaii",
  "Idaho",
  "Illinois",
  "Indiana",
  "Iowa",
  "Kansas",
  "Kentucky",
  "Louisiana",
  "Maine",
  "Maryland",
  "Massachusetts",
  "Michigan",
  "Minnesota",
  "Mississippi",
  "Missouri",
  "Montana",
  "Nebraska",
  "Nevada",
  "New Hampshire",
  "New Jersey",
  "New Mexico",
  "New York",
  "North Carolina",
  "North Dakota",
  "Ohio",
  "Oklahoma",
  "Oregon",
  "Pennsylvania",
  "Rhode Island",
  "South Carolina",
  "South Dakota",
  "Tennessee",
  "Texas",
  "Utah",
  "Vermont",
  "Virginia",
  "Washington",
  "West Virginia",
  "Wisconsin",
  "Wyoming",
]);

export interface LiveStory {
  id: string;
  personId: string;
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

export interface FeedEvent {
  id: string;
  body: string;
  state: string;
  city: string;
  at: number;
  personId: string;
  name: string;
  hosting: boolean;
  lat: number;
  lon: number;
}

/** Keep feed posts that name a US state. Everything else stays off this desk. */
export function stateFeed(events: readonly FeedEvent[]): FeedEvent[] {
  return events.filter((event) => US_STATES.has(event.state) && event.body.trim().length > 0 && event.personId.length > 0);
}

export function deskFromPosts(events: readonly FeedEvent[]): LiveDesk {
  const kept = stateFeed(events);
  const chrono = [...kept].sort((a, b) => a.at - b.at).slice(-16);
  if (chrono.length === 0) {
    return { stories: [], refreshInMs: 60_000, sources: [], error: "No state events are in the feed right now." };
  }
  const dwells = broadcastDwells(chrono.map((event) => event.at));
  const stories = chrono
    .map((event, index) => ({
      id: event.id,
      personId: event.personId,
      title: event.body.trim(),
      place: `${event.name} · ${event.city}, ${event.state}`,
      source: event.hosting ? "Hosting" : "Activity",
      url: "/community",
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

/** Stories from this site's own feed: events people are hosting, and what they posted they are doing. */
export async function liveDesk(db: DbExecutor, now: number): Promise<LiveDesk> {
  if (cache && now - cache.storedAt < cache.desk.refreshInMs) return cache.desk;
  const rows = await db
    .select({
      id: communityPosts.id,
      body: communityPosts.body,
      stateName: communityPosts.stateName,
      city: communityPosts.city,
      createdAt: communityPosts.createdAt,
      personId: fieldPeople.id,
      name: fieldPeople.name,
      badges: fieldPeople.badges,
      lat: fieldPeople.lat,
      lon: fieldPeople.lon,
    })
    .from(communityPosts)
    .innerJoin(fieldPeople, eq(fieldPeople.id, communityPosts.fieldPersonId))
    .where(isNotNull(communityPosts.stateName))
    .orderBy(desc(communityPosts.createdAt))
    .limit(40);
  const events: FeedEvent[] = rows.flatMap((row) => {
    if (!row.stateName || !row.city) return [];
    return [
      {
        id: row.id,
        body: row.body,
        state: row.stateName,
        city: row.city,
        at: row.createdAt.getTime(),
        personId: row.personId,
        name: row.name,
        hosting: row.badges.includes("Host"),
        lat: row.lat,
        lon: row.lon,
      },
    ];
  });
  const desk = deskFromPosts(events);
  if (desk.stories.length > 0) cache = { storedAt: now, desk };
  return desk;
}
