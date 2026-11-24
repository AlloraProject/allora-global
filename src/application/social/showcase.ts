/**
 * The showcase community: published field profiles become members with groups, meetups, calls,
 * discussions and board posts, so a new deployment has a living platform to explore. Showcase
 * members are labelled everywhere, never receive messages, and nobody can sign in as them.
 */
import { and, count, eq, gt, isNotNull, sql } from "drizzle-orm";
import { BANNERS, callPoints, zoneForState, zoneOffsetMinutes, type WorkerForecast } from "@allora-global/shared/social";
import type { GuildMode } from "@allora-global/shared/domain";
import { createRng, normalDraw, type Rng } from "@allora-global/shared/synthesis";
import { FIELD_PROFILES, type FieldProfile } from "../field/directory";
import type { AppDeps } from "../../platform/context";
import type { DbExecutor } from "../../platform/db/client";
import {
  calls,
  discussionReplies,
  discussions,
  fieldPeople,
  follows,
  groupMembers,
  groups,
  meetupRsvps,
  meetups,
  offers,
  profiles,
  user,
  userBadges,
} from "../../platform/db/schema";
import { reply } from "./discussions";
import { makeCall, refreshForecast, rsvp } from "./meetups";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const JOINED = new Date("2026-09-01T00:00:00Z");

export const showcaseId = (handle: string) => `showcase-${handle}`;

const KEYWORDS: Array<[RegExp, string[]]> = [
  [/chess/i, ["chess", "puzzles"]],
  [/music|bass|quartet|concert|brass/i, ["music", "singing"]],
  [/\brun/i, ["running"]],
  [/tabletop|game/i, ["boardgames", "tabletop"]],
  [/language|english|polish|translation/i, ["languages"]],
  [/book|read/i, ["books"]],
  [/walk|trail|dawn/i, ["hiking", "running"]],
  [/prototype|hardware|solder/i, ["hardware", "design"]],
  [/critique|design/i, ["design", "painting"]],
  [/side project|develop|pair/i, ["coding", "ai"]],
  [/founder|mentor/i, ["mentoring", "startups"]],
  [/meal|potluck|dietary/i, ["cooking", "food"]],
  [/volunteer|crew|clinic/i, ["volunteering"]],
  [/paddle|swim/i, ["swimming"]],
  [/table-tennis|volleyball|pickup|soccer|keeper|games/i, ["basketball", "soccer", "racket"]],
  [/study|research|statistics/i, ["study", "science"]],
  [/workshop|planning|agenda|facilitat/i, ["coworking", "speaking"]],
  [/access/i, ["volunteering", "hiking"]],
  [/rides|ball/i, ["cycling", "soccer"]],
];

const BY_BADGE: Record<string, string[]> = {
  Play: ["basketball", "running", "boardgames"],
  Learn: ["languages", "books", "study"],
  Build: ["design", "hardware", "coding"],
  Work: ["startups", "coworking", "networking"],
  Social: ["food", "coffee", "volunteering"],
  Host: ["boardgames", "food"],
  Mentor: ["mentoring", "speaking"],
};

function interestsFor(person: FieldProfile): string[] {
  const text = `${person.skill} ${person.bio}`;
  const found: string[] = [];
  for (const [pattern, slugs] of KEYWORDS) if (pattern.test(text)) found.push(...slugs);
  for (const badge of person.badges) found.push(...(BY_BADGE[badge] ?? []));
  return [...new Set(found)].slice(0, 5);
}

interface MeetupTemplate {
  title: string;
  description: string;
  interests: string[];
  place: string;
  address: string | null;
  online?: boolean;
  hours: number;
  capacity: number;
  minGoing: number;
  /** Local start hour, when the activity has a natural time of day. */
  at?: number;
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/**
 * A start time at a local clock hour in the group's state, at least three hours from now.
 * A title that names a weekday is scheduled on that weekday.
 */
function localStart(now: Date, state: string | null, dayOffset: number, hour: number, title: string): Date {
  const offset = zoneOffsetMinutes(zoneForState(state) ?? "America/New_York", now) / 60;
  const local = new Date(now.getTime() + offset * HOUR);
  const named = WEEKDAYS.findIndex((day) => title.toLowerCase().includes(day));
  const days = named >= 0 ? (named - local.getUTCDay() + 7) % 7 : dayOffset;
  const whole = Math.floor(hour);
  const minutes = Math.round((hour - whole) * 60);
  let start = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + days, whole, minutes) - offset * HOUR);
  while (start.getTime() < now.getTime() + 3 * HOUR) start = new Date(start.getTime() + (named >= 0 ? 7 : 1) * DAY);
  return start;
}

interface GroupSpec {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  mode: GuildMode;
  interests: string[];
  owner: string;
  city: string | null;
  state: string | null;
  lat: number | null;
  lon: number | null;
  banner: string;
  size: number;
  joinPolicy: "open" | "request";
  meetups: MeetupTemplate[];
  topics: Array<{ title: string; body: string; replies: string[] }>;
}

const SF_CROWD = ["avacole", "benortiz", "chiarabell", "drewpatel", "edenbrooks", "faridnasser", "giaromero", "hugoklein", "irisdalton", "julespark", "kainguyen", "lenaortiz"];

