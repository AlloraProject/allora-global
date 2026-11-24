/**
 * Formation engine (research paper §3.1 and §6.1): constrained search over the predictive capability
 * graph for feasible guild candidates. It generates; it never evaluates or decides. Hard constraints
 * filter (role coverage, time, travel radius, group size, credentials, blocks, budgets) and
 * reciprocal scores rank. Considered and rejected combinations are counted so the generation step
 * stays auditable.
 *
 * Places are real. A group meets where the person asking wants to meet; everyone else is measured
 * by the great-circle distance from where they asked to meet, against how far they said they travel.
 */
import { and, between, eq, gt, inArray, isNull, lt, or } from "drizzle-orm";
import { ASSETS, RISK_TIER_RANK, type AssetCode, type GuildMode, type RiskTier } from "@allora-global/shared/domain";
import { betaPosterior, distanceKernel, reciprocalScore, sigmoid } from "@allora-global/shared/synthesis";
import type { DbExecutor } from "../platform/db/client";
import { candidateSlots, candidates, intents, participantRoles, profiles, roles, templates } from "../platform/db/schema";
import { errors } from "../platform/errors";
import { MINUTE } from "../platform/clock";
import { boundingBox, distanceKm, LIQUIDITY_BANDWIDTH_KM, POOL_REACH_KM, roamingPoint, travelCompatibility, type GeoPoint } from "./geo";
import { blockedPairs } from "../participant/profiles";
import { loadHistory } from "../intelligence/features";

type TemplateRow = typeof templates.$inferSelect;

/** Where a candidate group would meet. */
export interface DraftPlace {
  /** City-level label ("Brooklyn, New York"): safe to show before anyone commits. */
  label: string;
  city: string | null;
  state: string | null;
  point: GeoPoint;
  /** The exact street or spot when the organiser named one; shared only with committed members. */
  meetingPoint: string | null;
}

/** One active intent in the pool; a person with several intents appears once per intent. */
export interface PoolMember {
  userId: string;
  handle: string;
  intentId: string | null;
  mode: GuildMode | null;
  /** Where they asked to meet. Null for practice partners, who are placed near whoever is asking. */
  point: GeoPoint | null;
  radiusKm: number;
  windowStart: Date;
  windowEnd: Date;
  roles: string[];
  templateInterests: string[];
  budget: { asset: AssetCode; amount: bigint } | null;
  maxRiskTier: RiskTier;
  commitRate: number;
  roleReputation: Map<string, number>;
  verifiedRoles: Set<string>;
  isDemo: boolean;
  /** Time intervals already committed to open or formed guilds. */
  busy: Array<[Date, Date]>;
}

export interface DraftSlot {
  userId: string;
  roleSlug: string;
  mandatory: boolean;
  acceptanceEstimate: number;
  reciprocalScore: number;
  isDemo: boolean;
}

export interface CandidateDraft {
  template: TemplateRow;
  place: DraftPlace;
  /** Most people this group can take. */
  capacity: number;
  scheduledStart: Date;
  scheduledEnd: Date;
  commitmentDeadline: Date;
  slots: DraftSlot[];
  backupLiquidity: number;
  /** Effective supply of available people around the meeting place (n_eff). */
  localLiquidity: number;
  title: string;
  generationScore: number;
}

export interface FormationContext {
  now: Date;
  /** Practice partners are placed around this point: where the person asking wants to meet. */
  origin: GeoPoint;
  templates: TemplateRow[];
  pool: PoolMember[];
  blocked: Set<string>;
  credentialRoles: Set<string>;
  commitmentWindowMs: number;
}

export interface FormationResult {
  drafts: CandidateDraft[];
  considered: number;
  feasible: number;
  rejections: Record<string, number>;
}

const SLOT_STEP_MS = 60 * MINUTE;
const MAX_STARTS = 6;
const MIN_DECISION_LEAD_MS = 2 * MINUTE;

function costShare(template: TemplateRow): { asset: AssetCode; amount: bigint } | null {
  const c = template.assetTerms.costShare;
  return c ? { asset: c.asset, amount: BigInt(c.amount) } : null;
}

export function memberPoint(ctx: FormationContext, member: PoolMember): GeoPoint {
  return member.point ?? roamingPoint(ctx.origin, member.userId, member.radiusKm);
}

