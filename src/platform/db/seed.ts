/**
 * Deterministic development data for the pilot territory (research paper §9.3: density-first launch).
 *
 * Catalog rows (territory, zones, venues, roles, templates, formation topic and workers) use stable
 * ids and are inserted only when missing; existing rows are never overwritten. Demo participants are
 * flagged `is_demo`, have no password (they cannot sign in), use reserved `.invalid` emails, and are
 * driven only by the participant simulator. Their intents are created relative to the seed date.
 *
 *   npm run db:seed                 insert anything missing
 *   npm run db:seed:refresh-demo    withdraw active demo intents and create fresh ones from now
 */
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { and, eq, inArray } from "drizzle-orm";
import { ASSETS, parseUnits, type GuildMode, type RiskTier } from "@allora-global/shared/domain";
import { createRng, normalDraw } from "@allora-global/shared/synthesis";
import { config } from "../config";
import { contentHash } from "../crypto";
import { HOUR } from "../clock";
import { createDatabase, type Database } from "./client";
import { resolveDatabaseUrl, stopEmbeddedDatabase } from "./embedded";
import {
  intents,
  participantRoles,
  profiles,
  roles,
  simulatedAccounts,
  templates,
  territories,
  topicWorkers,
  topics,
  user,
  venues,
  zones,
  type AssetTerms,
  type TemplatePolicy,
  type TemplateRole,
} from "./schema";
import { FORECASTERS, INFERERS } from "../../intelligence/workers";
import { FORMATION_TOPIC_KEY } from "../../intelligence/topic";
import { FORMATION_EVIDENCE_RULE } from "../../execution/outcomes";
import { seedField } from "./seedField";
import { seedShowcase } from "../../application/social/showcase";

const TERRITORY_ID = "territory-meridian";
const allo = (v: string) => parseUnits(v, ASSETS.ALLO.decimals).toString();
const usdc = (v: string) => parseUnits(v, ASSETS.USDC_SIM.decimals).toString();

const ZONES: Array<{ code: string; name: string; kind: string; q: number; r: number }> = [
  { code: "LQ", name: "Library Quarter", kind: "campus", q: 0, r: 0 },
  { code: "IY", name: "Innovation Yard", kind: "coworking", q: 1, r: -1 },
  { code: "MS", name: "Market Street", kind: "market", q: 1, r: 0 },
  { code: "RC", name: "Riverside Courts", kind: "sports", q: 0, r: 1 },
  { code: "SR", name: "Studio Row", kind: "studio", q: -1, r: 1 },
  { code: "NL", name: "North Lawn", kind: "campus", q: -1, r: 0 },
  { code: "TH", name: "Transit Hub", kind: "transit", q: 0, r: -1 },
  { code: "ML", name: "Makers' Lane", kind: "studio", q: 2, r: -2 },
  { code: "OM", name: "Old Mill", kind: "community", q: 2, r: -1 },
  { code: "CS", name: "Canal Steps", kind: "coworking", q: 2, r: 0 },
  { code: "SP", name: "Science Park", kind: "campus", q: 1, r: 1 },
  { code: "BE", name: "Botanic Edge", kind: "park", q: 0, r: 2 },
  { code: "HC", name: "Harbor Commons", kind: "dining", q: -1, r: 2 },
  { code: "CQ", name: "Chapel Square", kind: "cafe-district", q: -2, r: 2 },
  { code: "EG", name: "East Gate", kind: "residential", q: -2, r: 1 },
  { code: "LA", name: "Lantern Alley", kind: "cafe-district", q: -2, r: 0 },
  { code: "FD", name: "Foundry Docks", kind: "industrial", q: -1, r: -1 },
  { code: "WF", name: "West Fields", kind: "sports", q: 0, r: -2 },
  { code: "OH", name: "Observatory Hill", kind: "park", q: 1, r: -2 },
];