const GROUPS: GroupSpec[] = [
  {
    slug: "mission-pickup-hoops",
    name: "Mission Pickup Hoops",
    tagline: "Full-court runs that only start when ten people commit.",
    description:
      "We play 5v5 at Mission Playground and 3v3 when it's thin. A run only goes ahead when ten people commit before the deadline, so nobody walks over for a game that doesn't happen. Beginners who can run are welcome. Bring a light and a dark shirt.",
    mode: "play",
    interests: ["basketball", "running"],
    owner: "mina",
    city: "San Francisco",
    state: "California",
    lat: 37.7599,
    lon: -122.4148,
    banner: "city",
    size: 18,
    joinPolicy: "open",
    meetups: [
      { title: "Saturday 5v5 at Mission Playground", description: "Two teams of five, winners stay on. We start at 9 sharp and leave at 11.", interests: ["basketball"], place: "Mission Playground courts, San Francisco", address: "19th St and Linda St, San Francisco", hours: 2, capacity: 12, minGoing: 10, at: 9 },
      { title: "Thursday shootaround and 3v3", description: "Warm-up shooting, then 3v3 to 21. Good first run if you're new.", interests: ["basketball"], place: "Mission Playground courts, San Francisco", address: "19th St and Linda St, San Francisco", hours: 2, capacity: 9, minGoing: 6, at: 18.5 },
    ],
    topics: [
      { title: "Lights at the Mission courts", body: "The east court lights go off at 9:30. Anyone know if the west court is on the same timer?", replies: ["Same timer. We switch to the west hoop at 9.", "Bring a headlamp for the walk back to BART."] },
      { title: "Shirts: light vs dark", body: "Can everyone bring one light and one dark shirt? Saves ten minutes every run.", replies: ["Done.", "I'll keep two spares in my bag."] },
    ],
  },
  {
    slug: "brooklyn-conversation-club",
    name: "Brooklyn Conversation Club",
    tagline: "A small, kind hour to practice English or Spanish out loud.",
    description: "We read a short article out loud and then talk. Groups stay under eight. No homework. Arriving late is fine if you tell the host.",
    mode: "learn",
    interests: ["languages", "coffee", "books"],
    owner: "leila",
    city: "Brooklyn",
    state: "New York",
    lat: 40.6782,
    lon: -73.9442,
    banner: "ember",
    size: 12,
    joinPolicy: "open",
    meetups: [
      { title: "Thursday English conversation hour", description: "One short article, then conversation in pairs and as a group.", interests: ["languages"], place: "Prospect Heights library meeting room", address: "Flatbush Ave and Eastern Pkwy, Brooklyn", hours: 1.5, capacity: 8, minGoing: 4, at: 18.5 },
      { title: "Spanish and English swap over coffee", description: "Half the time in Spanish, half in English. Everyone teaches, everyone learns.", interests: ["languages", "coffee"], place: "Cafe on Vanderbilt Ave, Brooklyn", address: "Vanderbilt Ave, Brooklyn", hours: 1.5, capacity: 10, minGoing: 4, at: 11 },
    ],
    topics: [{ title: "Article ideas for next week", body: "Drop short articles (under 800 words) you'd like to read together.", replies: ["Something about neighborhood history?", "A recipe article is always fun to talk through."] }],
  },
  {
    slug: "seattle-prototype-tables",
    name: "Seattle Prototype Tables",
    tagline: "Bring a prototype. Get six honest people and a whiteboard.",
    description: "Small tables, not crowds. You bring something half-built and we help you see what to cut. Six people at most.",
    mode: "build",
    interests: ["hardware", "design", "startups"],
    owner: "priya",
    city: "Seattle",
    state: "Washington",
    lat: 47.6062,
    lon: -122.3321,
    banner: "topo",
    size: 9,
    joinPolicy: "request",
    meetups: [
      { title: "Show-and-tell: bring a prototype", description: "Ten minutes each: show it, then the table asks questions. No slides.", interests: ["hardware", "design"], place: "Maker room in Capitol Hill, Seattle", address: "Pike St, Seattle", hours: 2, capacity: 6, minGoing: 4, at: 18.5 },
      { title: "Hardware teardown night", description: "We open up a thrift-store gadget and sketch how it was built.", interests: ["hardware"], place: "Maker room in Capitol Hill, Seattle", address: "Pike St, Seattle", hours: 2.5, capacity: 8, minGoing: 3, at: 19 },
    ],
    topics: [{ title: "What should every show-and-tell include?", body: "Proposal: what it does, what broke, and one question for the table.", replies: ["Plus who it's for. Saves a lot of time.", "Agree with all three."] }],
  },
  {
    slug: "austin-ride-and-ball",
    name: "Austin Ride and Ball",
    tagline: "Easy group rides and Sunday pickup soccer on the east side.",
    description: "We ride to the game, play, and ride back. Rides are social pace. Pickup goes ahead with ten.",
    mode: "play",
    interests: ["cycling", "soccer"],
    owner: "andre",
    city: "Austin",
    state: "Texas",
    lat: 30.2672,
    lon: -97.7431,
    banner: "mountains",
    size: 14,
    joinPolicy: "open",
    meetups: [
      { title: "Lady Bird Lake loop ride", description: "Ten miles at a talking pace. We regroup at every bridge.", interests: ["cycling"], place: "Lady Bird Lake trailhead, Austin", address: "Riverside Dr trailhead, Austin", hours: 1.5, capacity: 12, minGoing: 4, at: 7.5 },
      { title: "Sunday pickup soccer, east field", description: "Seven-a-side if we get fourteen. Bring a second ball if you have one.", interests: ["soccer"], place: "East side field, Austin", address: "E 12th St fields, Austin", hours: 2, capacity: 18, minGoing: 10, at: 9 },
    ],
    topics: [{ title: "Rain plan", body: "If it rains past 7am we call it here and in the meetup chat.", replies: ["Thanks, saves me the ride over."] }],
  },
  {
    slug: "chicago-planning-room",
    name: "Chicago Planning Room",
    tagline: "Ninety-minute rooms that end with a written decision.",
    description: "Short planning sessions for small teams and solo founders. One facilitator, one decision, written down before we leave.",
    mode: "work",
    interests: ["startups", "coworking", "speaking"],
    owner: "samir",
    city: "Chicago",
    state: "Illinois",
    lat: 41.8781,
    lon: -87.6298,
    banner: "city",
    size: 8,
    joinPolicy: "open",
    meetups: [
      { title: "90-minute planning sprint", description: "Bring one decision you're stuck on. We leave with it written down.", interests: ["startups"], place: "Coworking loft in the Loop, Chicago", address: "W Lake St, Chicago", hours: 1.5, capacity: 6, minGoing: 3, at: 16 },
      { title: "Friday coworking block", description: "Two focus blocks with a lunch in between.", interests: ["coworking"], place: "Coworking loft in the Loop, Chicago", address: "W Lake St, Chicago", hours: 4, capacity: 12, minGoing: 4, at: 9 },
    ],
    topics: [{ title: "Templates for writing the decision", body: "I'll share the one-page format we use. What would you add?", replies: ["A line for who owns the follow-up.", "And when we revisit it."] }],
  },
  {
    slug: "denver-dawn-walkers",
    name: "Denver Dawn Walkers",
    tagline: "Sunrise loops and early hikes. Back before work.",
    description: "We post the meeting corner the night before and cancel in the chat if the trail is icy.",
    mode: "play",
    interests: ["hiking", "running", "meditation"],
    owner: "nora",
    city: "Denver",
    state: "Colorado",
    lat: 39.7392,
    lon: -104.9903,
    banner: "mountains",
    size: 16,
    joinPolicy: "open",
    meetups: [
      { title: "Sunday dawn loop from the park steps", description: "Eight kilometres, back by 8.", interests: ["hiking", "running"], place: "City Park steps, Denver", address: "City Park, Denver", hours: 1.5, capacity: 15, minGoing: 4, at: 6 },
      { title: "Sunrise hike in the foothills", description: "Carpool from the park at 5:30. Headlamps on the way up.", interests: ["hiking"], place: "Foothills trailhead west of Denver", address: "Trailhead parking, Morrison", hours: 4, capacity: 12, minGoing: 5, at: 5.5 },
    ],
    topics: [{ title: "Carpool list", body: "Reply here if you have seats this Sunday.", replies: ["Two seats from Capitol Hill.", "One from Highlands."] }],
  },
  {
    slug: "miami-tabletop-nights",
    name: "Miami Tabletop Nights",
    tagline: "Strategy games, taught at the table. We stop at six people.",
    description: "We teach the rules as we go. The cafe holds the big table until 10.",
    mode: "play",
    interests: ["boardgames", "tabletop", "puzzles"],
    owner: "joaquin",
    city: "Miami",
    state: "Florida",
    lat: 25.7617,
    lon: -80.1918,
    banner: "ember",
    size: 10,
    joinPolicy: "open",
    meetups: [
      { title: "Strategy night: one open chair", description: "A medium-weight strategy game. Rules taught in fifteen minutes.", interests: ["boardgames"], place: "Board game cafe in Little Havana, Miami", address: "SW 8th St, Miami", hours: 3, capacity: 6, minGoing: 4, at: 19 },
      { title: "Learn-to-play Saturday", description: "Three short games, perfect if you're new to the hobby.", interests: ["boardgames", "puzzles"], place: "Board game cafe in Little Havana, Miami", address: "SW 8th St, Miami", hours: 3, capacity: 10, minGoing: 5, at: 13 },
    ],
    topics: [{ title: "What should we learn next?", body: "Vote with a reply: co-op or competitive?", replies: ["Co-op! New people love it.", "Competitive but short."] }],
  },
  {
    slug: "minneapolis-library-chess",
    name: "Minneapolis Library Chess",
    tagline: "Beginner-friendly chess in library meeting rooms.",
    description: "Boards and clocks provided. We pair beginners with a coach for the first game.",
    mode: "learn",
    interests: ["chess"],
    owner: "elias",
    city: "Minneapolis",
    state: "Minnesota",
    lat: 44.9778,
    lon: -93.265,
    banner: "topo",
    size: 13,
    joinPolicy: "open",
    meetups: [
      { title: "Beginner chess hour", description: "Openings for one game, then play with a coach nearby.", interests: ["chess"], place: "Central library meeting room, Minneapolis", address: "Hennepin Ave, Minneapolis", hours: 1.5, capacity: 12, minGoing: 4, at: 10 },
      { title: "Rapid tournament (10+5)", description: "Five rounds, Swiss pairing, small prizes.", interests: ["chess"], place: "Central library meeting room, Minneapolis", address: "Hennepin Ave, Minneapolis", hours: 3, capacity: 16, minGoing: 8, at: 13 },
    ],
    topics: [{ title: "Clocks", body: "We have six clocks. If you own one, bring it to the tournament.", replies: ["Bringing two.", "I'll bring mine."] }],
  },
  {
    slug: "porch-concerts-nola",
    name: "Porch Concerts New Orleans",
    tagline: "Small porch shows that end at the noise curfew.",
    description: "Neighbors host, musicians play, everyone brings a chair. We stop on time so the street keeps saying yes.",
    mode: "social",
    interests: ["music", "singing"],
    owner: "camille",
    city: "New Orleans",
    state: "Louisiana",
    lat: 29.9511,
    lon: -90.0715,
    banner: "city",
    size: 22,
    joinPolicy: "open",
    meetups: [
      { title: "Porch concert, ends at curfew", description: "Two short sets on a Marigny porch. Bring a chair.", interests: ["music"], place: "Porch in the Marigny, New Orleans", address: "Frenchmen St area, New Orleans", hours: 2.5, capacity: 25, minGoing: 6, at: 18 },
      { title: "Open jam: bring a horn", description: "Standards in B-flat. Charts on the music stand.", interests: ["music"], place: "Back room in the Bywater, New Orleans", address: "Bywater, New Orleans", hours: 2, capacity: 10, minGoing: 4, at: 20 },
    ],
    topics: [{ title: "Next porch host?", body: "Who has a porch that fits twenty and neighbors who like music?", replies: ["Mine fits fifteen.", "I'll ask my building."] }],
  },
  {
    slug: "founders-afternoon",
    name: "Founders' Afternoon",
    tagline: "One afternoon a week with people who have done it before.",
    description: "First-time founders bring one question. Mentors bring honesty. Small rooms only.",
    mode: "work",
    interests: ["mentoring", "startups", "networking"],
    owner: "owen",
    city: "Charlotte",
    state: "North Carolina",
    lat: 35.2271,
    lon: -80.8431,
    banner: "aurora",
    size: 9,
    joinPolicy: "request",
    meetups: [
      { title: "Office hours with first-time founders", description: "Twenty minutes each. Bring one question, leave with one next step.", interests: ["mentoring", "startups"], place: "Uptown coworking, Charlotte", address: "N Tryon St, Charlotte", hours: 2, capacity: 5, minGoing: 3, at: 15 },
      { title: "Pitch practice circle", description: "Three-minute pitches, two minutes of notes each.", interests: ["speaking", "startups"], place: "Uptown coworking, Charlotte", address: "N Tryon St, Charlotte", hours: 1.5, capacity: 8, minGoing: 4, at: 17.5 },
    ],
    topics: [{ title: "What made your first hire work?", body: "Share one thing you'd repeat.", replies: ["Paid trial project first.", "Hiring someone who'd done it before, not someone who'd read about it."] }],
  },
  {
    slug: "detroit-neighborhood-tables",
    name: "Detroit Neighborhood Tables",
    tagline: "Potlucks and community kitchen shifts. Dietary list first.",
    description: "We post the dietary list before anyone cooks. Everyone brings one dish or one hour.",
    mode: "social",
    interests: ["cooking", "food", "volunteering"],
    owner: "ruth",
    city: "Detroit",
    state: "Michigan",
    lat: 42.3314,
    lon: -83.0458,
    banner: "ember",
    size: 15,
    joinPolicy: "open",
    meetups: [
      { title: "Neighborhood potluck", description: "Long table in the community garden. Dietary list in the chat.", interests: ["food", "cooking"], place: "Community garden in Corktown, Detroit", address: "Corktown, Detroit", hours: 3, capacity: 20, minGoing: 8, at: 17 },
      { title: "Community kitchen volunteer shift", description: "Prep and serve lunch. Closed-toe shoes.", interests: ["volunteering", "cooking"], place: "Community kitchen in Midtown, Detroit", address: "Woodward Ave, Detroit", hours: 3, capacity: 10, minGoing: 5, at: 10 },
    ],
    topics: [{ title: "Dietary list for Saturday", body: "Reply with allergies and preferences.", replies: ["Vegetarian here.", "Tree-nut allergy."] }],
  },
  {
    slug: "forecasters-league",
    name: "The Forecasters League",
    tagline: "People who love calling whether plans will happen, and getting better at it.",
    description:
      "We review our calls, talk about calibration, and try to beat the network forecast. Sessions are online. Every resolved call moves Foresight; positive means you beat the network.",
    mode: "learn",
    interests: ["ai", "study", "trivia"],
    owner: "grace",
    city: null,
    state: null,
    lat: null,
    lon: null,
    banner: "aurora",
    size: 28,
    joinPolicy: "open",
    meetups: [
      { title: "Weekly calibration session", description: "We look at last week's calls and what we missed. Online, cameras optional.", interests: ["study"], place: "Online", address: null, online: true, hours: 1, capacity: 30, minGoing: 5, at: 19.5 },
      { title: "Trivia night: call your confidence", description: "Answer, then say how sure you are. Scored like Foresight.", interests: ["trivia"], place: "Online", address: null, online: true, hours: 1.5, capacity: 30, minGoing: 6, at: 20 },
    ],
    topics: [
      { title: "How do you beat the network?", body: "My best calls are on meetups where I know the host. What's your edge?", replies: ["Weather. The network doesn't look outside.", "I check how many people are already in the chat.", "Small minimums fill late. Don't call them too early."] },
      { title: "Share your worst call", body: "Mine: 95% on a picnic that got rained out.", replies: ["90% on a tournament with a minimum of eight. It had seven."] },
    ],
  },
  {
    slug: "remote-coworking-sprints",
    name: "Remote Coworking Sprints",
    tagline: "Two-hour focus sprints with people who show up.",
    description: "We say one goal at the start and report back at the end. Cameras optional.",
    mode: "work",
    interests: ["coworking", "coding"],
    owner: "dev",
    city: null,
    state: null,
    lat: null,
    lon: null,
    banner: "ocean",
    size: 20,
    joinPolicy: "open",
    meetups: [{ title: "Two-hour focus sprint", description: "One goal each, two 50-minute blocks, short check-in.", interests: ["coworking"], place: "Online", address: null, online: true, hours: 2, capacity: 20, minGoing: 4, at: 9 }],
    topics: [{ title: "Goals for this week", body: "Post your one goal for the next sprint.", replies: ["Ship the onboarding emails.", "Finish chapter three."] }],
  },
  {
    slug: "sunrise-paddle-honolulu",
    name: "Sunrise Paddle Honolulu",
    tagline: "Two guests per sunrise paddle. You need to be able to swim.",
    description: "Launch point is posted the evening before. Off the water by 8.",
    mode: "play",
    interests: ["swimming"],
    owner: "keoni",
    city: "Honolulu",
    state: "Hawaii",
    lat: 21.3069,
    lon: -157.8583,
    banner: "ocean",
    size: 6,
    joinPolicy: "request",
    meetups: [{ title: "Sunrise paddle, off the water by 8", description: "Easy pace inside the reef. Boards provided for two.", interests: ["swimming"], place: "Ala Moana launch, Honolulu", address: "Ala Moana Beach Park, Honolulu", hours: 2, capacity: 4, minGoing: 3, at: 6.5 }],
    topics: [{ title: "Sunscreen that doesn't wreck the reef", body: "Recommendations welcome.", replies: ["Mineral, zinc-based."] }],
  },
];

