/** More than this many people on one point are drawn as a single group. */
export const CLUSTER_LIMIT = 10;

export interface GeoPoint {
  lon: number;
  lat: number;
}

export interface PointGroup<T> {
  lon: number;
  lat: number;
  items: T[];
  clustered: boolean;
}

/**
 * Cell size in degrees. Zoomed out, a city block is one point.
 * Zoomed to a street, the same people fall into separate cells.
 */
export function clusterCellDegrees(zoom: number): number {
  const clamped = Math.max(0, Math.min(22, zoom));
  return 40 / 2 ** clamped;
}

/** Group points that land in the same cell. A cell becomes one group only above the limit. */
export function groupPoints<T extends GeoPoint>(items: readonly T[], zoom: number, limit = CLUSTER_LIMIT): PointGroup<T>[] {
  const size = clusterCellDegrees(zoom);
  const cells = new Map<string, T[]>();
  for (const item of items) {
    const key = `${Math.floor(item.lon / size)}:${Math.floor(item.lat / size)}`;
    const list = cells.get(key);
    if (list) list.push(item);
    else cells.set(key, [item]);
  }
  const groups: PointGroup<T>[] = [];
  for (const list of cells.values()) {
    if (list.length > limit) {
      const lon = list.reduce((sum, item) => sum + item.lon, 0) / list.length;
      const lat = list.reduce((sum, item) => sum + item.lat, 0) / list.length;
      groups.push({ lon, lat, items: list, clustered: true });
    } else {
      for (const item of list) groups.push({ lon: item.lon, lat: item.lat, items: [item], clustered: false });
    }
  }
  return groups;
}