/** Kilometres from each pool member to a meeting place, computed once per place. */
function distancesTo(ctx: FormationContext, site: GeoPoint, anchor: PoolMember): Map<PoolMember, number> {
  const result = new Map<PoolMember, number>();
  for (const member of ctx.pool) result.set(member, distanceKm(memberPoint(ctx, member), site));
  // The person asking meets at their own place.
  result.set(anchor, 0);
  return result;
}

/** Directional acceptance p_{i→g}: distance within radius, commitment history, cost relative to budget, interest. */
export function directionalAcceptance(member: PoolMember, km: number, template: TemplateRow): number {
  const cost = costShare(template);
  let costRatio = 0;
  if (cost && cost.amount > 0n) {
    costRatio = member.budget && member.budget.asset === cost.asset && member.budget.amount > 0n ? Number(cost.amount) / Number(member.budget.amount) : 0.5;
  }
  const proximity = 1 - Math.min(1.5, km / Math.max(0.5, member.radiusKm));
  const interest = member.templateInterests.length === 0 || member.templateInterests.includes(template.slug) ? 1 : 0;
  return sigmoid(0.4 + 1.2 * proximity + 1.5 * (member.commitRate - 0.5) - 0.8 * costRatio + 0.3 * interest);
}

/** Group-side acceptance p_{g→i} from the member's reputation in this role. */
export function groupAcceptance(member: PoolMember, role: string): number {
  return 0.35 + 0.6 * (member.roleReputation.get(role) ?? 0.5);
}

function covers(member: PoolMember, start: Date, end: Date): boolean {
  return member.windowStart.getTime() <= start.getTime() && member.windowEnd.getTime() >= end.getTime();
}

function eligibleFor(member: PoolMember, template: TemplateRow, start: Date, end: Date, km: number, reasons: Record<string, number>): boolean {
  const bump = (k: string) => (reasons[k] = (reasons[k] ?? 0) + 1);
  if (member.mode !== null && member.mode !== template.mode) return false;
  if (!covers(member, start, end)) return (bump("member_time_window"), false);
  if (member.busy.some(([s, e]) => s.getTime() < end.getTime() && e.getTime() > start.getTime())) return (bump("member_double_booked"), false);
  if (km > member.radiusKm) return (bump("member_travel_radius"), false);
  if (RISK_TIER_RANK[member.maxRiskTier] < RISK_TIER_RANK[template.riskTier]) return (bump("member_risk_boundary"), false);
  const cost = costShare(template);
  if (cost && member.budget && (member.budget.asset !== cost.asset || member.budget.amount < cost.amount)) return (bump("member_budget"), false);
  if (member.templateInterests.length > 0 && !member.templateInterests.includes(template.slug)) return (bump("member_interest"), false);
  return true;
}

function isBlocked(ctx: FormationContext, a: string, chosen: DraftSlot[]): boolean {
  return chosen.some((s) => ctx.blocked.has(`${a}|${s.userId}`));
}

interface TeamBuildArgs {
  template: TemplateRow;
  distances: Map<PoolMember, number>;
  start: Date;
  end: Date;
  anchor: PoolMember;
  anchorRole: string;
  capacity: number;
}