const BOARD: Array<{ by: string; kind: "offer" | "request"; title: string; body: string; mode: GuildMode; interests: string[]; whenText: string; price: string }> = [
  { by: "elias", kind: "offer", title: "Beginner chess lessons, Saturday mornings", body: "One hour, one student at a time, library meeting room.", mode: "learn", interests: ["chess"], whenText: "Saturdays 10:00", price: "Free" },
  { by: "nico", kind: "offer", title: "Fill-in bass for your practice", body: "I can read charts and I bring my own amp.", mode: "play", interests: ["music"], whenText: "Weeknights", price: "Free" },
  { by: "helen", kind: "request", title: "Study partner for statistics", body: "Evenings after 7, reading or problem sets.", mode: "learn", interests: ["study"], whenText: "Weeknights after 7", price: "" },
  { by: "marcus", kind: "request", title: "Pacer for a 10k evening run", body: "Aiming for 50 minutes. Looking for someone steady.", mode: "play", interests: ["running"], whenText: "Tue or Thu 18:30", price: "" },
  { by: "priya", kind: "offer", title: "Whiteboard session for your prototype", body: "Bring your thing; I'll help you find what to cut.", mode: "build", interests: ["design", "hardware"], whenText: "Wednesday afternoons", price: "Free" },
  { by: "owen", kind: "offer", title: "One hour of founder mentoring", body: "Hiring, first customers, or fundraising.", mode: "work", interests: ["mentoring", "startups"], whenText: "Fridays", price: "Free" },
  { by: "ruth", kind: "request", title: "Volunteers for Saturday lunch service", body: "Prep starts at 10, serve at 12.", mode: "social", interests: ["volunteering", "cooking"], whenText: "Saturday 10:00", price: "" },
  { by: "lila", kind: "offer", title: "Small reading group: short novels", body: "Four people, a chapter a week.", mode: "learn", interests: ["books"], whenText: "Sunday afternoons", price: "Free" },
  { by: "haruto", kind: "request", title: "Early table-tennis partner", body: "I'll book the court. Intermediate level.", mode: "play", interests: ["racket"], whenText: "Weekdays 7:00", price: "" },
  { by: "dev", kind: "offer", title: "Pair programming on your side project", body: "Two hours, any stack I know (TypeScript, Python, Go).", mode: "build", interests: ["coding"], whenText: "Thursday evenings", price: "Free" },
  { by: "rosa", kind: "offer", title: "Accessible venue check before your meetup", body: "I'll visit and share step counts and lift status.", mode: "social", interests: ["volunteering"], whenText: "Any weekday", price: "Free" },
  { by: "june", kind: "offer", title: "Language exchange host (Spanish, Japanese)", body: "Rotating speakers, small groups.", mode: "learn", interests: ["languages"], whenText: "Saturdays", price: "Free" },
  { by: "bernard", kind: "request", title: "Brass players for a Sunday section", body: "Trumpet and trombone wanted.", mode: "play", interests: ["music"], whenText: "Sundays", price: "" },
  { by: "sofia", kind: "offer", title: "Design critique, five people max", body: "Bring work in progress; leave with three changes.", mode: "build", interests: ["design"], whenText: "Monthly", price: "Free" },
];

