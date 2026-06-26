/**
 * Formation engine (research paper §3.1 and §6.1): constrained search over the predictive capability
 * graph for feasible guild candidates. It generates; it never evaluates or decides. Hard constraints
 * filter (role coverage, time, travel radius, venue kind/capacity/risk tier, credentials, blocks,
 * budgets) and reciprocal scores rank. Considered and rejected combinations are counted so the
 * generation step stays auditable.
 */
import { and, eq, gt, inArray, lt } from "drizzle-orm";
import { ASSETS, RISK_TIER_RANK, type AssetCode, type GuildMode, type RiskTier } from "@allora-global/shared/domain";
import { betaPosterior, distanceKernel, reciprocalScore, sigmoid } from "@allora-global/shared/synthesis";
import type { DbExecutor } from "../platform/db/client";
import { candidateSlots, candidates, intents, participantRoles, profiles, roles, templates, venues, zones } from "../platform/db/schema";
import { errors } from "../platform/errors";
import { MINUTE } from "../platform/clock";
import { LIQUIDITY_BANDWIDTH_KM, travelCompatibility, zoneDistanceKm } from "./territory";
import { blockedPairs } from "../participant/profiles";
import { loadHistory } from "../intelligence/features";

type TemplateRow = typeof templates.$inferSelect;
type VenueRow = typeof venues.$inferSelect;
type ZoneRow = typeof zones.$inferSelect;

export interface PoolMember {
  userId: string;
  handle: string;
  intentId: string | null;
  zone: ZoneRow;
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
  venue: VenueRow;
  zone: ZoneRow;
  scheduledStart: Date;
  scheduledEnd: Date;
  commitmentDeadline: Date;
  slots: DraftSlot[];
  backupLiquidity: number;
  title: string;
  generationScore: number;
}

