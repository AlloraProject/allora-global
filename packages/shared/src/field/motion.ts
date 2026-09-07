/** Street zoom. Below this, movement is not returned and not drawn. */
export const ROAD_ZOOM = 15.2;

/** Below this, the map shows state totals instead of individual people. */
export const INDIVIDUAL_ZOOM = 7;

/**
 * A street-level request that still covers a huge area does not receive routes.
 * 0.25 degrees is about 28 km, wider than a neighborhood and narrower than a state.
 */
export const MAX_REVEAL_SPAN_DEGREES = 0.25;

/** Shared clock for published routes so every viewer sees the same place on the road. */
export const MOTION_EPOCH_MS = Date.UTC(2026, 0, 1);

/** Preferred walking speed, about 5.1 km/h. */
export const WALK_MPS = 1.42;
/** Comfortable urban cycling, 18 km/h. */
export const CYCLE_MPS = 5;
/** Urban driving in traffic, 45 km/h. This is not a freeway speed. */
export const DRIVE_MPS = 12.5;

export type MotionMode = "walk" | "cycle" | "drive";

/** Longitude, latitude. */
export type LngLat = [number, number];

const EARTH_M = 6_371_008.8;

export function haversineMeters(a: LngLat, b: LngLat): number {
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface PathMetric {
  cumulative: number[];
  total: number;
}

export function measurePath(path: readonly LngLat[]): PathMetric {
  const cumulative = [0];
  for (let i = 1; i < path.length; i += 1) {
    cumulative.push((cumulative[i - 1] ?? 0) + haversineMeters(path[i - 1]!, path[i]!));
  }
  return { cumulative, total: cumulative[cumulative.length - 1] ?? 0 };
}

export function motionIsRevealed(zoom: number, spanDegrees: number): boolean {
  return zoom >= ROAD_ZOOM && spanDegrees > 0 && spanDegrees <= MAX_REVEAL_SPAN_DEGREES;
}

export function positionAlong(path: readonly LngLat[], metric: PathMetric, distanceMeters: number): LngLat {
  const first = path[0];
  if (!first) return [0, 0];
  if (path.length < 2 || metric.total <= 0) return first;
  const distance = ((distanceMeters % metric.total) + metric.total) % metric.total;
  let index = 1;
  while (index < metric.cumulative.length - 1 && (metric.cumulative[index] ?? 0) < distance) index += 1;
  const start = metric.cumulative[index - 1] ?? 0;
  const end = metric.cumulative[index] ?? start;
  const span = end - start;
  const t = span <= 0 ? 0 : (distance - start) / span;
  const from = path[index - 1] ?? first;
  const to = path[index] ?? from;
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
}

/** Where a published route is at `nowMs`, looping the road at a constant realistic speed. */
export function positionAtTime(path: readonly LngLat[], speedMps: number, nowMs: number, epochMs = MOTION_EPOCH_MS): LngLat {
  const metric = measurePath(path);
  const elapsedSeconds = Math.max(0, (nowMs - epochMs) / 1000);
  return positionAlong(path, metric, elapsedSeconds * speedMps);
}

export function speedLabel(mode: MotionMode, metersPerSecond: number): string {
  const kmh = (metersPerSecond * 3.6).toFixed(1);
  const verb = mode === "walk" ? "Walking" : mode === "cycle" ? "Cycling" : "Driving";
  return `${verb} · ${kmh} km/h`;
}