const CHAT_LINES = ["First time coming, anything I should know?", "Can't wait for this one.", "Thanks for organizing!", "Bringing a friend if there's room."];
const IN_PERSON_LINES = ["I'm in. Running ten minutes late though.", "Is there parking nearby?", "I'll bring snacks.", "Does anyone want to share a ride?"];
const ONLINE_LINES = ["Joining from my phone, might be on mute.", "Camera on or off?", "I'll join a few minutes in.", "Is the link the same as last time?"];

const chatLinesFor = (online: boolean) => [...CHAT_LINES, ...(online ? ONLINE_LINES : IN_PERSON_LINES)];

function pick<T>(rng: Rng, list: readonly T[]): T {
  return list[Math.floor(rng() * list.length)]!;
}

function shuffle<T>(rng: Rng, list: readonly T[]): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

const clamp = (p: number, low = 0.05, high = 0.95) => Math.min(high, Math.max(low, p));

async function seedMembers(db: DbExecutor) {
  const userRows = FIELD_PROFILES.map((person) => ({ id: showcaseId(person.handle), name: person.name, email: `${person.handle}@showcase.allora-global.invalid`, emailVerified: false, createdAt: JOINED }));
  await db.insert(user).values(userRows).onConflictDoNothing();
  const rng = createRng("allora-global:showcase:members:v1");
  await db
    .insert(profiles)
    .values(
      FIELD_PROFILES.map((person) => ({
        userId: showcaseId(person.handle),
        displayName: person.name,
        handle: person.handle,
        bio: person.bio,
        headline: person.skill,
        avatarKey: person.portrait,
        bannerKey: pick(rng, BANNERS).key,
        interests: interestsFor(person),
        languages: ["English"],
        placeLat: person.lat,
        placeLon: person.lon,
        placeLabel: `${person.city}, ${person.state}`,
        placeCity: person.city,
        placeState: person.state,
        ageConfirmedAt: JOINED,
        onboardedAt: JOINED,
        isShowcase: true,
        xp: Math.round(person.score * 1.15),
        createdAt: new Date(JOINED.getTime() + Math.floor(rng() * 40) * DAY),
        updatedAt: JOINED,
        lastActiveAt: JOINED,
      })),
    )
    .onConflictDoNothing();
  for (const person of FIELD_PROFILES) {
    await db.update(fieldPeople).set({ userId: showcaseId(person.handle) }).where(and(eq(fieldPeople.id, person.id), sql`${fieldPeople.userId} is null`));
    await db
      .update(profiles)
      .set({ displayName: person.name, bio: person.bio, headline: person.skill, avatarKey: person.portrait })
      .where(and(eq(profiles.userId, showcaseId(person.handle)), eq(profiles.isShowcase, true)));
  }
}