const VENUES: Array<{ slug: string; zone: string; name: string; kind: string; capacity: number; riskTier: RiskTier; accessibility: string; meetingPoint: string }> = [
  { slug: "innovation-yard-room-b", zone: "IY", name: "Innovation Yard Room B", kind: "coworking", capacity: 8, riskTier: "moderate", accessibility: "Step-free, lift", meetingPoint: "Innovation Yard, Unit 4B, second floor; ask for Room B at reception." },
  { slug: "canal-steps-loft", zone: "CS", name: "Canal Steps Coworking Loft", kind: "coworking", capacity: 10, riskTier: "moderate", accessibility: "Lift, quiet room", meetingPoint: "Canal Steps 12, top floor loft; buzzer 'Loft'." },
  { slug: "riverside-courts", zone: "RC", name: "Riverside Five-a-side Courts", kind: "sports", capacity: 14, riskTier: "low", accessibility: "Changing rooms, step-free", meetingPoint: "Riverside Courts, pitch 2 gate by the boathouse." },
  { slug: "west-fields-pitch-3", zone: "WF", name: "West Fields Pitch 3", kind: "sports", capacity: 16, riskTier: "low", accessibility: "Grass pitch, portable toilets", meetingPoint: "West Fields, Pitch 3 next to the floodlight tower." },
  { slug: "lantern-cafe", zone: "LA", name: "Lantern Café back room", kind: "cafe", capacity: 8, riskTier: "low", accessibility: "One small step at entrance", meetingPoint: "Lantern Café, back room behind the counter." },
  { slug: "old-mill-community-room", zone: "OM", name: "Old Mill Community Room", kind: "community", capacity: 12, riskTier: "low", accessibility: "Step-free, hearing loop", meetingPoint: "Old Mill, ground floor community room (door C)." },
  { slug: "library-seminar-2", zone: "LQ", name: "Library Seminar Room 2", kind: "learning", capacity: 14, riskTier: "low", accessibility: "Step-free, hearing loop", meetingPoint: "Main Library, level 1, Seminar Room 2." },
  { slug: "science-park-pod", zone: "SP", name: "Science Park Lecture Pod", kind: "learning", capacity: 10, riskTier: "low", accessibility: "Step-free", meetingPoint: "Science Park building C, lecture pod 3." },
  { slug: "food-hall-table-12", zone: "MS", name: "Market Street Food Hall", kind: "dining", capacity: 8, riskTier: "low", accessibility: "Step-free, shared seating", meetingPoint: "Market Street Food Hall, long table 12 under the clock." },
  { slug: "harbor-bistro", zone: "HC", name: "Harbor Commons Bistro", kind: "dining", capacity: 10, riskTier: "low", accessibility: "Step-free", meetingPoint: "Harbor Commons Bistro, reserved corner by the window." },
  { slug: "botanic-gate", zone: "BE", name: "Botanic Edge Gardens", kind: "park", capacity: 20, riskTier: "low", accessibility: "Paved main path", meetingPoint: "Botanic Edge, east gate beside the glasshouse." },
  { slug: "observatory-lookout", zone: "OH", name: "Observatory Hill Lookout", kind: "park", capacity: 20, riskTier: "low", accessibility: "Steep path, benches", meetingPoint: "Observatory Hill, lookout platform at the summit." },
  { slug: "market-stalls", zone: "MS", name: "Market Street Saturday Stalls", kind: "market", capacity: 12, riskTier: "moderate", accessibility: "Street level", meetingPoint: "Market Street, stall row D (north end)." },
  { slug: "studio-row-print", zone: "SR", name: "Studio Row Print Shop", kind: "studio", capacity: 6, riskTier: "low", accessibility: "Step-free", meetingPoint: "Studio Row 7, print shop rear studio." },
  { slug: "makers-lane-workshop", zone: "ML", name: "Makers' Lane Workshop", kind: "studio", capacity: 8, riskTier: "moderate", accessibility: "Workshop induction required", meetingPoint: "Makers' Lane 3, workshop entrance on the side alley." },
  { slug: "chapel-square-cafe", zone: "CQ", name: "Chapel Square Café", kind: "cafe", capacity: 10, riskTier: "low", accessibility: "Step-free", meetingPoint: "Chapel Square Café, upstairs room." },
];