/** Greedy, scarcity-first team composition; returns null with a reason when infeasible. */
export function buildTeam(ctx: FormationContext, args: TeamBuildArgs, reasons: Record<string, number>): { slots: DraftSlot[]; backupLiquidity: number } | { reason: string } {
  const { template, distances, start, end, anchor, anchorRole, capacity } = args;
  const km = (member: PoolMember) => distances.get(member) ?? Number.POSITIVE_INFINITY;
  const slots: DraftSlot[] = [];
  const score = (member: PoolMember, role: string) => {
    const pig = directionalAcceptance(member, km(member), template);
    return { pig, r: reciprocalScore(pig, groupAcceptance(member, role)) };
  };

  const anchorScore = score(anchor, anchorRole);
  const anchorRoleSpec = template.roles.find((r) => r.slug === anchorRole);
  slots.push({
    userId: anchor.userId,
    roleSlug: anchorRole,
    mandatory: anchorRoleSpec?.mandatory ?? false,
    acceptanceEstimate: anchorScore.pig,
    reciprocalScore: anchorScore.r,
    isDemo: anchor.isDemo,
  });

  const candidatePool = ctx.pool.filter((m) => m.userId !== anchor.userId && eligibleFor(m, template, start, end, km(m), reasons));
  const offers = (m: PoolMember, role: string) =>
    m.roles.includes(role) && (!ctx.credentialRoles.has(role) || m.verifiedRoles.has(role));

  const roleOrder = [...template.roles].sort((a, b) => {
    if (a.mandatory !== b.mandatory) return a.mandatory ? -1 : 1;
    const supplyA = candidatePool.filter((m) => offers(m, a.slug)).length;
    const supplyB = candidatePool.filter((m) => offers(m, b.slug)).length;
    return supplyA - supplyB;
  });

  for (const role of roleOrder) {
    const already = slots.filter((s) => s.roleSlug === role.slug).length;
    const slack = role.mandatory && role.max > role.min ? 1 : 0;
    const target = role.mandatory ? Math.min(role.max, role.min + slack) : Math.min(role.max, role.min);
    let need = Math.max(0, target - already);
    if (need === 0) continue;
    const ranked = candidatePool
      .filter((m) => offers(m, role.slug) && !slots.some((s) => s.userId === m.userId))
      .map((m) => ({ m, ...score(m, role.slug) }))
      .sort((x, y) => y.r - x.r);
    for (const entry of ranked) {
      if (need === 0 || slots.length >= capacity) break;
      if (slots.some((s) => s.userId === entry.m.userId)) continue;
      if (isBlocked(ctx, entry.m.userId, slots)) {
        reasons.blocked_pair = (reasons.blocked_pair ?? 0) + 1;
        continue;
      }
      slots.push({
        userId: entry.m.userId,
        roleSlug: role.slug,
        mandatory: role.mandatory,
        acceptanceEstimate: entry.pig,
        reciprocalScore: entry.r,
        isDemo: entry.m.isDemo,
      });
      need -= 1;
    }
    if (role.mandatory && slots.filter((s) => s.roleSlug === role.slug).length < role.min) {
      return { reason: `role_coverage:${role.slug}` };
    }
  }
  if (slots.length < template.minSize) return { reason: "min_size" };
  if (slots.length > capacity) return { reason: "capacity" };

  let backupLiquidity = 0;
  for (const role of template.roles.filter((r) => r.mandatory)) {
    const counted = new Set<string>();
    for (const m of candidatePool) {
      if (counted.has(m.userId) || slots.some((s) => s.userId === m.userId) || !offers(m, role.slug)) continue;
      counted.add(m.userId);
      const d = km(m);
      backupLiquidity +=
        distanceKernel(d, LIQUIDITY_BANDWIDTH_KM) * (m.roleReputation.get(role.slug) ?? 0.5) * travelCompatibility(d, m.radiusKm);
    }
  }
  return { slots, backupLiquidity };
}

/**
 * n_eff around a meeting place: Σ_j K(d) q_j c_j over available people, where q_j is the member's
 * best role reputation and c_j their travel compatibility. Each person counts once.
 */
export function localLiquidity(ctx: FormationContext, distances: Map<PoolMember, number>): number {
  const best = new Map<string, number>();
  for (const member of ctx.pool) {
    const d = distances.get(member);
    if (d === undefined) continue;
    const quality = member.roleReputation.size > 0 ? Math.max(...member.roleReputation.values()) : 0.5;
    const contribution = distanceKernel(d, LIQUIDITY_BANDWIDTH_KM) * quality * travelCompatibility(d, member.radiusKm);
    best.set(member.userId, Math.max(best.get(member.userId) ?? 0, contribution));
  }
  let total = 0;
  for (const value of best.values()) total += value;
  return total;
}

function deadlineFor(ctx: FormationContext, start: Date): Date | null {
  const latest = start.getTime() - 15 * MINUTE;
  const deadline = Math.min(latest, ctx.now.getTime() + ctx.commitmentWindowMs);
  return deadline >= ctx.now.getTime() + MIN_DECISION_LEAD_MS ? new Date(deadline) : null;
}