function membersFor(spec: GroupSpec, rng: Rng): string[] {
  const chosen = new Set<string>([spec.owner]);
  if (spec.slug === "mission-pickup-hoops") for (const handle of SF_CROWD) chosen.add(handle);
  for (const person of shuffle(rng, FIELD_PROFILES)) {
    if (chosen.size >= spec.size) break;
    if (spec.state === null || person.state === spec.state || rng() < 0.18) chosen.add(person.handle);
  }
  return [...chosen].slice(0, Math.max(spec.size, chosen.size));
}

async function seedGroups(db: DbExecutor, now: Date) {
  const [existing] = await db.select({ value: count() }).from(groups).where(eq(groups.isShowcase, true));
  if (Number(existing?.value ?? 0) > 0) return;
  const rng = createRng("allora-global:showcase:groups:v1");
  for (const [index, spec] of GROUPS.entries()) {
    const id = `showcase-group-${spec.slug}`;
    const members = membersFor(spec, rng);
    const created = new Date(JOINED.getTime() + index * 2 * DAY);
    await db
      .insert(groups)
      .values({
        id,
        slug: spec.slug,
        name: spec.name,
        tagline: spec.tagline,
        description: spec.description,
        mode: spec.mode,
        interests: spec.interests,
        visibility: "public",
        joinPolicy: spec.joinPolicy,
        bannerKey: spec.banner,
        city: spec.city,
        state: spec.state,
        lat: spec.lat,
        lon: spec.lon,
        ownerId: showcaseId(spec.owner),
        memberCount: members.length,
        isShowcase: true,
        createdAt: created,
        updatedAt: now,
      })
      .onConflictDoNothing();
    await db
      .insert(groupMembers)
      .values(members.map((handle, order) => ({ groupId: id, userId: showcaseId(handle), role: handle === spec.owner ? ("owner" as const) : order < 3 ? ("admin" as const) : ("member" as const), status: "active" as const, joinedAt: new Date(created.getTime() + order * HOUR) })))
      .onConflictDoNothing();
    for (const [topicIndex, topic] of spec.topics.entries()) {
      const discussionId = `showcase-topic-${spec.slug}-${topicIndex}`;
      const author = topicIndex === 0 ? spec.owner : pick(rng, members);
      const started = new Date(now.getTime() - (3 + topicIndex * 2 + rng() * 4) * DAY);
      await db
        .insert(discussions)
        .values({ id: discussionId, groupId: id, authorId: showcaseId(author), kind: "discussion", title: topic.title, body: topic.body, replyCount: topic.replies.length, lastActivityAt: new Date(started.getTime() + topic.replies.length * 3 * HOUR), createdAt: started })
        .onConflictDoNothing();
      await db
        .insert(discussionReplies)
        .values(topic.replies.map((body, i) => ({ id: `${discussionId}-r${i}`, discussionId, authorId: showcaseId(pick(rng, members.filter((m) => m !== author))), body, createdAt: new Date(started.getTime() + (i + 1) * 3 * HOUR) })))
        .onConflictDoNothing();
    }
  }
  for (const [index, post] of BOARD.entries()) {
    await db
      .insert(offers)
      .values({
        id: `showcase-offer-${index}`,
        fromUserId: showcaseId(post.by),
        kind: post.kind,
        title: post.title,
        body: post.body,
        mode: post.mode,
        interests: post.interests,
        whenText: post.whenText,
        placeLabel: (() => {
          const person = FIELD_PROFILES.find((p) => p.handle === post.by)!;
          return `${person.city}, ${person.state}`;
        })(),
        city: FIELD_PROFILES.find((p) => p.handle === post.by)?.city ?? null,
        state: FIELD_PROFILES.find((p) => p.handle === post.by)?.state ?? null,
        price: post.price,
        responseCount: Math.floor(rng() * 6),
        createdAt: new Date(now.getTime() - (index * 7 + 2) * HOUR),
      })
      .onConflictDoNothing();
  }
  const handles = FIELD_PROFILES.map((p) => p.handle);
  const pairs: Array<{ followerId: string; followeeId: string; createdAt: Date }> = [];
  for (const person of FIELD_PROFILES) {
    const local = FIELD_PROFILES.filter((other) => other.state === person.state && other.handle !== person.handle).map((other) => other.handle);
    const targets = new Set<string>([...local.slice(0, 4), ...shuffle(rng, handles).slice(0, 3 + Math.floor(rng() * 7))]);
    targets.delete(person.handle);
    for (const target of targets) pairs.push({ followerId: showcaseId(person.handle), followeeId: showcaseId(target), createdAt: new Date(JOINED.getTime() + Math.floor(rng() * 60) * DAY) });
  }
  await db.insert(follows).values(pairs).onConflictDoNothing();
}

