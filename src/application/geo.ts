/**
 * Geometry for matching on real places (research paper §2.4, Eq. 2.2). Distances are great-circle
 * kilometres between where a member asked to meet and where a group would meet. Discovery stays
 * coarse: only the city is shown before a group forms; the exact spot goes to committed members.
 */
import { destinationPoint, haversineKm } from "@allora-global/shared/social";
import { seededUniform } from "@allora-global/shared/synthesis";

export interface GeoPoint {
  lat: number;
  lon: number;
}

/** Bandwidth ℓ of the exponential distance-decay kernel K(d) = e^{−d/ℓ}. */
export const LIQUIDITY_BANDWIDTH_KM = 3;

/** Furthest an ask can be from the asker and still be loaded into the matching pool. */
export const POOL_REACH_KM = 80;

export function distanceKm(a: GeoPoint, b: GeoPoint): number {
  return haversineKm(a.lat, a.lon, b.lat, b.lon);
}

/** c_ij(x): compatibility decays smoothly once a meeting place lies beyond a member's travel radius. */
export function travelCompatibility(km: number, radiusKm: number): number {
  if (km <= radiusKm) return 1;
  return Math.exp(-(km - radiusKm) / LIQUIDITY_BANDWIDTH_KM);
}

/**
 * Practice partners have no address of their own. Each sits at a fixed bearing from whoever is
 * asking, somewhere between a tenth and nine tenths of the distance they are willing to travel.
 * So a partner is always within reach of you, wherever you are, and some are closer than others.
 */
export function roamingPoint(origin: GeoPoint, userId: string, radiusKm: number): GeoPoint {
  const bearing = seededUniform(`roam:bearing:${userId}`) * 360;
  const km = radiusKm * (0.1 + 0.8 * seededUniform(`roam:distance:${userId}`));
  return destinationPoint(origin.lat, origin.lon, bearing, km);
}

/** A latitude/longitude box around a point, used to narrow a query before exact distances. */
export function boundingBox(origin: GeoPoint, km: number): { minLat: number; maxLat: number; minLon: number; maxLon: number } {
  const dLat = km / 110.574;
  const dLon = km / (111.32 * Math.max(0.2, Math.cos((origin.lat * Math.PI) / 180)));
  return { minLat: origin.lat - dLat, maxLat: origin.lat + dLat, minLon: origin.lon - dLon, maxLon: origin.lon + dLon };
}

/** Local density on a 1 (sparse) to 4 (dense) scale from the effective nearby supply n_eff. */
export function densityBucket(nEff: number): number {
  if (nEff < 1.5) return 1;
  if (nEff < 4) return 2;
  if (nEff < 8) return 3;
  return 4;
}

/** A coarse cell (about 2 km) around a point: enough to tell neighbourhoods apart, never an address. */
export function coarseCell(point: GeoPoint): string {
  return `${(Math.round(point.lat * 50) / 50).toFixed(2)},${(Math.round(point.lon * 50) / 50).toFixed(2)}`;
}