const ROLES: Array<{ slug: string; name: string; description: string; modes: GuildMode[]; credentialRequired?: boolean }> = [
  { slug: "developer", name: "Developer", description: "Builds software or hardware prototypes", modes: ["work", "build"] },
  { slug: "designer", name: "Designer", description: "Product, visual or interaction design", modes: ["work", "build"] },
  { slug: "product", name: "Product lead", description: "Scopes goals and keeps a sprint on track", modes: ["work"] },
  { slug: "facilitator", name: "Facilitator", description: "Runs sessions and keeps participation balanced", modes: ["work", "learn", "social"] },
  { slug: "mentor", name: "Mentor", description: "Teaches a skill to a small group", modes: ["learn"] },
  { slug: "learner", name: "Learner", description: "Joins to learn or practise a skill", modes: ["learn"] },
  { slug: "player", name: "Player", description: "Plays in a match or game", modes: ["play"] },
  { slug: "goalkeeper", name: "Goalkeeper", description: "Keeps goal in five-a-side", modes: ["play"] },
  { slug: "referee", name: "Referee", description: "Officiates a match (verified credential)", modes: ["play"], credentialRequired: true },
  { slug: "host", name: "Host", description: "Welcomes people and anchors the gathering", modes: ["social", "play", "learn"] },
  { slug: "cook", name: "Cook", description: "Prepares food for a pop-up or gathering", modes: ["build", "social"] },
  { slug: "photographer", name: "Photographer", description: "Takes photos on walks, events or productions", modes: ["social", "build"] },
  { slug: "musician", name: "Musician", description: "Performs at pop-ups and gatherings", modes: ["build", "social"] },
  { slug: "writer", name: "Writer", description: "Writes or edits for publications", modes: ["build", "learn"] },
  { slug: "organizer", name: "Organizer", description: "Coordinates logistics for a production", modes: ["build", "social"] },
  { slug: "translator", name: "Fluent speaker", description: "Leads conversation in a language you speak fluently", modes: ["learn", "social"] },
  { slug: "participant", name: "Participant", description: "Joins a social gathering", modes: ["social"] },
];

interface TemplateSeed {
  slug: string;
  mode: GuildMode;
  title: string;
  summary: string;
  roles: TemplateRole[];
  minSize: number;
  maxSize: number;
  durationMinutes: number;
  riskTier: RiskTier;
  venueKinds: string[];
  assetTerms: AssetTerms;
  policy: TemplatePolicy;
  evidenceRule: string;
  outcomeSpec: string;
  disputeWindowMinutes: number;
}

const basePolicy = (overrides: Partial<TemplatePolicy>): TemplatePolicy => ({
  gain: 5,
  loss: 1.5,
  riskAversion: 0.25,
  cvarAlpha: 0.9,
  minProbability: 0.4,
  maxCiWidth: 0.4,
  exploreEpsilon: 0.1,
  activationThreshold: 0.2,
  ...overrides,
});

const FORMATION_OUTCOME = "All mandatory roles reach their minimum signed commitments before the commitment deadline.";

