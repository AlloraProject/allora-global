/**
 * A point on a sphere whose texture is a standard equirectangular Earth
 * (left edge longitude -180, top edge latitude 90). Matches Three.js SphereGeometry UVs.
 */
export function earthPosition(lat: number, lon: number, radius = 1): [number, number, number] {
  const polar = ((90 - lat) * Math.PI) / 180;
  const azimuth = ((lon + 180) * Math.PI) / 180;
  const sinPolar = Math.sin(polar);
  return [-radius * Math.cos(azimuth) * sinPolar, radius * Math.cos(polar), radius * Math.sin(azimuth) * sinPolar];
}

export function zoomForEarthDistance(distance: number): number {
  if (distance > 2.6) return 3;
  if (distance > 1.9) return 6;
  if (distance > 1.5) return 9;
  if (distance > 1.28) return 13;
  return 16;
}
