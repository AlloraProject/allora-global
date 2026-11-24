/**
 * Deterministic starting data.
 *
 * Catalog rows (roles, templates, formation topic and workers) use stable ids and are inserted only
 * when missing; existing rows are never overwritten. Practice partners are flagged `is_demo`, have
 * no password (they cannot sign in), use reserved `.invalid` emails, and are driven only by the
 * participant simulator. They have no address: matching places them near whoever is asking, so a
 * new member anywhere has someone to practise with. Their asks are created relative to the seed date.
 *
 *   npm run db:seed                 insert anything missing
 *   npm run db:seed:refresh-demo    withdraw active demo intents and create fresh ones from now
 */
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { and, eq, gt, inArray, lt } from "drizzle-orm";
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
  topicWorkers,
  topics,
  user,
  type AssetTerms,
  type TemplatePolicy,
  type TemplateRole,
} from "./schema";
import { FORECASTERS, INFERERS } from "../../intelligence/workers";
import { FORMATION_TOPIC_KEY } from "../../intelligence/topic";
import { FORMATION_EVIDENCE_RULE } from "../../execution/outcomes";
import { seedField } from "./seedField";
import { seedShowcase } from "../../application/social/showcase";

const allo = (v: string) => parseUnits(v, ASSETS.ALLO.decimals).toString();
const usdc = (v: string) => parseUnits(v, ASSETS.USDC_SIM.decimals).toString();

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

/** Practice partners: [handle, display name, roles]. The first role's mode is their primary mode. */
const DEMO_PEOPLE: Array<[string, string, string[]]> = [
  ["amara_o", "Amara O.", ["player", "host", "participant"]],
  ["jonas_k", "Jonas K.", ["player", "goalkeeper"]],
  ["li_wei", "Li W.", ["developer", "learner"]],
  ["sofia_r", "Sofia R.", ["participant", "photographer", "player"]],
  ["mateo_g", "Mateo G.", ["player", "cook"]],
  ["priya_n", "Priya N.", ["designer", "writer"]],
  ["kwame_a", "Kwame A.", ["goalkeeper", "player"]],
  ["elena_v", "Elena V.", ["mentor", "translator"]],
  ["noah_b", "Noah B.", ["developer", "player"]],
  ["yuki_t", "Yuki T.", ["photographer", "designer"]],
  ["omar_h", "Omar H.", ["player", "participant"]],
  ["freya_l", "Freya L.", ["learner", "player"]],
  ["diego_m", "Diego M.", ["musician", "player"]],
  ["aisha_s", "Aisha S.", ["mentor", "facilitator"]],
  ["lukas_w", "Lukas W.", ["developer", "product"]],
  ["mei_c", "Mei C.", ["host", "translator", "participant"]],
  ["tomas_p", "Tomás P.", ["player", "referee"]],
  ["zara_i", "Zara I.", ["participant", "learner"]],
  ["ravi_d", "Ravi D.", ["product", "developer"]],
  ["clara_j", "Clara J.", ["writer", "photographer"]],
  ["ibrahim_f", "Ibrahim F.", ["player", "learner"]],
  ["hana_y", "Hana Y.", ["learner", "translator"]],
  ["felix_n", "Felix N.", ["goalkeeper", "player"]],
  ["lucia_e", "Lucía E.", ["host", "cook", "participant"]],
  ["sami_q", "Sami Q.", ["cook", "organizer"]],
  ["nadia_z", "Nadia Z.", ["photographer", "participant"]],
  ["arjun_r", "Arjun R.", ["learner", "developer"]],
  ["ines_b", "Inês B.", ["designer", "photographer"]],
  ["oscar_t", "Oscar T.", ["player", "host"]],
  ["leila_m", "Leila M.", ["organizer", "musician", "host"]],
  ["ben_c", "Ben C.", ["player", "learner"]],
  ["maya_k", "Maya K.", ["translator", "participant"]],
  ["theo_d", "Théo D.", ["musician", "writer"]],
  ["chiara_s", "Chiara S.", ["participant", "cook"]],
  ["emeka_u", "Emeka U.", ["player", "photographer"]],
  ["ana_p", "Ana P.", ["writer", "learner"]],
];

const DEMO_IDS = DEMO_PEOPLE.map(([handle]) => `demo-${handle}`);
const PRACTICE_BIO = "Practice partner. Replies are simulated so you can try AI matching at any time.";
const PRACTICE_PLACE = "Near you";
const PRACTICE_NOTE = "Practice partner availability (simulated)";
const PRACTICE_WINDOW_HOURS = 7 * 24;

const ROLE_MODE = new Map(ROLES.map((r) => [r.slug, r.modes[0] as GuildMode]));
const BUDGET_BY_MODE: Partial<Record<GuildMode, string>> = { play: "12", learn: "15", social: "10" };

function utcDayStamp(d: Date): string {
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}