const TEMPLATES: TemplateSeed[] = [
  {
    slug: "prototype-sprint",
    mode: "work",
    title: "Prototype sprint",
    summary: "A sponsored three-to-five person build sprint with a demoable milestone.",
    roles: [
      { slug: "developer", min: 2, max: 3, mandatory: true },
      { slug: "designer", min: 1, max: 1, mandatory: true },
      { slug: "product", min: 0, max: 1, mandatory: false },
    ],
    minSize: 3,
    maxSize: 5,
    durationMinutes: 360,
    riskTier: "moderate",
    venueKinds: ["coworking"],
    assetTerms: { costShare: null, bond: null, sponsorPool: { asset: "ALLO", amount: allo("30"), split: { developer: 0.6, designer: 0.3, product: 0.1 } }, inferenceFee: { asset: "ALLO", amount: allo("0.5") } },
    policy: basePolicy({ gain: 8, loss: 3, riskAversion: 0.3, minProbability: 0.4, maxCiWidth: 0.35 }),
    evidenceRule: "Proposer attests attendance and the demoed milestone; payouts follow the sponsor split.",
    outcomeSpec: FORMATION_OUTCOME,
    disputeWindowMinutes: 1440,
  },
  {
    slug: "pickup-football",
    mode: "play",
    title: "Five-a-side pickup match",
    summary: "Two teams of five on a booked court; venue cost shared, small refundable bond.",
    roles: [
      { slug: "player", min: 8, max: 10, mandatory: true },
      { slug: "goalkeeper", min: 2, max: 2, mandatory: true },
      { slug: "referee", min: 0, max: 1, mandatory: false },
    ],
    minSize: 10,
    maxSize: 13,
    durationMinutes: 90,
    riskTier: "low",
    venueKinds: ["sports"],
    assetTerms: { costShare: { asset: "USDC_SIM", amount: usdc("4"), payee: "venue" }, bond: { asset: "USDC_SIM", amount: usdc("2"), cap: usdc("5"), waivable: true }, sponsorPool: null, inferenceFee: { asset: "ALLO", amount: allo("0.2") } },
    policy: basePolicy({ gain: 5, loss: 1.5, riskAversion: 0.2, minProbability: 0.45 }),
    evidenceRule: "Venue check-in attested by the proposer; bonds return to attendees.",
    outcomeSpec: FORMATION_OUTCOME,
    disputeWindowMinutes: 120,
  },
  {
    slug: "tabletop-night",
    mode: "play",
    title: "Tabletop game night",
    summary: "A small host-led board game evening at a café or community room.",
    roles: [
      { slug: "host", min: 1, max: 1, mandatory: true },
      { slug: "player", min: 3, max: 5, mandatory: true },
    ],
    minSize: 4,
    maxSize: 6,
    durationMinutes: 180,
    riskTier: "low",
    venueKinds: ["cafe", "community"],
    assetTerms: { costShare: null, bond: null, sponsorPool: null, inferenceFee: { asset: "ALLO", amount: allo("0.1") } },
    policy: basePolicy({ gain: 3, loss: 1, riskAversion: 0.2, minProbability: 0.4, maxCiWidth: 0.45, exploreEpsilon: 0.15, activationThreshold: 0.15 }),
    evidenceRule: "Host attests attendance.",
    outcomeSpec: FORMATION_OUTCOME,
    disputeWindowMinutes: 60,
  },
  {
    slug: "mentor-workshop",
    mode: "learn",
    title: "Mentor-led workshop",
    summary: "A small workshop where a mentor teaches a practical skill; tuition goes to the mentor.",
    roles: [
      { slug: "mentor", min: 1, max: 1, mandatory: true },
      { slug: "learner", min: 3, max: 8, mandatory: true },
    ],
    minSize: 4,
    maxSize: 9,
    durationMinutes: 120,
    riskTier: "low",
    venueKinds: ["learning", "coworking"],
    assetTerms: { costShare: { asset: "USDC_SIM", amount: usdc("6"), payee: "mentor" }, bond: null, sponsorPool: null, inferenceFee: { asset: "ALLO", amount: allo("0.2") } },
    policy: basePolicy({ gain: 6, loss: 2, riskAversion: 0.25 }),
    evidenceRule: "Mentor and proposer attest completion; tuition settles to the mentor.",
    outcomeSpec: FORMATION_OUTCOME,
    disputeWindowMinutes: 240,
  },
  {
    slug: "language-exchange",
    mode: "learn",
    title: "Language exchange circle",
    summary: "Conversation practice led by fluent speakers, free to join.",
    roles: [
      { slug: "translator", min: 1, max: 2, mandatory: true },
      { slug: "learner", min: 2, max: 6, mandatory: true },
    ],
    minSize: 3,
    maxSize: 8,
    durationMinutes: 90,
    riskTier: "low",
    venueKinds: ["cafe", "learning"],
    assetTerms: { costShare: null, bond: null, sponsorPool: null, inferenceFee: { asset: "ALLO", amount: allo("0.1") } },
    policy: basePolicy({ gain: 3, loss: 1, minProbability: 0.35, maxCiWidth: 0.45 }),
    evidenceRule: "Proposer attests attendance.",
    outcomeSpec: FORMATION_OUTCOME,
    disputeWindowMinutes: 60,
  },
  {
    slug: "newcomer-dinner",
    mode: "social",
    title: "Newcomer dinner",
    summary: "A hosted small-group dinner in a public venue; everyone pays their own bill.",
    roles: [
      { slug: "host", min: 1, max: 1, mandatory: true },
      { slug: "participant", min: 3, max: 6, mandatory: true },
    ],
    minSize: 4,
    maxSize: 7,
    durationMinutes: 120,
    riskTier: "low",
    venueKinds: ["dining"],
    assetTerms: { costShare: null, bond: null, sponsorPool: null, inferenceFee: { asset: "ALLO", amount: allo("0.1") } },
    policy: basePolicy({ gain: 4, loss: 1, minProbability: 0.35, maxCiWidth: 0.45, exploreEpsilon: 0.15, activationThreshold: 0.15 }),
    evidenceRule: "Host attests attendance; mutual reconnection is a separate topic.",
    outcomeSpec: FORMATION_OUTCOME,
    disputeWindowMinutes: 60,
  },
  {
    slug: "photo-walk",
    mode: "social",
    title: "Photo walk",
    summary: "A relaxed walk through parks or markets with fellow photographers.",
    roles: [
      { slug: "photographer", min: 3, max: 8, mandatory: true },
      { slug: "host", min: 0, max: 1, mandatory: false },
    ],
    minSize: 3,
    maxSize: 9,
    durationMinutes: 120,
    riskTier: "low",
    venueKinds: ["park", "market"],
    assetTerms: { costShare: null, bond: null, sponsorPool: null, inferenceFee: { asset: "ALLO", amount: allo("0.1") } },
    policy: basePolicy({ gain: 3, loss: 0.8, minProbability: 0.35, maxCiWidth: 0.45 }),
    evidenceRule: "Proposer attests attendance.",
    outcomeSpec: FORMATION_OUTCOME,
    disputeWindowMinutes: 60,
  },
  {
    slug: "weekend-popup",
    mode: "build",
    title: "Weekend pop-up",
    summary: "A sponsored pop-up with music and food; contributors share the sponsor pool.",
    roles: [
      { slug: "organizer", min: 1, max: 1, mandatory: true },
      { slug: "musician", min: 1, max: 2, mandatory: true },
      { slug: "cook", min: 1, max: 2, mandatory: true },
      { slug: "photographer", min: 0, max: 1, mandatory: false },
    ],
    minSize: 3,
    maxSize: 6,
    durationMinutes: 300,
    riskTier: "moderate",
    venueKinds: ["market", "studio"],
    assetTerms: { costShare: null, bond: { asset: "ALLO", amount: allo("1"), cap: allo("2"), waivable: true }, sponsorPool: { asset: "ALLO", amount: allo("20"), split: { organizer: 0.3, musician: 0.35, cook: 0.35 } }, inferenceFee: { asset: "ALLO", amount: allo("0.4") } },
    policy: basePolicy({ gain: 7, loss: 2.5, riskAversion: 0.3 }),
    evidenceRule: "Organizer attests delivery and attendance; pool splits by role among attendees.",
    outcomeSpec: FORMATION_OUTCOME,
    disputeWindowMinutes: 1440,
  },
  {
    slug: "zine-sprint",
    mode: "build",
    title: "Zine production sprint",
    summary: "Writers, a designer and a photographer produce a small publication in an afternoon.",
    roles: [
      { slug: "writer", min: 2, max: 3, mandatory: true },
      { slug: "designer", min: 1, max: 1, mandatory: true },
      { slug: "photographer", min: 0, max: 1, mandatory: false },
    ],
    minSize: 3,
    maxSize: 5,
    durationMinutes: 240,
    riskTier: "low",
    venueKinds: ["studio", "learning"],
    assetTerms: { costShare: null, bond: null, sponsorPool: null, inferenceFee: { asset: "ALLO", amount: allo("0.2") } },
    policy: basePolicy({ gain: 4, loss: 1.2 }),
    evidenceRule: "Proposer attests the delivered draft and attendance.",
    outcomeSpec: FORMATION_OUTCOME,
    disputeWindowMinutes: 120,
  },
];