export interface FormationContext {
  cellSizeKm: number;
  now: Date;
  templates: TemplateRow[];
  venues: VenueRow[];
  zones: ZoneRow[];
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
const MAX_VENUES = 5;
const MIN_DECISION_LEAD_MS = 2 * MINUTE;

function costShare(template: TemplateRow): { asset: AssetCode; amount: bigint } | null {
  const c = template.assetTerms.costShare;
  return c ? { asset: c.asset, amount: BigInt(c.amount) } : null;
}

/** Directional acceptance p_{i→g}: distance within radius, commitment history, cost relative to budget, interest. */
export function directionalAcceptance(member: PoolMember, distanceKm: number, template: TemplateRow): number {
  const cost = costShare(template);
  let costRatio = 0;
  if (cost && cost.amount > 0n) {
    costRatio = member.budget && member.budget.asset === cost.asset && member.budget.amount > 0n ? Number(cost.amount) / Number(member.budget.amount) : 0.5;
  }
  const proximity = 1 - Math.min(1.5, distanceKm / Math.max(0.5, member.radiusKm));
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

function eligibleFor(member: PoolMember, template: TemplateRow, start: Date, end: Date, venueZone: ZoneRow, ctx: FormationContext, reasons: Record<string, number>): boolean {
  const bump = (k: string) => (reasons[k] = (reasons[k] ?? 0) + 1);
  if (!covers(member, start, end)) return (bump("member_time_window"), false);
  if (member.busy.some(([s, e]) => s.getTime() < end.getTime() && e.getTime() > start.getTime())) return (bump("member_double_booked"), false);
  if (zoneDistanceKm(member.zone, venueZone, ctx.cellSizeKm) > member.radiusKm) return (bump("member_travel_radius"), false);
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
  venue: VenueRow;
  venueZone: ZoneRow;
  start: Date;
  end: Date;
  anchor: PoolMember;
  anchorRole: string;
  maxGroupSize: number | null;
}

/** Greedy, scarcity-first team composition; returns null with a reason when infeasible. */
export function buildTeam(ctx: FormationContext, args: TeamBuildArgs, reasons: Record<string, number>): { slots: DraftSlot[]; backupLiquidity: number } | { reason: string } {
  const { template, venue, venueZone, start, end, anchor, anchorRole } = args;
  const capacity = Math.min(template.maxSize, venue.capacity, args.maxGroupSize ?? Number.POSITIVE_INFINITY);
  const slots: DraftSlot[] = [];
  const score = (member: PoolMember, role: string) => {
    const d = zoneDistanceKm(member.zone, venueZone, ctx.cellSizeKm);
    const pig = directionalAcceptance(member, d, template);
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

  const candidates = ctx.pool.filter(
    (m) => m.userId !== anchor.userId && eligibleFor(m, template, start, end, venueZone, ctx, reasons),
  );
  const offers = (m: PoolMember, role: string) =>
    m.roles.includes(role) && (!ctx.credentialRoles.has(role) || m.verifiedRoles.has(role));

  const roleOrder = [...template.roles].sort((a, b) => {
    if (a.mandatory !== b.mandatory) return a.mandatory ? -1 : 1;
    const supplyA = candidates.filter((m) => offers(m, a.slug)).length;
    const supplyB = candidates.filter((m) => offers(m, b.slug)).length;
    return supplyA - supplyB;
  });

  for (const role of roleOrder) {
    const already = slots.filter((s) => s.roleSlug === role.slug).length;
    const slack = role.mandatory && role.max > role.min ? 1 : 0;
    const target = role.mandatory ? Math.min(role.max, role.min + slack) : Math.min(role.max, role.min);
    let need = Math.max(0, target - already);
    if (need === 0) continue;
    const ranked = candidates
      .filter((m) => offers(m, role.slug) && !slots.some((s) => s.userId === m.userId))
      .map((m) => ({ m, ...score(m, role.slug) }))
      .sort((x, y) => y.r - x.r);
    for (const entry of ranked) {
      if (need === 0 || slots.length >= capacity) break;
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
    for (const m of candidates) {
      if (slots.some((s) => s.userId === m.userId) || !offers(m, role.slug)) continue;
      const d = zoneDistanceKm(m.zone, venueZone, ctx.cellSizeKm);
      backupLiquidity +=
        distanceKernel(d, LIQUIDITY_BANDWIDTH_KM) * (m.roleReputation.get(role.slug) ?? 0.5) * travelCompatibility(d, m.radiusKm);
    }
  }
  return { slots, backupLiquidity };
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

function nearbyVenues(ctx: FormationContext, template: TemplateRow, anchorZone: ZoneRow, radiusKm: number): VenueRow[] {
  const zoneById = new Map(ctx.zones.map((z) => [z.id, z]));
  return ctx.venues
    .filter(
      (v) =>
        template.venueKinds.includes(v.kind) &&
        RISK_TIER_RANK[v.riskTier] <= RISK_TIER_RANK[template.riskTier] &&
        v.capacity >= template.minSize,
    )
    .map((v) => ({ v, d: zoneDistanceKm(anchorZone, zoneById.get(v.zoneId) as ZoneRow, ctx.cellSizeKm) }))
    .filter((e) => e.d <= radiusKm)
    .sort((a, b) => a.d - b.d)
    .slice(0, MAX_VENUES)
    .map((e) => e.v);
}

function pickDiverse(drafts: CandidateDraft[], max: number): CandidateDraft[] {
  const sorted = [...drafts].sort((a, b) => b.generationScore - a.generationScore);
  const chosen: CandidateDraft[] = [];
  const seen = new Set<string>();
  for (const d of sorted) {
    const key = `${d.template.id}|${d.venue.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    chosen.push(d);
    if (chosen.length >= max) break;
  }
  return chosen;
}

function scoreDraft(slots: DraftSlot[]): number {
  return slots.reduce((acc, s) => acc + s.reciprocalScore, 0) / Math.max(1, slots.length) + 0.02 * slots.length;
}

/** Candidates around one participant's intent: every allowed template × nearby venue × start time. */
export function generateForIntent(
  ctx: FormationContext,
  anchor: PoolMember,
  intent: { mode: GuildMode; maxGroupSize: number | null },
  maxCandidates: number,
): FormationResult {
  const rejections: Record<string, number> = {};
  const bump = (k: string) => (rejections[k] = (rejections[k] ?? 0) + 1);
  const drafts: CandidateDraft[] = [];
  let considered = 0;
  const zoneById = new Map(ctx.zones.map((z) => [z.id, z]));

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
    const venueList = nearbyVenues(ctx, template, anchor.zone, anchor.radiusKm);
    if (venueList.length === 0) bump("no_venue_in_radius");
    for (const venue of venueList) {
      const venueZone = zoneById.get(venue.zoneId) as ZoneRow;
      for (const start of starts) {
        considered += 1;
        const end = new Date(start.getTime() + durationMs);
        const deadline = deadlineFor(ctx, start);
        if (!deadline) {
          bump("too_soon");
          continue;
        }
        const team = buildTeam(ctx, { template, venue, venueZone, start, end, anchor, anchorRole, maxGroupSize: intent.maxGroupSize }, rejections);
        if ("reason" in team) {
          bump(team.reason);
          continue;
        }
        drafts.push({
          template,
          venue,
          zone: venueZone,
          scheduledStart: start,
          scheduledEnd: end,
          commitmentDeadline: deadline,
          slots: team.slots,
          backupLiquidity: team.backupLiquidity,
          title: `${template.title} at ${venue.name}`,
          generationScore: scoreDraft(team.slots),
        });
      }
    }
  }
  return { drafts: pickDiverse(drafts, maxCandidates), considered, feasible: drafts.length, rejections };
}

export interface ProposalSpec {
  template: TemplateRow;
  start: Date;
  zoneId: string;
  venueId: string | null;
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

  const zoneById = new Map(ctx.zones.map((z) => [z.id, z]));
  const zone = zoneById.get(spec.zoneId);
  if (!zone) throw errors.validation("Unknown zone", { field: "zoneId" });
  let venueList: VenueRow[];
  if (spec.venueId) {
    const venue = ctx.venues.find((v) => v.id === spec.venueId);
    if (!venue) throw errors.validation("Unknown venue", { field: "venueId" });
    if (!template.venueKinds.includes(venue.kind)) throw errors.validation("This venue does not suit the template", { field: "venueId" });
    venueList = [venue];
  } else {
    venueList = nearbyVenues(ctx, template, zone, Math.max(anchor.radiusKm, ctx.cellSizeKm));
    if (venueList.length === 0) throw errors.unprocessable("NO_VENUE", "No suitable venue near that zone");
  }

  const drafts: CandidateDraft[] = [];
  for (const venue of venueList) {
    const venueZone = zoneById.get(venue.zoneId) as ZoneRow;
    const team = buildTeam(
      ctx,
      { template, venue, venueZone, start: spec.start, end, anchor, anchorRole: spec.proposerRole, maxGroupSize: null },
      rejections,
    );
    if ("reason" in team) {
      rejections[team.reason] = (rejections[team.reason] ?? 0) + 1;
      continue;
    }
    drafts.push({
      template,
      venue,
      zone: venueZone,
      scheduledStart: spec.start,
      scheduledEnd: end,
      commitmentDeadline: spec.commitmentDeadline,
      slots: team.slots,
      backupLiquidity: team.backupLiquidity,
      title: spec.title ?? `${template.title} at ${venue.name}`,
      generationScore: scoreDraft(team.slots),
    });
  }
  return { drafts: pickDiverse(drafts, 1), considered: venueList.length, feasible: drafts.length, rejections };
}

// ---------------------------------------------------------------------------------------------
// Loading the opportunity graph from the database.

export async function loadFormationContext(
  db: DbExecutor,
  args: { territoryId: string; cellSizeKm: number; mode: GuildMode | null; now: Date; commitmentWindowMs: number },
): Promise<FormationContext> {
  const [templateRows, venueRows, zoneRows, credentialRows] = await Promise.all([
    db.select().from(templates).where(and(eq(templates.status, "active"), args.mode ? eq(templates.mode, args.mode) : undefined)),
    db.select().from(venues).where(eq(venues.territoryId, args.territoryId)),
    db.select().from(zones).where(eq(zones.territoryId, args.territoryId)),
    db.select({ slug: roles.slug }).from(roles).where(eq(roles.credentialRequired, true)),
  ]);
  const zoneById = new Map(zoneRows.map((z) => [z.id, z]));

  const poolRows = await db
    .select({ intent: intents, profile: profiles })
    .from(intents)
    .innerJoin(profiles, eq(profiles.userId, intents.userId))
    .where(
      and(
        eq(intents.territoryId, args.territoryId),
        eq(intents.status, "active"),
        gt(intents.windowEnd, args.now),
        lt(intents.windowStart, new Date(args.now.getTime() + 31 * 86_400_000)),
        args.mode ? eq(intents.mode, args.mode) : undefined,
      ),
    );
  const eligibleRows = poolRows.filter((r) => r.profile.ageConfirmedAt && r.profile.onboardedAt);
  const userIds = [...new Set(eligibleRows.map((r) => r.intent.userId))];
  const roleRows = userIds.length
    ? await db.select().from(participantRoles).where(inArray(participantRoles.userId, userIds))
    : [];
  const history = await loadHistory(db, { templateSlug: "", proposerUserId: null, mode: args.mode ?? "work", zoneId: "", participantIds: userIds });
  const busyRows = await busyIntervals(db, userIds, args.now);

  // One pool entry per user: their intent with the latest-ending window.
  const byUser = new Map<string, (typeof eligibleRows)[number]>();
  for (const row of eligibleRows) {
    const prev = byUser.get(row.intent.userId);
    if (!prev || row.intent.windowEnd > prev.intent.windowEnd) byUser.set(row.intent.userId, row);
  }

  const pool: PoolMember[] = [...byUser.values()].map(({ intent, profile }) => {
    const declared = roleRows.filter((r) => r.userId === intent.userId);
    const declaredSet = new Set(declared.map((r) => r.roleSlug));
    return {
      userId: intent.userId,
      handle: profile.handle,
      intentId: intent.id,
      zone: zoneById.get(intent.zoneId) as ZoneRow,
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
    cellSizeKm: args.cellSizeKm,
    now: args.now,
    templates: templateRows,
    venues: venueRows,
    zones: zoneRows,
    pool,
    blocked: await blockedPairs(db, userIds),
    credentialRoles: new Set(credentialRows.map((r) => r.slug)),
    commitmentWindowMs: args.commitmentWindowMs,
  };
}

/** Build a pool entry for a proposer from their profile when they have no matching active intent. */
export async function proposerAsMember(
  db: DbExecutor,
  ctx: FormationContext,
  userId: string,
  window: { start: Date; end: Date },
): Promise<PoolMember> {
  const existing = ctx.pool.find((m) => m.userId === userId);
  const [profile] = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
  if (!profile || !profile.homeZoneId || !profile.onboardedAt) throw errors.onboardingRequired();
  const declared = await db.select().from(participantRoles).where(eq(participantRoles.userId, userId));
  const zone = ctx.zones.find((z) => z.id === profile.homeZoneId);
  if (!zone) throw errors.onboardingRequired();
  return {
    userId,
    handle: profile.handle,
    intentId: existing?.intentId ?? null,
    zone,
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
