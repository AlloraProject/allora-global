/**
 * Published field profiles. Coordinates are real places. Routes are road geometry from
 * OpenStreetMap, via the public OSRM service, stored here so the running product does not
 * call that service. Only a few people have a route. Everyone else stays put.
 */
import { CYCLE_MPS, DRIVE_MPS, WALK_MPS, type LngLat, type MotionMode } from "@allora-global/shared/field";
import roadsJson from "./roads.json" with { type: "json" };

export interface FieldProfile {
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
  motion: MotionMode | null;
  speedMps: number | null;
  path: LngLat[] | null;
}

export interface FieldIntro {
  id: string;
  personId: string;
  body: string;
  hoursAgo: number;
}

interface RoadFile {
  [id: string]: { path?: number[][] };
}

const roads = roadsJson as RoadFile;

function route(id: string): LngLat[] {
  const path = roads[id]?.path;
  if (!path || path.length < 2) throw new Error(`Missing road geometry for ${id}`);
  return path.map((pair) => {
    const lon = pair[0];
    const lat = pair[1];
    if (lon === undefined || lat === undefined) throw new Error(`Bad road point for ${id}`);
    return [lon, lat];
  });
}

interface SeedPerson {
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
  motion?: MotionMode;
  speedMps?: number;
}

const SEED: SeedPerson[] = [
  { id: "field-mina", handle: "mina", name: "Mina Cho", portrait: "person:mina", bio: "Hosts pickup games and keeps the list honest.", skill: "Match host", level: 6, score: 840, badges: ["Host", "Play"], state: "California", city: "San Francisco", lon: -122.4194, lat: 37.7749, motion: "walk", speedMps: WALK_MPS },
  { id: "field-andre", handle: "andre", name: "Andre Blake", portrait: "person:andre", bio: "Rides to games and will bring a second ball.", skill: "Pickup player", level: 4, score: 610, badges: ["Play"], state: "Texas", city: "Austin", lon: -97.7431, lat: 30.2672, motion: "cycle", speedMps: CYCLE_MPS },
  { id: "field-leila", handle: "leila", name: "Leila Haddad", portrait: "person:leila", bio: "Runs a small conversation hour for people learning English.", skill: "Language mentor", level: 7, score: 910, badges: ["Learn", "Mentor"], state: "New York", city: "Brooklyn", lon: -73.957, lat: 40.718, motion: "walk", speedMps: 1.34 },
  { id: "field-priya", handle: "priya", name: "Priya Raman", portrait: "person:priya", bio: "Brings a prototype and expects a table, not a crowd.", skill: "Prototype designer", level: 8, score: 960, badges: ["Build", "Work"], state: "Washington", city: "Seattle", lon: -122.321, lat: 47.615, motion: "drive", speedMps: DRIVE_MPS },
  { id: "field-samir", handle: "samir", name: "Samir Shah", portrait: "person:samir", bio: "Facilitates short planning rooms and writes the decisions down.", skill: "Sprint facilitator", level: 5, score: 720, badges: ["Work"], state: "Illinois", city: "Chicago", lon: -87.6298, lat: 41.8781 },
  { id: "field-nora", handle: "nora", name: "Nora Ellis", portrait: "person:nora", bio: "Organizes dawn walks and posts the meeting corner the night before.", skill: "Trail organizer", level: 3, score: 480, badges: ["Social"], state: "Colorado", city: "Denver", lon: -104.9903, lat: 39.7392 },
  { id: "field-joaquin", handle: "joaquin", name: "Joaquin Vega", portrait: "person:joaquin", bio: "Hosts tabletop nights and stops at six people.", skill: "Tabletop host", level: 5, score: 690, badges: ["Play", "Host"], state: "Florida", city: "Miami", lon: -80.1918, lat: 25.7617 },
  { id: "field-helen", handle: "helen", name: "Helen Brooks", portrait: "person:helen", bio: "Joins study groups and would rather not host yet.", skill: "Study-group learner", level: 2, score: 340, badges: ["Learn"], state: "Massachusetts", city: "Boston", lon: -71.0589, lat: 42.3601 },
  { id: "field-amina", handle: "amina", name: "Amina Diallo", portrait: "person:amina", bio: "Looks for weekend volunteer crews that publish the end time.", skill: "Crew lead", level: 5, score: 640, badges: ["Social"], state: "Georgia", city: "Atlanta", lon: -84.388, lat: 33.749 },
  { id: "field-marcus", handle: "marcus", name: "Marcus Hale", portrait: "person:marcus", bio: "Shoots evening runs and needs a pacer, not a club.", skill: "Runner", level: 4, score: 530, badges: ["Play"], state: "Arizona", city: "Phoenix", lon: -112.074, lat: 33.4484 },
  { id: "field-sofia", handle: "sofia", name: "Sofia Nguyen", portrait: "person:sofia", bio: "Designs small critiques and caps them at five.", skill: "Critique host", level: 6, score: 770, badges: ["Build"], state: "Oregon", city: "Portland", lon: -122.6784, lat: 45.5152 },
  { id: "field-elias", handle: "elias", name: "Elias Berg", portrait: "person:elias", bio: "Teaches beginner chess in library meeting rooms.", skill: "Chess coach", level: 4, score: 455, badges: ["Learn"], state: "Minnesota", city: "Minneapolis", lon: -93.265, lat: 44.9778 },
  { id: "field-hana", handle: "hana", name: "Hana Ito", portrait: "person:hana", bio: "Books practice rooms and shares them when a quartet is short.", skill: "Musician", level: 5, score: 588, badges: ["Play"], state: "Pennsylvania", city: "Philadelphia", lon: -75.1652, lat: 39.9526 },
  { id: "field-owen", handle: "owen", name: "Owen Clarke", portrait: "person:owen", bio: "Mentors first-time founders for one afternoon a week.", skill: "Mentor", level: 7, score: 802, badges: ["Work", "Mentor"], state: "North Carolina", city: "Charlotte", lon: -80.8431, lat: 35.2271 },
  { id: "field-ruth", handle: "ruth", name: "Ruth Adler", portrait: "person:ruth", bio: "Organizes neighborhood meals and posts the dietary list first.", skill: "Meal host", level: 6, score: 701, badges: ["Host", "Social"], state: "Michigan", city: "Detroit", lon: -83.0458, lat: 42.3314 },
  { id: "field-dev", handle: "dev", name: "Dev Patel", portrait: "person:dev", bio: "Pairs on side projects after work, two hours, cameras optional.", skill: "Developer", level: 5, score: 664, badges: ["Build"], state: "Ohio", city: "Columbus", lon: -82.9988, lat: 39.9612 },
  { id: "field-lila", handle: "lila", name: "Lila Bennett", portrait: "person:lila", bio: "Reads with a group of four and keeps the chapter short.", skill: "Reading host", level: 3, score: 412, badges: ["Learn"], state: "Virginia", city: "Richmond", lon: -77.436, lat: 37.5407 },
  { id: "field-nico", handle: "nico", name: "Nico Alvarez", portrait: "person:nico", bio: "Fills in on bass when a practice is one person short.", skill: "Musician", level: 4, score: 509, badges: ["Play"], state: "Tennessee", city: "Nashville", lon: -86.7816, lat: 36.1627 },
  { id: "field-camille", handle: "camille", name: "Camille Broussard", portrait: "person:camille", bio: "Hosts porch concerts and stops at the noise curfew.", skill: "Host", level: 6, score: 733, badges: ["Host", "Social"], state: "Louisiana", city: "New Orleans", lon: -90.0715, lat: 29.9511 },
  { id: "field-haruto", handle: "haruto", name: "Haruto Sato", portrait: "person:haruto", bio: "Looks for early table-tennis and will book the court.", skill: "Player", level: 3, score: 388, badges: ["Play"], state: "Nevada", city: "Las Vegas", lon: -115.1398, lat: 36.1699 },
  { id: "field-june", handle: "june", name: "June Carter", portrait: "person:june", bio: "Leads a Saturday language exchange and rotates who speaks.", skill: "Language host", level: 5, score: 622, badges: ["Learn", "Host"], state: "Utah", city: "Salt Lake City", lon: -111.891, lat: 40.7608 },
  { id: "field-rosa", handle: "rosa", name: "Rosa Medina", portrait: "person:rosa", bio: "Maps accessible meeting spots and shares the step count.", skill: "Access guide", level: 6, score: 748, badges: ["Social"], state: "New Mexico", city: "Albuquerque", lon: -106.6504, lat: 35.0844 },
  { id: "field-keoni", handle: "keoni", name: "Keoni Wright", portrait: "person:keoni", bio: "Paddles at sunrise and takes two guests who can swim.", skill: "Paddle host", level: 4, score: 471, badges: ["Play", "Host"], state: "Hawaii", city: "Honolulu", lon: -157.8583, lat: 21.3069 },
  { id: "field-sasha", handle: "sasha", name: "Sasha Petrov", portrait: "person:sasha", bio: "Hosts cold-weather walks and posts the turnaround time.", skill: "Walk host", level: 3, score: 356, badges: ["Social"], state: "Alaska", city: "Anchorage", lon: -149.9003, lat: 61.2181 },
  { id: "field-ibrahim", handle: "ibrahim", name: "Ibrahim Hassan", portrait: "person:ibrahim", bio: "Facilitates civic workshops and publishes the agenda first.", skill: "Facilitator", level: 7, score: 865, badges: ["Work"], state: "District of Columbia", city: "Washington", lon: -77.0369, lat: 38.9072 },
  { id: "field-grace", handle: "grace", name: "Grace Kim", portrait: "person:grace", bio: "Looks for a research reading pair on Thursday evenings.", skill: "Researcher", level: 5, score: 597, badges: ["Learn", "Work"], state: "Maryland", city: "Baltimore", lon: -76.6122, lat: 39.2904 },
  { id: "field-theo", handle: "theo", name: "Theo Marsh", portrait: "person:theo", bio: "Plays recreational soccer and will sub for a missing keeper.", skill: "Player", level: 4, score: 544, badges: ["Play"], state: "Wisconsin", city: "Madison", lon: -89.4012, lat: 43.0731 },
  { id: "field-paulina", handle: "paulina", name: "Paulina Nowak", portrait: "person:paulina", bio: "Teaches beginner Polish and keeps the group under eight.", skill: "Tutor", level: 6, score: 681, badges: ["Learn", "Mentor"], state: "Missouri", city: "St. Louis", lon: -90.1994, lat: 38.627 },
  { id: "field-wesley", handle: "wesley", name: "Wesley Grant", portrait: "person:wesley", bio: "Builds with a hardware night and brings the soldering irons.", skill: "Builder", level: 5, score: 615, badges: ["Build"], state: "Indiana", city: "Indianapolis", lon: -86.1581, lat: 39.7684 },
  { id: "field-ayesha", handle: "ayesha", name: "Ayesha Rahman", portrait: "person:ayesha", bio: "Coordinates clinic translation shifts and confirms them in writing.", skill: "Coordinator", level: 7, score: 889, badges: ["Work", "Social"], state: "Oklahoma", city: "Oklahoma City", lon: -97.5164, lat: 35.4676 },
  { id: "field-lucia", handle: "lucia", name: "Lucia Ferrer", portrait: "person:lucia", bio: "Hosts beach volleyball only when the court is already reserved.", skill: "Match host", level: 4, score: 498, badges: ["Play", "Host"], state: "California", city: "San Diego", lon: -117.1611, lat: 32.7157 },
  { id: "field-bernard", handle: "bernard", name: "Bernard Cole", portrait: "person:bernard", bio: "Looks for a Sunday brass section and will bring the charts.", skill: "Musician", level: 3, score: 367, badges: ["Play"], state: "Texas", city: "Houston", lon: -95.3698, lat: 29.7604 },
];