/** Demo participants: [handle, display name, home zone, roles]. The first role's mode is their primary mode. */
const DEMO_PEOPLE: Array<[string, string, string, string[]]> = [
  ["amara_o", "Amara O.", "LQ", ["player", "host", "participant"]],
  ["jonas_k", "Jonas K.", "RC", ["player", "goalkeeper"]],
  ["li_wei", "Li W.", "IY", ["developer", "learner"]],
  ["sofia_r", "Sofia R.", "MS", ["participant", "photographer", "player"]],
  ["mateo_g", "Mateo G.", "RC", ["player", "cook"]],
  ["priya_n", "Priya N.", "IY", ["designer", "writer"]],
  ["kwame_a", "Kwame A.", "WF", ["goalkeeper", "player"]],
  ["elena_v", "Elena V.", "LQ", ["mentor", "translator"]],
  ["noah_b", "Noah B.", "CS", ["developer", "player"]],
  ["yuki_t", "Yuki T.", "SR", ["photographer", "designer"]],
  ["omar_h", "Omar H.", "RC", ["player", "participant"]],
  ["freya_l", "Freya L.", "LQ", ["learner", "player"]],
  ["diego_m", "Diego M.", "MS", ["musician", "player"]],
  ["aisha_s", "Aisha S.", "SP", ["mentor", "facilitator"]],
  ["lukas_w", "Lukas W.", "IY", ["developer", "product"]],
  ["mei_c", "Mei C.", "HC", ["host", "translator", "participant"]],
  ["tomas_p", "Tomás P.", "WF", ["player", "referee"]],
  ["zara_i", "Zara I.", "LA", ["participant", "learner"]],
  ["ravi_d", "Ravi D.", "CS", ["product", "developer"]],
  ["clara_j", "Clara J.", "SR", ["writer", "photographer"]],
  ["ibrahim_f", "Ibrahim F.", "TH", ["player", "learner"]],
  ["hana_y", "Hana Y.", "LQ", ["learner", "translator"]],
  ["felix_n", "Felix N.", "RC", ["goalkeeper", "player"]],
  ["lucia_e", "Lucía E.", "CQ", ["host", "cook", "participant"]],
  ["sami_q", "Sami Q.", "MS", ["cook", "organizer"]],
  ["nadia_z", "Nadia Z.", "BE", ["photographer", "participant"]],
  ["arjun_r", "Arjun R.", "SP", ["learner", "developer"]],
  ["ines_b", "Inês B.", "SR", ["designer", "photographer"]],
  ["oscar_t", "Oscar T.", "RC", ["player", "host"]],
  ["leila_m", "Leila M.", "OM", ["organizer", "musician", "host"]],
  ["ben_c", "Ben C.", "NL", ["player", "learner"]],
  ["maya_k", "Maya K.", "LA", ["translator", "participant"]],
  ["theo_d", "Théo D.", "ML", ["musician", "writer"]],
  ["chiara_s", "Chiara S.", "HC", ["participant", "cook"]],
  ["emeka_u", "Emeka U.", "WF", ["player", "photographer"]],
  ["ana_p", "Ana P.", "NL", ["writer", "learner"]],
];