function workerSnapshot(rng: Rng, happened: boolean): WorkerForecast[] {
  const lean = happened ? 0.68 : 0.38;
  const raw: Array<[WorkerForecast["key"], string]> = [
    ["momentum", "RSVP momentum"],
    ["track", "Host track record"],
    ["crowd", "Crowd calls"],
    ["base", "Similar plans"],
  ];
  return raw.map(([key, label]) => ({ key, label, probability: clamp(lean + 0.16 * normalDraw(rng)), weight: 0.25 }));
}

async function seedHistory(db: DbExecutor, now: Date) {
  const [existing] = await db
    .select({ value: count() })
    .from(meetups)
    .where(and(eq(meetups.isShowcase, true), isNotNull(meetups.happened)));
  if (Number(existing?.value ?? 0) > 0) return;
  const rng = createRng("allora-global:showcase:history:v1");
  const foresight = new Map<string, number>();
  for (const spec of GROUPS) {
    const groupId = `showcase-group-${spec.slug}`;
    const members = (await db.select({ userId: groupMembers.userId }).from(groupMembers).where(eq(groupMembers.groupId, groupId))).map((row) => row.userId);
    for (let round = 0; round < 3; round += 1) {
      const template = spec.meetups[round % spec.meetups.length]!;
      const happened = rng() < 0.72;
      const startsAt = new Date(now.getTime() - (2 + round * 6 + rng() * 5) * DAY);
      const id = `showcase-past-${spec.slug}-${round}`;
      const host = showcaseId(spec.owner);
      const others = shuffle(rng, members.filter((m) => m !== host));
      const goingCount = Math.min(template.capacity, Math.max(1, happened ? template.minGoing + Math.floor(rng() * 3) : Math.max(1, template.minGoing - 1 - Math.floor(rng() * 2))));
      const going = [host, ...others.slice(0, goingCount - 1)];
      const workers = workerSnapshot(rng, happened);
      const chance = workers.reduce((sum, w) => sum + w.probability, 0) / workers.length;
      await db
        .insert(meetups)
        .values({
          id,
          title: template.title,
          description: template.description,
          mode: spec.mode,
          interests: template.interests,
          hostId: host,
          groupId,
          startsAt,
          endsAt: new Date(startsAt.getTime() + template.hours * HOUR),
          rsvpDeadline: new Date(startsAt.getTime() - 2 * HOUR),
          placeLabel: template.place,
          city: spec.city,
          state: spec.state,
          lat: spec.lat,
          lon: spec.lon,
          address: template.address,
          onlineUrl: template.online ? "https://meet.example.com/allora-global" : null,
          capacity: template.capacity,
          minGoing: template.minGoing,
          status: happened ? "completed" : "not_enough",
          happened,
          resolvedAt: new Date(startsAt.getTime() - 2 * HOUR),
          completedAt: happened ? new Date(startsAt.getTime() + template.hours * HOUR) : null,
          goingCount: going.length,
          chance: happened ? 1 : 0,
          chanceLow: happened ? 1 : 0,
          chanceHigh: happened ? 1 : 0,
          forecast: workers,
          forecastAt: new Date(startsAt.getTime() - 2.5 * HOUR),
          isShowcase: true,
          createdAt: new Date(startsAt.getTime() - 4 * DAY),
          updatedAt: startsAt,
        })
        .onConflictDoNothing();
      await db
        .insert(meetupRsvps)
        .values(going.map((userId) => ({ meetupId: id, userId, status: "going" as const, createdAt: new Date(startsAt.getTime() - 3 * DAY), updatedAt: new Date(startsAt.getTime() - 3 * DAY) })))
        .onConflictDoNothing();
      const callers = others.slice(0, 3 + Math.floor(rng() * 6));
      const rows = callers.map((userId) => {
        const insight = happened ? 0.12 : -0.12;
        const probability = Math.round(clamp(chance + insight + 0.2 * normalDraw(rng), 0.05, 0.95) * 100) / 100;
        const points = callPoints(probability, chance, happened);
        foresight.set(userId, (foresight.get(userId) ?? 0) + points);
        return { id: `${id}-call-${userId}`, meetupId: id, userId, probability, network: chance, points, resolvedAt: new Date(startsAt.getTime() - 2 * HOUR), createdAt: new Date(startsAt.getTime() - 2 * DAY), updatedAt: new Date(startsAt.getTime() - 2 * DAY) };
      });
      if (rows.length > 0) await db.insert(calls).values(rows).onConflictDoNothing();
      await db
        .update(meetups)
        .set({ callCount: rows.length })
        .where(eq(meetups.id, id));
    }
  }
  for (const [userId, points] of foresight) {
    await db
      .update(profiles)
      .set({ foresight: sql`${profiles.foresight} + ${points}` })
      .where(eq(profiles.userId, userId));
  }
}