function publish(person: SeedPerson): FieldProfile {
  const path = person.motion ? route(person.id.replace("field-", "")) : null;
  const start = path?.[0];
  return {
    id: person.id,
    handle: person.handle,
    name: person.name,
    portrait: person.portrait,
    bio: person.bio,
    skill: person.skill,
    level: person.level,
    score: person.score,
    badges: person.badges,
    state: person.state,
    city: person.city,
    lon: start?.[0] ?? person.lon,
    lat: start?.[1] ?? person.lat,
    motion: person.motion ?? null,
    speedMps: person.motion ? (person.speedMps ?? null) : null,
    path,
  };
}

const SOMA_NAMES = [
  ["Ava Cole", "avacole", "person:avacole"],
  ["Ben Ortiz", "benortiz", "person:benortiz"],
  ["Chiara Bell", "chiarabell", "person:chiarabell"],
  ["Drew Patel", "drewpatel", "person:drewpatel"],
  ["Eden Brooks", "edenbrooks", "person:edenbrooks"],
  ["Farid Nasser", "faridnasser", "person:faridnasser"],
  ["Gia Romero", "giaromero", "person:giaromero"],
  ["Hugo Klein", "hugoklein", "person:hugoklein"],
  ["Iris Dalton", "irisdalton", "person:irisdalton"],
  ["Jules Park", "julespark", "person:julespark"],
  ["Kai Nguyen", "kainguyen", "person:kainguyen"],
  ["Lena Ortiz", "lenaortiz", "person:lenaortiz"],
] as const satisfies ReadonlyArray<readonly [string, string, string]>;