const ROLE_MODE = new Map(ROLES.map((r) => [r.slug, r.modes[0] as GuildMode]));
const BUDGET_BY_MODE: Partial<Record<GuildMode, string>> = { play: "12", learn: "15", social: "10" };

function utcDayStamp(d: Date): string {
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}

async function seedCatalog(db: Database): Promise<void> {
  await db
    .insert(territories)
    .values({
      id: TERRITORY_ID,
      slug: "meridian",
      name: "Meridian Campus District",
      description: "Demo pilot territory: a walkable university and coworking district with recurring venues (research paper §9.3). Not a real place.",
      cellSizeKm: 0.6,
      isDemo: true,
    })
    .onConflictDoNothing();
  await db
    .insert(zones)
    .values(ZONES.map((z) => ({ id: `zone-${z.code.toLowerCase()}`, territoryId: TERRITORY_ID, code: z.code, name: z.name, kind: z.kind, q: z.q, r: z.r })))
    .onConflictDoNothing();
  await db
    .insert(venues)
    .values(
      VENUES.map((v) => ({
        id: `venue-${v.slug}`,
        territoryId: TERRITORY_ID,
        zoneId: `zone-${v.zone.toLowerCase()}`,
        name: v.name,
        kind: v.kind,
        capacity: v.capacity,
        riskTier: v.riskTier,
        isPublic: true,
        accessibility: v.accessibility,
        meetingPoint: v.meetingPoint,
      })),
    )
    .onConflictDoNothing();
  await db
    .insert(roles)
    .values(ROLES.map((r) => ({ slug: r.slug, name: r.name, description: r.description, modes: r.modes, credentialRequired: r.credentialRequired ?? false })))
    .onConflictDoNothing();
  await db
    .insert(templates)
    .values(
      TEMPLATES.map((t) => ({
        id: `tpl-${t.slug}-v1`,
        version: 1,
        status: "active" as const,
        contentHash: contentHash({ ...t, version: 1 }),
        ...t,
      })),
    )
    .onConflictDoNothing();

  const topicSpec = {
    key: FORMATION_TOPIC_KEY,
    version: 1,
    name: "Formation quorum (Meridian pilot)",
    target: "Probability that a scheduled, eligible guild reaches its mandatory-role commitment quorum by the commitment deadline",
    unit: "Probability in [0, 1]",
    loss: "Brier score; log loss reported as a safety diagnostic",
    truthLagRule: "Commitment deadline plus the template's dispute window",
    contextSchema: [
      "template, mode, risk tier",
      "weekday and start hour (UTC), lead time",
      "coarse zone and its density quartile, venue kind",
      "role coverage, slack per role, group size",
      "reciprocal and directional acceptance estimates",
      "cost share relative to stated budgets, bond, sponsorship",
      "template, host and participant commitment history",
      "backup local liquidity",
    ],
    prohibitedInputs: ["Raw messages and free-text notes", "Exact pre-acceptance location", "Inferred protected traits"],
    evidenceRule: FORMATION_EVIDENCE_RULE,
    decisionUse: "Exposure, vault activation threshold, and exploration with logged propensity",
    params: { pNorm: 3, cNorm: 0.75, epsilon: 0.01, alphaRegret: 0.1, kappa: 100, omega: 0.1 },
  };
  const topicId = "topic-formation-quorum-v1";
  await db
    .insert(topics)
    .values({ id: topicId, ...topicSpec, contentHash: contentHash(topicSpec) })
    .onConflictDoNothing();
  await db
    .insert(topicWorkers)
    .values([
      ...INFERERS.map((w) => ({
        id: `worker-${w.key}`,
        topicId,
        key: w.key,
        name: w.name,
        kind: "inferer" as const,
        specialization: w.specialization,
        description: w.description,
        modelVersion: w.modelVersion,
        params: w.initialParams,
      })),
      ...FORECASTERS.map((w) => ({
        id: `worker-${w.key}`,
        topicId,
        key: w.key,
        name: w.name,
        kind: "forecaster" as const,
        specialization: w.specialization,
        description: w.description,
        modelVersion: w.modelVersion,
        params: w.initialParams,
      })),
    ])
    .onConflictDoNothing();
}

