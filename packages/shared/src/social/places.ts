/** Real places. Everything location-shaped in the product is a US state, a city in it, and optionally a street or spot. */

export interface UsState {
  code: string;
  name: string;
}

export const US_STATE_LIST: readonly UsState[] = [
  ["AL", "Alabama"],
  ["AK", "Alaska"],
  ["AZ", "Arizona"],
  ["AR", "Arkansas"],
  ["CA", "California"],
  ["CO", "Colorado"],
  ["CT", "Connecticut"],
  ["DE", "Delaware"],
  ["DC", "District of Columbia"],
  ["FL", "Florida"],
  ["GA", "Georgia"],
  ["HI", "Hawaii"],
  ["ID", "Idaho"],
  ["IL", "Illinois"],
  ["IN", "Indiana"],
  ["IA", "Iowa"],
  ["KS", "Kansas"],
  ["KY", "Kentucky"],
  ["LA", "Louisiana"],
  ["ME", "Maine"],
  ["MD", "Maryland"],
  ["MA", "Massachusetts"],
  ["MI", "Michigan"],
  ["MN", "Minnesota"],
  ["MS", "Mississippi"],
  ["MO", "Missouri"],
  ["MT", "Montana"],
  ["NE", "Nebraska"],
  ["NV", "Nevada"],
  ["NH", "New Hampshire"],
  ["NJ", "New Jersey"],
  ["NM", "New Mexico"],
  ["NY", "New York"],
  ["NC", "North Carolina"],
  ["ND", "North Dakota"],
  ["OH", "Ohio"],
  ["OK", "Oklahoma"],
  ["OR", "Oregon"],
  ["PA", "Pennsylvania"],
  ["RI", "Rhode Island"],
  ["SC", "South Carolina"],
  ["SD", "South Dakota"],
  ["TN", "Tennessee"],
  ["TX", "Texas"],
  ["UT", "Utah"],
  ["VT", "Vermont"],
  ["VA", "Virginia"],
  ["WA", "Washington"],
  ["WV", "West Virginia"],
  ["WI", "Wisconsin"],
  ["WY", "Wyoming"],
].map(([code, name]) => ({ code: code!, name: name! }));

const BY_CODE: ReadonlyMap<string, UsState> = new Map(US_STATE_LIST.map((state) => [state.code, state]));
const BY_NAME: ReadonlyMap<string, UsState> = new Map(US_STATE_LIST.map((state) => [state.name.toLowerCase(), state]));

/** Accepts a full name ("New York") or a postal code ("NY"). */
export function findState(value: string | null | undefined): UsState | null {
  if (!value) return null;
  const text = value.trim();
  return BY_CODE.get(text.toUpperCase()) ?? BY_NAME.get(text.toLowerCase()) ?? null;
}

export interface PlaceRef {
  /** Full state name, e.g. "New York". */
  state: string;
  city: string;
  /** A street, address or named spot inside the city, when the member chose one. */
  street: string | null;
  lat: number;
  lon: number;
}

/** "Bedford Ave, Brooklyn, New York", or "Brooklyn, New York" without a street. */
export function placeLabel(place: { state: string; city: string; street?: string | null }, detail: "street" | "city" = "street"): string {
  const area = `${place.city}, ${place.state}`;
  return detail === "street" && place.street ? `${place.street}, ${area}` : area;
}

/** "Brooklyn, NY": the short form used on cards. */
export function placeShort(place: { state: string | null; city: string | null }): string {
  const code = findState(place.state)?.code ?? place.state ?? "";
  return [place.city, code].filter(Boolean).join(", ");
}

const EARTH_KM = 6371.0088;
const rad = (degrees: number) => (degrees * Math.PI) / 180;

/** Great-circle distance in kilometres. */
export function haversineKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const dLat = rad(bLat - aLat);
  const dLon = rad(bLon - aLon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The point reached by travelling `km` from a start on a compass bearing. */
export function destinationPoint(lat: number, lon: number, bearingDegrees: number, km: number): { lat: number; lon: number } {
  const angular = km / EARTH_KM;
  const bearing = rad(bearingDegrees);
  const lat1 = rad(lat);
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(angular) + Math.cos(lat1) * Math.sin(angular) * Math.cos(bearing));
  const lon2 = rad(lon) + Math.atan2(Math.sin(bearing) * Math.sin(angular) * Math.cos(lat1), Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2));
  return { lat: (lat2 * 180) / Math.PI, lon: ((((lon2 * 180) / Math.PI + 540) % 360) - 180) };
}