async function seedBadges(db: DbExecutor) {
  const [existing] = await db
    .select({ value: count() })
    .from(userBadges)
    .where(sql`${userBadges.userId} like 'showcase-%'`);
  if (Number(existing?.value ?? 0) > 0) return;
  const rows: Array<{ userId: string; badge: string; awardedAt: Date }> = [];
  for (const person of FIELD_PROFILES) {
    const userId = showcaseId(person.handle);
    rows.push({ userId, badge: "pioneer", awardedAt: JOINED }, { userId, badge: "first-steps", awardedAt: JOINED }, { userId, badge: "on-the-map", awardedAt: JOINED });
  }
  for (const spec of GROUPS) rows.push({ userId: showcaseId(spec.owner), badge: "founder", awardedAt: JOINED }, { userId: showcaseId(spec.owner), badge: "host", awardedAt: JOINED });
  const callers = await db.select({ userId: calls.userId, positive: sql<number>`count(*) filter (where ${calls.points} > 0)::int` }).from(calls).where(sql`${calls.userId} like 'showcase-%'`).groupBy(calls.userId);
  for (const caller of callers) {
    rows.push({ userId: caller.userId, badge: "first-call", awardedAt: JOINED });
    if (Number(caller.positive) >= 5) rows.push({ userId: caller.userId, badge: "sharp-eye", awardedAt: JOINED });
  }
  const happenedHosts = await db.selectDistinct({ userId: meetups.hostId }).from(meetups).where(and(eq(meetups.isShowcase, true), eq(meetups.happened, true)));
  for (const host of happenedHosts) rows.push({ userId: host.userId, badge: "it-happened", awardedAt: JOINED });
  const popular = await db.select({ userId: follows.followeeId, value: count() }).from(follows).groupBy(follows.followeeId);
  for (const row of popular) if (Number(row.value) >= 10 && row.userId.startsWith("showcase-")) rows.push({ userId: row.userId, badge: "connector", awardedAt: JOINED });
  await db.insert(userBadges).values(rows).onConflictDoNothing();
}