async function seedDemoPeople(db: Database): Promise<string[]> {
  const rng = createRng("allora-global:seed:demo-people:v1");
  const hourBands: Array<[number, number]> = [
    [9, 15],
    [12, 19],
    [16, 23],
  ];
  const ids: string[] = [];
  for (const [handle, name, zone, roleSlugs] of DEMO_PEOPLE) {
    const id = `demo-${handle}`;
    ids.push(id);
    const traits = {
      acceptanceBias: Math.round((0.3 + 0.5 * normalDraw(rng)) * 100) / 100,
      costSensitivity: Math.round((0.3 + 1.7 * rng()) * 100) / 100,
      reliability: Math.round((0.7 + 0.28 * rng()) * 100) / 100,
      preferredHours: hourBands[Math.floor(rng() * hourBands.length)]!,
    };
    await db
      .insert(user)
      .values({ id, name, email: `${handle}@demo.allora-global.invalid`, emailVerified: false })
      .onConflictDoNothing();
    await db
      .insert(profiles)
      .values({
        userId: id,
        displayName: name,
        handle,
        bio: "Demo participant. Responses are generated by the participant simulator.",
        homeZoneId: `zone-${zone.toLowerCase()}`,
        travelRadiusKm: Math.round((2 + 3 * rng()) * 10) / 10,
        maxRiskTier: rng() < 0.6 ? "moderate" : "low",
        ageConfirmedAt: new Date("2026-01-01T00:00:00Z"),
        onboardedAt: new Date("2026-01-01T00:00:00Z"),
        isDemo: true,
        demoTraits: traits,
      })
      .onConflictDoNothing();
    await db
      .insert(participantRoles)
      .values(roleSlugs.map((roleSlug) => ({ userId: id, roleSlug, attestation: roleSlug === "referee" ? ("verified" as const) : ("self" as const) })))
      .onConflictDoNothing();
    await db
      .insert(simulatedAccounts)
      .values([
        { userId: id, asset: "ALLO" as const, balance: allo("200") },
        { userId: id, asset: "USDC_SIM" as const, balance: usdc("500") },
      ])
      .onConflictDoNothing();
  }
  return ids;
}