function candidateStarts(ctx: FormationContext, anchor: PoolMember, durationMs: number): Date[] {
  const earliest = Math.max(anchor.windowStart.getTime(), ctx.now.getTime() + 20 * MINUTE);
  const first = Math.ceil(earliest / (30 * MINUTE)) * 30 * MINUTE;
  const starts: Date[] = [];
  for (let t = first; t + durationMs <= anchor.windowEnd.getTime() && starts.length < MAX_STARTS; t += SLOT_STEP_MS) {
    starts.push(new Date(t));
  }
  return starts;
}

/** The best draft of each kind first; then the same kind at clearly different times. */
function pickDiverse(drafts: CandidateDraft[], max: number): CandidateDraft[] {
  const sorted = [...drafts].sort((a, b) => b.generationScore - a.generationScore);
  const chosen: CandidateDraft[] = [];
  for (const draft of sorted) {
    if (chosen.length >= max) break;
    if (!chosen.some((c) => c.template.id === draft.template.id)) chosen.push(draft);
  }
  for (const draft of sorted) {
    if (chosen.length >= max) break;
    if (chosen.includes(draft)) continue;
    const gap = Math.max(180, draft.template.durationMinutes) * MINUTE;
    const apart = chosen
      .filter((c) => c.template.id === draft.template.id)
      .every((c) => Math.abs(c.scheduledStart.getTime() - draft.scheduledStart.getTime()) >= gap);
    if (apart) chosen.push(draft);
  }
  return chosen;
}

function scoreDraft(slots: DraftSlot[]): number {
  return slots.reduce((acc, s) => acc + s.reciprocalScore, 0) / Math.max(1, slots.length) + 0.02 * slots.length;
}

function titleFor(template: TemplateRow, place: DraftPlace): string {
  return `${template.title} in ${place.city ?? place.label}`;
}

/** Candidates around one participant's intent: every allowed template × start time, at the place they asked for. */
export function generateForIntent(
  ctx: FormationContext,
  anchor: PoolMember,
  intent: { mode: GuildMode; maxGroupSize: number | null; place: DraftPlace },
  maxCandidates: number,
): FormationResult {
  const rejections: Record<string, number> = {};
  const bump = (k: string) => (rejections[k] = (rejections[k] ?? 0) + 1);
  const drafts: CandidateDraft[] = [];
  let considered = 0;
  const distances = distancesTo(ctx, intent.place.point, anchor);
  const liquidity = localLiquidity(ctx, distances);

  const eligibleTemplates = ctx.templates.filter(
    (t) =>
      t.mode === intent.mode &&
      t.riskTier !== "high" &&
      RISK_TIER_RANK[t.riskTier] <= RISK_TIER_RANK[anchor.maxRiskTier] &&
      (anchor.templateInterests.length === 0 || anchor.templateInterests.includes(t.slug)) &&
      t.roles.some((r) => anchor.roles.includes(r.slug)),
  );
  if (eligibleTemplates.length === 0) bump("no_matching_template");

  for (const template of eligibleTemplates) {
    const anchorRole =
      template.roles.filter((r) => r.mandatory && anchor.roles.includes(r.slug)).map((r) => r.slug)[0] ??
      template.roles.find((r) => anchor.roles.includes(r.slug))!.slug;
    const durationMs = template.durationMinutes * MINUTE;
    const starts = candidateStarts(ctx, anchor, durationMs);
    if (starts.length === 0) bump("window_too_short_or_too_soon");
    const capacity = Math.min(template.maxSize, intent.maxGroupSize ?? Number.POSITIVE_INFINITY);
    if (capacity < template.minSize) {
      bump("group_size_too_small");
      continue;
    }
    for (const start of starts) {
      considered += 1;
      const end = new Date(start.getTime() + durationMs);
      const deadline = deadlineFor(ctx, start);
      if (!deadline) {
        bump("too_soon");
        continue;
      }
      const team = buildTeam(ctx, { template, distances, start, end, anchor, anchorRole, capacity }, rejections);
      if ("reason" in team) {
        bump(team.reason);
        continue;
      }
      drafts.push({
        template,
        place: intent.place,
        capacity,
        scheduledStart: start,
        scheduledEnd: end,
        commitmentDeadline: deadline,
        slots: team.slots,
        backupLiquidity: team.backupLiquidity,
        localLiquidity: liquidity,
        title: titleFor(template, intent.place),
        generationScore: scoreDraft(team.slots),
      });
    }
  }
  return { drafts: pickDiverse(drafts, maxCandidates), considered, feasible: drafts.length, rejections };
}