async function seedCatalog(db: Database): Promise<void> {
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
    name: "Formation quorum",
    target: "Probability that a scheduled, eligible guild reaches its mandatory-role commitment quorum by the commitment deadline",
    unit: "Probability in [0, 1]",
    loss: "Brier score; log loss reported as a safety diagnostic",
    truthLagRule: "Commitment deadline plus the template's dispute window",
    contextSchema: [
      "template, mode, risk tier",
      "weekday and start hour (UTC), lead time",
      "city-level place and its local density, kind of setting",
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
  for (const [handle, name, roleSlugs] of DEMO_PEOPLE) {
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
        bio: PRACTICE_BIO,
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

/**
 * Each practice partner gets a broad availability ask in their primary mode and, for some, a
 * second-mode evening. The asks carry no coordinates: matching places partners near the asker.
 */
async function seedDemoIntents(db: Database, now: Date, refresh: boolean): Promise<number> {
  if (refresh) {
    await db
      .update(intents)
      .set({ status: "withdrawn", updatedAt: now })
      .where(and(inArray(intents.userId, DEMO_IDS), eq(intents.status, "active")));
  }
  const stamp = `${utcDayStamp(now)}-${String(now.getUTCHours()).padStart(2, "0")}${String(now.getUTCMinutes()).padStart(2, "0")}`;
  const rng = createRng(`allora-global:seed:demo-intents:${stamp}`);
  const rows: Array<typeof intents.$inferInsert> = [];
  for (const [handle, , roleSlugs] of DEMO_PEOPLE) {
    const userId = `demo-${handle}`;
    const primary = ROLE_MODE.get(roleSlugs[0]!) ?? "social";
    const forMode = (mode: GuildMode) => roleSlugs.filter((r) => ROLES.find((x) => x.slug === r)?.modes.includes(mode));
    const budgetFor = (mode: GuildMode) => (BUDGET_BY_MODE[mode] ? { budgetAsset: "USDC_SIM" as const, budgetAmount: usdc(BUDGET_BY_MODE[mode]!) } : { budgetAsset: null, budgetAmount: null });
    rows.push({
      id: `demo-intent-${handle}-a-${stamp}`,
      userId,
      mode: primary,
      rolesOffered: forMode(primary),
      templateInterests: [],
      windowStart: new Date(now.getTime() - HOUR),
      windowEnd: new Date(now.getTime() + PRACTICE_WINDOW_HOURS * HOUR),
      placeLabel: PRACTICE_PLACE,
      radiusKm: Math.round((2.5 + 2.5 * rng()) * 10) / 10,
      ...budgetFor(primary),
      note: PRACTICE_NOTE,
      parsedBy: "manual",
      status: "active",
      expiresAt: new Date(now.getTime() + PRACTICE_WINDOW_HOURS * HOUR),
    });
    const secondaryRole = roleSlugs.find((r) => ROLE_MODE.get(r) !== primary);
    if (secondaryRole && rng() < 0.6) {
      const mode = ROLE_MODE.get(secondaryRole) as GuildMode;
      const day = 1 + Math.floor(rng() * 5);
      const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + day, 16 + Math.floor(rng() * 3)));
      rows.push({
        id: `demo-intent-${handle}-b-${stamp}`,
        userId,
        mode,
        rolesOffered: forMode(mode),
        templateInterests: [],
        windowStart: start,
        windowEnd: new Date(start.getTime() + 6 * HOUR),
        placeLabel: PRACTICE_PLACE,
        radiusKm: Math.round((2 + 3 * rng()) * 10) / 10,
        ...budgetFor(mode),
        note: PRACTICE_NOTE,
        parsedBy: "manual",
        status: "active",
        expiresAt: new Date(start.getTime() + 6 * HOUR),
      });
    }
  }
  const inserted = await db.insert(intents).values(rows).onConflictDoNothing().returning({ id: intents.id });
  return inserted.length;
}

/**
 * Keep practice partners available. Their broad asks cover the next week; once fewer than half of
 * them still cover the next three days, a fresh set is opened from now. Runs at start-up and from
 * the scheduler, so matching always has someone to work with.
 */
export async function ensurePracticePartners(db: Database, now: Date): Promise<number> {
  const covering = await db
    .selectDistinct({ userId: intents.userId })
    .from(intents)
    .where(
      and(
        inArray(intents.userId, DEMO_IDS),
        eq(intents.status, "active"),
        lt(intents.windowStart, new Date(now.getTime() + 6 * HOUR)),
        gt(intents.windowEnd, new Date(now.getTime() + 72 * HOUR)),
      ),
    );
  return covering.length * 2 >= DEMO_IDS.length ? 0 : seedDemoIntents(db, now, true);
}

export async function seed(db: Database, options: { now?: Date; refreshDemo?: boolean } = {}): Promise<{ intents: number }> {
  const now = options.now ?? new Date();
  await seedCatalog(db);
  await seedDemoPeople(db);
  await seedField(db, now);
  await seedShowcase(db, now);
  return { intents: options.refreshDemo ? await seedDemoIntents(db, now, true) : await ensurePracticePartners(db, now) };
}

const isEntrypoint = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  const configured = process.env.SEED_DATABASE_URL ?? config().DATABASE_URL;
  const url = await resolveDatabaseUrl(configured);
  if (url === null) process.exit(0);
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