/** Twelve neighbors on one Mission block, so a zoomed-out map has a point with more than ten people. */
function somaCrowd(): FieldProfile[] {
  return SOMA_NAMES.map(([name, handle, portrait], index) => {
    return {
      id: `field-${handle}`,
      handle,
      name,
      portrait,
      bio: "On the same Mission block and open to a small group.",
      skill: "Neighbor",
      level: 2,
      score: 210 + index * 7,
      badges: index % 3 === 0 ? ["Host"] : ["Play"],
      state: "California",
      city: "San Francisco",
      lon: -122.4142 + (index % 4) * 0.0018,
      lat: 37.7742 + Math.floor(index / 4) * 0.0016,
      motion: null,
      speedMps: null,
      path: null,
    };
  });
}

export const FIELD_PROFILES: FieldProfile[] = [...SEED.map(publish), ...somaCrowd()];

export const FIELD_INTROS: FieldIntro[] = [
  { id: "field-post-mina-1", personId: "field-mina", hoursAgo: 2, body: "Riverside courts are open Saturday at 9. I need two more for a side. Beginners who can run are welcome. I will post the exact court once four people reply." },
  { id: "field-post-leila-1", personId: "field-leila", hoursAgo: 5, body: "Thursday conversation hour is one seat short. We read a short article out loud and then talk. No homework, and arriving late is fine if you tell me." },
  { id: "field-post-priya-1", personId: "field-priya", hoursAgo: 9, body: "I can bring a prototype and a whiteboard tomorrow afternoon. Six people is the limit. I need a room with a table more than I need another slide deck." },
  { id: "field-post-samir-1", personId: "field-samir", hoursAgo: 14, body: "Holding a 90-minute planning room on Tuesday. I need one designer. I already have two facilitators, so please do not volunteer to run it." },
  { id: "field-post-andre-1", personId: "field-andre", hoursAgo: 20, body: "Pickup at the east field if the rain holds. I am bringing a second ball and leaving at dusk. Reply with whether you can play a full half." },
  { id: "field-post-helen-1", personId: "field-helen", hoursAgo: 28, body: "First month here. I would rather join a study group of four than host one. Evenings after 7, and I can do statistics or just the reading." },
  { id: "field-post-nora-1", personId: "field-nora", hoursAgo: 36, body: "Dawn loop from the park steps on Sunday. Eight kilometres, back by 8. I will cancel in the thread if the trail is icy." },
  { id: "field-post-joaquin-1", personId: "field-joaquin", hoursAgo: 44, body: "Tabletop night has one open chair. We teach the rules at the table. The cafe holds us until 10, so this is not a campaign that runs past midnight." },
  { id: "field-post-rosa-1", personId: "field-rosa", hoursAgo: 60, body: "I updated the step-free meeting list for this month. If your usual room has a broken lift, tell me and I will mark it before the next invite goes out." },
  { id: "field-post-ibrahim-1", personId: "field-ibrahim", hoursAgo: 72, body: "Workshop agenda is up: 20 minutes of context, then small groups, then a written decision. If you cannot stay for the decision, do not take a seat." },
  { id: "field-post-ayesha-1", personId: "field-ayesha", hoursAgo: 96, body: "Clinic translation shift on Friday needs Arabic or Spanish from 1 to 4. I confirm by message, not in the comments, because the schedule has people's names on it." },
  { id: "field-post-keoni-1", personId: "field-keoni", hoursAgo: 120, body: "Sunrise paddle has room for two. You need to be able to swim. I will send the launch point the evening before, and we are off the water by 8." },
];

export function fieldProfileById(id: string): FieldProfile | undefined {
  return FIELD_PROFILES.find((person) => person.id === id);
}