export interface ProposalSpec {
  template: TemplateRow;
  start: Date;
  place: DraftPlace;
  commitmentDeadline: Date;
  proposerRole: string;
  title?: string;
}

/** A host-proposed guild: fixed template, time and place; the engine fills the remaining roles. */
export function generateForProposal(ctx: FormationContext, anchor: PoolMember, spec: ProposalSpec): FormationResult {
  const rejections: Record<string, number> = {};
  const { template } = spec;
  if (!template.roles.some((r) => r.slug === spec.proposerRole)) throw errors.validation("That role is not part of this template", { field: "proposerRole" });
  if (!anchor.roles.includes(spec.proposerRole)) throw errors.validation("Add this role to your profile first", { field: "proposerRole" });
  if (RISK_TIER_RANK[template.riskTier] > RISK_TIER_RANK[anchor.maxRiskTier]) {
    throw errors.unprocessable("RISK_BOUNDARY", "This template exceeds the risk tier set in your profile");
  }
  const end = new Date(spec.start.getTime() + template.durationMinutes * MINUTE);
  if (spec.commitmentDeadline.getTime() < ctx.now.getTime() + MIN_DECISION_LEAD_MS) {
    throw errors.validation("The commitment deadline must be at least 2 minutes from now", { field: "commitmentDeadline" });
  }
  if (spec.commitmentDeadline.getTime() > spec.start.getTime()) {
    throw errors.validation("The commitment deadline must be before the start time", { field: "commitmentDeadline" });
  }

  const distances = distancesTo(ctx, spec.place.point, anchor);
  const drafts: CandidateDraft[] = [];
  const team = buildTeam(ctx, { template, distances, start: spec.start, end, anchor, anchorRole: spec.proposerRole, capacity: template.maxSize }, rejections);
  if ("reason" in team) {
    rejections[team.reason] = (rejections[team.reason] ?? 0) + 1;
  } else {
    drafts.push({
      template,
      place: spec.place,
      capacity: template.maxSize,
      scheduledStart: spec.start,
      scheduledEnd: end,
      commitmentDeadline: spec.commitmentDeadline,
      slots: team.slots,
      backupLiquidity: team.backupLiquidity,
      localLiquidity: localLiquidity(ctx, distances),
      title: spec.title ?? titleFor(template, spec.place),
      generationScore: scoreDraft(team.slots),
    });
  }
  return { drafts, considered: 1, feasible: drafts.length, rejections };
}

// ---------------------------------------------------------------------------------------------
// Loading the opportunity graph from the database.

