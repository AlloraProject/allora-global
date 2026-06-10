/**
 * Opportunity graph geometry and local liquidity (research paper §2.4, Eq. 2.2).
 * Discovery is coarse by design: zones are hexagonal cells and exact meeting points stay hidden
 * until a guild forms (paper §6.3).
 */
import { and, eq, gt, inArray, sql } from "drizzle-orm";
import { GUILD_MODES, type GuildMode } from "@allora-global/shared/domain";
import type { TerritoryDto, ZoneDto } from "@allora-global/shared/contracts";
import { betaPosterior, distanceKernel } from "@allora-global/shared/synthesis";
import type { DbExecutor } from "../platform/db/client";
import { candidates, intents, outcomes, participantRoles, territories, venues, zones } from "../platform/db/schema";
import { errors } from "../platform/errors";

/** Bandwidth ℓ of the exponential distance-decay kernel K(d) = e^{−d/ℓ}. */
export const LIQUIDITY_BANDWIDTH_KM = 1.5;

export interface ZoneGeometry {
  id: string;
  q: number;
  r: number;
}

/** Hex distance in cells between axial coordinates. */
export function hexDistance(a: ZoneGeometry, b: ZoneGeometry): number {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

export function zoneDistanceKm(a: ZoneGeometry, b: ZoneGeometry, cellSizeKm: number): number {
  return hexDistance(a, b) * cellSizeKm;
}

/** c_ij(x): compatibility decays smoothly once a venue lies beyond a participant's travel radius. */
export function travelCompatibility(distanceKm: number, radiusKm: number): number {
  if (distanceKm <= radiusKm) return 1;
  return Math.exp(-(distanceKm - radiusKm) / LIQUIDITY_BANDWIDTH_KM);
}

export function activityBucket(count: number): ZoneDto["activityBucket"] {
  if (count === 0) return "none";
  if (count < 3) return "few";
  if (count < 8) return "some";
  return "many";
}

export async function loadTerritory(db: DbExecutor, slug?: string) {
  const rows = slug
    ? await db.select().from(territories).where(eq(territories.slug, slug)).limit(1)
    : await db.select().from(territories).orderBy(territories.createdAt).limit(1);
  const territory = rows[0];
  if (!territory) throw errors.notFound("Territory");
  const zoneRows = await db.select().from(zones).where(eq(zones.territoryId, territory.id));
  return { territory, zones: zoneRows };
}

export async function getZone(db: DbExecutor, zoneId: string) {
  const [zone] = await db.select().from(zones).where(eq(zones.id, zoneId)).limit(1);
  if (!zone) throw errors.notFound("Zone");
  return zone;
}

/**
 * n_eff for every zone and mode: Σ_j K(d) 𝕀(available) q_j c_j over active intents, where q_j is
 * the participant's best role reputation (Beta posterior mean) and c_j their travel compatibility.
 */
export async function computeTerritoryDto(db: DbExecutor, slug: string | undefined, now: Date): Promise<TerritoryDto> {
  const { territory, zones: zoneRows } = await loadTerritory(db, slug);
  const zoneById = new Map(zoneRows.map((z) => [z.id, z]));
  const activeIntents = await db
    .select({
      userId: intents.userId,
      mode: intents.mode,
      zoneId: intents.zoneId,
      radiusKm: intents.radiusKm,
      windowEnd: intents.windowEnd,
    })
    .from(intents)
    .where(and(eq(intents.territoryId, territory.id), eq(intents.status, "active"), gt(intents.windowEnd, now)));

  const userIds = [...new Set(activeIntents.map((i) => i.userId))];
  const reputation = new Map<string, number>();
  if (userIds.length > 0) {
    const roleRows = await db
      .select({ userId: participantRoles.userId, successes: participantRoles.successes, failures: participantRoles.failures })
      .from(participantRoles)
      .where(inArray(participantRoles.userId, userIds));
    for (const row of roleRows) {
      const quality = betaPosterior(row.successes, row.failures).mean;
      reputation.set(row.userId, Math.max(reputation.get(row.userId) ?? 0, quality));
    }
  }

  const zoneDtos: ZoneDto[] = zoneRows.map((zone) => {
    const byMode = Object.fromEntries(GUILD_MODES.map((m) => [m, 0])) as Record<GuildMode, number>;
    let count = 0;
    for (const intent of activeIntents) {
      const home = zoneById.get(intent.zoneId);
      if (!home) continue;
      const distance = zoneDistanceKm(zone, home, territory.cellSizeKm);
      const contribution =
        distanceKernel(distance, LIQUIDITY_BANDWIDTH_KM) *
        (reputation.get(intent.userId) ?? 0.5) *
        travelCompatibility(distance, intent.radiusKm);
      byMode[intent.mode] += contribution;
      if (intent.zoneId === zone.id) count += 1;
    }
    const total = GUILD_MODES.reduce((acc, m) => acc + byMode[m], 0);
    return {
      id: zone.id,
      code: zone.code,
      name: zone.name,
      kind: zone.kind,
      q: zone.q,
      r: zone.r,
      liquidity: {
        total: round(total),
        byMode: Object.fromEntries(GUILD_MODES.map((m) => [m, round(byMode[m])])) as Record<GuildMode, number>,
      },
      activityBucket: activityBucket(count),
    };
  });

  const venueRows = await db.select().from(venues).where(eq(venues.territoryId, territory.id));
  const [counts] = await db
    .select({
      open: sql<number>`count(*) filter (where ${candidates.status} = 'open' and ${candidates.isSimulated} = false)`,
      formed: sql<number>`count(*) filter (where ${candidates.status} in ('formed','completed') and ${candidates.isSimulated} = false)`,
    })
    .from(candidates)
    .where(eq(candidates.territoryId, territory.id));
  const [resolved] = await db
    .select({ n: sql<number>`count(*)` })
    .from(outcomes)
    .where(eq(outcomes.status, "final"));

  return {
    id: territory.id,
    slug: territory.slug,
    name: territory.name,
    description: territory.description,
    cellSizeKm: territory.cellSizeKm,
    isDemo: territory.isDemo,
    zones: zoneDtos,
    venues: venueRows.map((v) => ({
      id: v.id,
      zoneId: v.zoneId,
      name: v.name,
      kind: v.kind,
      capacity: v.capacity,
      riskTier: v.riskTier,
      isPublic: v.isPublic,
      accessibility: v.accessibility,
    })),
    totals: {
      activeIntentsBucket: activityBucket(activeIntents.length),
      openGuilds: Number(counts?.open ?? 0),
      formedGuilds: Number(counts?.formed ?? 0),
      resolvedOutcomes: Number(resolved?.n ?? 0),
    },
    liquidityBandwidthKm: LIQUIDITY_BANDWIDTH_KM,
  };
}

/** Zone density quartile (1 = sparsest, 4 = densest) by total liquidity, used as forecaster context. */
export function densityQuartiles(zonesWithLiquidity: Array<{ id: string; total: number }>): Map<string, number> {
  const sorted = [...zonesWithLiquidity].sort((a, b) => a.total - b.total);
  const result = new Map<string, number>();
  sorted.forEach((z, idx) => result.set(z.id, Math.min(4, Math.floor((idx / Math.max(1, sorted.length)) * 4) + 1)));
  return result;
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}