/** Keep a dozen upcoming showcase meetups open, spread over the next week. */
export async function ensureUpcoming(db: DbExecutor, now: Date): Promise<number> {
  const [open] = await db
    .select({ value: count() })
    .from(meetups)
    .where(and(eq(meetups.isShowcase, true), eq(meetups.status, "open"), gt(meetups.rsvpDeadline, new Date(now.getTime() + 30 * 60_000))));
  if (Number(open?.value ?? 0) >= 12) return 0;
  const stamp = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, "0")}${String(now.getUTCDate()).padStart(2, "0")}${String(now.getUTCHours()).padStart(2, "0")}`;
  const rng = createRng(`allora-global:showcase:upcoming:${stamp}`);
  let created = 0;
  for (const spec of shuffle(rng, GROUPS)) {
    const groupId = `showcase-group-${spec.slug}`;
    const template = pick(rng, spec.meetups);
    const id = `showcase-mtg-${stamp}-${spec.slug}`;
    const [taken] = await db.select({ id: meetups.id }).from(meetups).where(eq(meetups.id, id)).limit(1);
    if (taken) continue;
    const members = (await db.select({ userId: groupMembers.userId }).from(groupMembers).where(eq(groupMembers.groupId, groupId))).map((row) => row.userId);
    const host = showcaseId(spec.owner);
    const startsAt = localStart(now, spec.state, Math.floor(rng() * 6), template.at ?? pick(rng, [10, 12, 17.5, 18, 18.5, 19]), template.title);
    const lead = startsAt.getTime() - now.getTime();
    const rsvpDeadline = new Date(startsAt.getTime() - Math.min(2 * HOUR, lead / 2));
    const createdAt = new Date(now.getTime() - (2 + rng() * 30) * HOUR);
    await db.insert(meetups).values({
      id,
      title: template.title,
      description: template.description,
      mode: spec.mode,
      interests: template.interests,
      hostId: host,
      groupId,
      startsAt,
      endsAt: new Date(startsAt.getTime() + template.hours * HOUR),
      rsvpDeadline,
      placeLabel: template.place,
      city: spec.city,
      state: spec.state,
      lat: spec.lat === null ? null : spec.lat + (rng() - 0.5) * 0.02,
      lon: spec.lon === null ? null : spec.lon + (rng() - 0.5) * 0.02,
      address: template.address,
      onlineUrl: template.online ? "https://meet.example.com/allora-global" : null,
      capacity: template.capacity,
      minGoing: template.minGoing,
      isShowcase: true,
      createdAt,
      updatedAt: now,
    });
    const others = shuffle(rng, members.filter((m) => m !== host));
    const goingCount = Math.min(template.capacity - 1, Math.max(0, Math.round(template.minGoing * (0.3 + rng() * 0.75)) - 1));
    const maybeCount = Math.floor(rng() * 4);
    const rsvps = [
      { meetupId: id, userId: host, status: "going" as const, createdAt, updatedAt: createdAt },
      ...others.slice(0, goingCount).map((userId) => ({ meetupId: id, userId, status: "going" as const, createdAt, updatedAt: createdAt })),
      ...others.slice(goingCount, goingCount + maybeCount).map((userId) => ({ meetupId: id, userId, status: "maybe" as const, createdAt, updatedAt: createdAt })),
    ];
    await db.insert(meetupRsvps).values(rsvps).onConflictDoNothing();
    const chatId = `${id}-chat`;
    await db
      .insert(discussions)
      .values({ id: chatId, meetupId: id, groupId, authorId: host, title: template.title, body: template.description, lastActivityAt: now, createdAt })
      .onConflictDoNothing();
    const chatLines = shuffle(rng, chatLinesFor(Boolean(template.online))).slice(0, Math.floor(rng() * 3));
    if (chatLines.length > 0) {
      await db
        .insert(discussionReplies)
        .values(chatLines.map((body, i) => ({ id: `${chatId}-${i}`, discussionId: chatId, authorId: others[i] ?? host, body, createdAt: new Date(createdAt.getTime() + (i + 1) * HOUR) })))
        .onConflictDoNothing();
      await db.update(discussions).set({ replyCount: chatLines.length }).where(eq(discussions.id, chatId));
    }
    await refreshForecast(db, id, now);
    const [fresh] = await db.select({ chance: meetups.chance }).from(meetups).where(eq(meetups.id, id)).limit(1);
    const callers = others.slice(goingCount + maybeCount, goingCount + maybeCount + 2 + Math.floor(rng() * 5));
    if (callers.length > 0 && fresh) {
      await db
        .insert(calls)
        .values(
          callers.map((userId) => ({
            id: `${id}-call-${userId}`,
            meetupId: id,
            userId,
            probability: Math.round(clamp(fresh.chance + 0.2 * normalDraw(rng), 0.05, 0.95) * 100) / 100,
            network: fresh.chance,
            createdAt: now,
            updatedAt: now,
          })),
        )
        .onConflictDoNothing();
      await refreshForecast(db, id, now);
    }
    created += 1;
    if (created >= 14) break;
  }
  return created;
}

export async function seedShowcase(db: DbExecutor, now: Date): Promise<void> {
  await seedMembers(db);
  await seedGroups(db, now);
  await seedHistory(db, now);
  await seedBadges(db);
  await ensureUpcoming(db, now);
  const open = await db
    .select({ id: meetups.id })
    .from(meetups)
    .where(and(eq(meetups.status, "open"), gt(meetups.rsvpDeadline, now)))
    .limit(300);
  for (const { id } of open) await refreshForecast(db, id, now);
}

/** Showcase members RSVP and make calls over time, so forecasts and leaderboards stay alive. */
export async function showcaseActivity(deps: AppDeps): Promise<number> {
  const now = deps.clock.now();
  if (Math.random() < 0.04) await ensureUpcoming(deps.db, now);
  if (Math.random() > 0.3) return 0;
  const open = await deps.db
    .select({ id: meetups.id, hostId: meetups.hostId, groupId: meetups.groupId, chance: meetups.chance, onlineUrl: meetups.onlineUrl })
    .from(meetups)
    .where(and(eq(meetups.isShowcase, true), eq(meetups.status, "open"), gt(meetups.rsvpDeadline, new Date(now.getTime() + 3 * 60_000))))
    .limit(60);
  if (open.length === 0) return 0;
  const target = open[Math.floor(Math.random() * open.length)]!;
  const pool = target.groupId
    ? (await deps.db.select({ userId: groupMembers.userId }).from(groupMembers).where(eq(groupMembers.groupId, target.groupId))).map((row) => row.userId)
    : FIELD_PROFILES.map((p) => showcaseId(p.handle));
  const answered = new Set(
    [
      ...(await deps.db.select({ userId: meetupRsvps.userId }).from(meetupRsvps).where(eq(meetupRsvps.meetupId, target.id))),
      ...(await deps.db.select({ userId: calls.userId }).from(calls).where(eq(calls.meetupId, target.id))),
    ].map((row) => row.userId),
  );
  const candidates = pool.filter((id) => id !== target.hostId && id.startsWith("showcase-") && !answered.has(id));
  if (candidates.length === 0) return 0;
  const who = candidates[Math.floor(Math.random() * candidates.length)]!;
  try {
    if (Math.random() < 0.55) {
      await deps.db.transaction((tx) => rsvp(tx, who, target.id, Math.random() < 0.75 ? "going" : "maybe", now));
    } else {
      const probability = Math.round(clamp(target.chance + 0.22 * (Math.random() + Math.random() - 1)) * 100) / 100;
      await deps.db.transaction((tx) => makeCall(tx, who, target.id, probability, now));
    }
    if (Math.random() < 0.12) {
      const [chat] = await deps.db.select({ id: discussions.id }).from(discussions).where(eq(discussions.meetupId, target.id)).limit(1);
      const lines = chatLinesFor(target.onlineUrl !== null);
      if (chat) await reply(deps.db, who, chat.id, lines[Math.floor(Math.random() * lines.length)]!, now);
    }
  } catch {
    return 0;
  }
  return 1;
}