export async function loadFormationContext(
  db: DbExecutor,
  args: { origin: GeoPoint; mode: GuildMode | null; now: Date; commitmentWindowMs: number },
): Promise<FormationContext> {
  const [templateRows, credentialRows] = await Promise.all([
    db.select().from(templates).where(and(eq(templates.status, "active"), args.mode ? eq(templates.mode, args.mode) : undefined)),
    db.select({ slug: roles.slug }).from(roles).where(eq(roles.credentialRequired, true)),
  ]);

  // Asks within reach of the asker, plus practice partners (no coordinates: they are placed nearby).
  const box = boundingBox(args.origin, POOL_REACH_KM);
  const poolRows = await db
    .select({ intent: intents, profile: profiles })
    .from(intents)
    .innerJoin(profiles, eq(profiles.userId, intents.userId))
    .where(
      and(
        eq(intents.status, "active"),
        gt(intents.windowEnd, args.now),
        lt(intents.windowStart, new Date(args.now.getTime() + 31 * 86_400_000)),
        args.mode ? eq(intents.mode, args.mode) : undefined,
        or(isNull(intents.lat), and(between(intents.lat, box.minLat, box.maxLat), between(intents.lon, box.minLon, box.maxLon))),
      ),
    );
  const eligibleRows = poolRows.filter((r) => r.profile.ageConfirmedAt && r.profile.onboardedAt && (r.profile.isDemo || r.intent.lat !== null));
  const userIds = [...new Set(eligibleRows.map((r) => r.intent.userId))];
  const roleRows = userIds.length
    ? await db.select().from(participantRoles).where(inArray(participantRoles.userId, userIds))
    : [];
  const history = await loadHistory(db, { templateSlug: "", proposerUserId: null, mode: args.mode ?? "work", area: null, participantIds: userIds });
  const busyRows = await busyIntervals(db, userIds, args.now);

  const pool: PoolMember[] = eligibleRows.map(({ intent, profile }) => {
    const declared = roleRows.filter((r) => r.userId === intent.userId);
    const declaredSet = new Set(declared.map((r) => r.roleSlug));
    return {
      userId: intent.userId,
      handle: profile.handle,
      intentId: intent.id,
      mode: intent.mode,
      point: intent.lat !== null && intent.lon !== null ? { lat: intent.lat, lon: intent.lon } : null,
      radiusKm: Math.min(intent.radiusKm, profile.travelRadiusKm * 1.5),
      windowStart: intent.windowStart,
      windowEnd: intent.windowEnd,
      roles: intent.rolesOffered.filter((r) => declaredSet.has(r)),
      templateInterests: intent.templateInterests,
      budget: intent.budgetAsset && intent.budgetAmount !== null ? { asset: intent.budgetAsset, amount: BigInt(intent.budgetAmount) } : null,
      maxRiskTier: profile.maxRiskTier,
      commitRate: history.participantRates.get(intent.userId) ?? 0.5,
      roleReputation: new Map(declared.map((r) => [r.roleSlug, betaPosterior(r.successes, r.failures).mean])),
      verifiedRoles: new Set(declared.filter((r) => r.attestation === "verified").map((r) => r.roleSlug)),
      isDemo: profile.isDemo,
      busy: busyRows.filter((b) => b.userId === intent.userId).map((b) => [b.start, b.end] as [Date, Date]),
    };
  });

  return {
    now: args.now,
    origin: args.origin,
    templates: templateRows,
    pool,
    blocked: await blockedPairs(db, userIds),
    credentialRoles: new Set(credentialRows.map((r) => r.slug)),
    commitmentWindowMs: args.commitmentWindowMs,
  };
}

/** Build a pool entry for a proposer from their profile; they meet at the place they proposed. */
export async function proposerAsMember(
  db: DbExecutor,
  ctx: FormationContext,
  userId: string,
  window: { start: Date; end: Date },
  point: GeoPoint,
): Promise<PoolMember> {
  const existing = ctx.pool.find((m) => m.userId === userId);
  const [profile] = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
  if (!profile || !profile.onboardedAt) throw errors.onboardingRequired();
  const declared = await db.select().from(participantRoles).where(eq(participantRoles.userId, userId));
  return {
    userId,
    handle: profile.handle,
    intentId: existing?.intentId ?? null,
    mode: null,
    point,
    radiusKm: profile.travelRadiusKm,
    windowStart: window.start,
    windowEnd: window.end,
    roles: declared.map((r) => r.roleSlug),
    templateInterests: [],
    budget: null,
    maxRiskTier: profile.maxRiskTier,
    commitRate: existing?.commitRate ?? 0.5,
    roleReputation: new Map(declared.map((r) => [r.roleSlug, betaPosterior(r.successes, r.failures).mean])),
    verifiedRoles: new Set(declared.filter((r) => r.attestation === "verified").map((r) => r.roleSlug)),
    isDemo: profile.isDemo,
    busy: (await busyIntervals(db, [userId], ctx.now)).map((b) => [b.start, b.end] as [Date, Date]),
  };
}

/** Accepted commitments in live (open or formed, non-simulated) guilds that have not ended yet. */
async function busyIntervals(db: DbExecutor, userIds: string[], now: Date) {
  if (userIds.length === 0) return [];
  return db
    .select({ userId: candidateSlots.userId, start: candidates.scheduledStart, end: candidates.scheduledEnd })
    .from(candidateSlots)
    .innerJoin(candidates, eq(candidates.id, candidateSlots.candidateId))
    .where(
      and(
        inArray(candidateSlots.userId, userIds),
        eq(candidateSlots.status, "accepted"),
        inArray(candidates.status, ["open", "formed"]),
        eq(candidates.isSimulated, false),
        gt(candidates.scheduledEnd, now),
      ),
    );
}

export function displayAmount(asset: AssetCode, base: bigint): number {
  return Number(base) / 10 ** ASSETS[asset].decimals;
}