/** Each demo participant gets a broad availability intent in their primary mode and, for some, a second-mode evening. */
async function seedDemoIntents(db: Database, now: Date, refresh: boolean): Promise<number> {
  const demoIds = DEMO_PEOPLE.map(([handle]) => `demo-${handle}`);
  if (refresh) {
    await db
      .update(intents)
      .set({ status: "withdrawn", updatedAt: now })
      .where(and(inArray(intents.userId, demoIds), eq(intents.status, "active")));
  }
  const stamp = refresh ? `${utcDayStamp(now)}-${now.getUTCHours()}${now.getUTCMinutes()}` : utcDayStamp(now);
  const rng = createRng(`allora-global:seed:demo-intents:${stamp}`);
  const rows: Array<typeof intents.$inferInsert> = [];
  for (const [handle, , zone, roleSlugs] of DEMO_PEOPLE) {
    const userId = `demo-${handle}`;
    const primary = ROLE_MODE.get(roleSlugs[0]!) ?? "social";
    const forMode = (mode: GuildMode) => roleSlugs.filter((r) => ROLES.find((x) => x.slug === r)?.modes.includes(mode));
    const budgetFor = (mode: GuildMode) => (BUDGET_BY_MODE[mode] ? { budgetAsset: "USDC_SIM" as const, budgetAmount: usdc(BUDGET_BY_MODE[mode]!) } : { budgetAsset: null, budgetAmount: null });
    rows.push({
      id: `demo-intent-${handle}-a-${stamp}`,
      userId,
      territoryId: TERRITORY_ID,
      mode: primary,
      rolesOffered: forMode(primary),
      templateInterests: [],
      windowStart: new Date(now.getTime() - HOUR),
      windowEnd: new Date(now.getTime() + 72 * HOUR),
      zoneId: `zone-${zone.toLowerCase()}`,
      radiusKm: Math.round((2.5 + 2.5 * rng()) * 10) / 10,
      ...budgetFor(primary),
      note: "Demo availability (simulated participant)",
      parsedBy: "manual",
      status: "active",
      expiresAt: new Date(now.getTime() + 72 * HOUR),
    });
    const secondaryRole = roleSlugs.find((r) => ROLE_MODE.get(r) !== primary);
    if (secondaryRole && rng() < 0.6) {
      const mode = ROLE_MODE.get(secondaryRole) as GuildMode;
      const day = 1 + Math.floor(rng() * 5);
      const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + day, 16 + Math.floor(rng() * 3)));
      rows.push({
        id: `demo-intent-${handle}-b-${stamp}`,
        userId,
        territoryId: TERRITORY_ID,
        mode,
        rolesOffered: forMode(mode),
        templateInterests: [],
        windowStart: start,
        windowEnd: new Date(start.getTime() + 6 * HOUR),
        zoneId: `zone-${zone.toLowerCase()}`,
        radiusKm: Math.round((2 + 3 * rng()) * 10) / 10,
        ...budgetFor(mode),
        note: "Demo availability (simulated participant)",
        parsedBy: "manual",
        status: "active",
        expiresAt: new Date(start.getTime() + 6 * HOUR),
      });
    }
  }
  const inserted = await db.insert(intents).values(rows).onConflictDoNothing().returning({ id: intents.id });
  return inserted.length;
}

export async function seed(db: Database, options: { now?: Date; refreshDemo?: boolean } = {}): Promise<{ intents: number }> {
  const now = options.now ?? new Date();
  await seedCatalog(db);
  await seedDemoPeople(db);
  await seedField(db, now);
  await seedShowcase(db, now);
  const active = await db
    .select({ id: intents.id })
    .from(intents)
    .where(and(inArray(intents.userId, DEMO_PEOPLE.map(([h]) => `demo-${h}`)), eq(intents.status, "active")));
  const shouldCreate = options.refreshDemo || active.length === 0;
  return { intents: shouldCreate ? await seedDemoIntents(db, now, Boolean(options.refreshDemo)) : 0 };
}

const isEntrypoint = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  const configured = process.env.SEED_DATABASE_URL ?? config().DATABASE_URL;
  const url = await resolveDatabaseUrl(configured);
  const handle = createDatabase(url, 2);
  seed(handle.db, { refreshDemo: process.argv.includes("--refresh-demo") })
    .then((result) => {
      console.log(`Seed complete (demo intents created: ${result.intents})`);
    })
    .catch((error: unknown) => {
      console.error("Seed failed:", error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await handle.close();
      await stopEmbeddedDatabase();
    });
}
