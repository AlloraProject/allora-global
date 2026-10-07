export const AUDIENCES = ["everyone", "members", "following", "nobody"] as const;
export type Audience = (typeof AUDIENCES)[number];

export const LOCATION_PRECISION = ["exact", "city", "state", "hidden"] as const;
export type LocationPrecision = (typeof LOCATION_PRECISION)[number];

export interface PrivacySettings {
  profile: "everyone" | "members";
  messages: Audience;
  offers: Audience;
  location: LocationPrecision;
  showOnEarth: boolean;
  showCalls: boolean;
  showActivity: boolean;
  showPhone: boolean;
  searchable: boolean;
}

export const DEFAULT_PRIVACY: PrivacySettings = {
  profile: "everyone",
  messages: "members",
  offers: "members",
  location: "city",
  showOnEarth: true,
  showCalls: true,
  showActivity: true,
  showPhone: false,
  searchable: true,
};

export interface NotificationSettings {
  follows: boolean;
  offers: boolean;
  rsvps: boolean;
  calls: boolean;
  groups: boolean;
  badges: boolean;
  messages: boolean;
  digest: "off" | "daily" | "weekly";
}

export const DEFAULT_NOTIFICATIONS: NotificationSettings = {
  follows: true,
  offers: true,
  rsvps: true,
  calls: true,
  groups: true,
  badges: true,
  messages: true,
  digest: "weekly",
};

/** Coordinates rounded to the precision the member chose before anyone else sees them. */
export function coarsen(lat: number, lon: number, precision: LocationPrecision): { lat: number; lon: number } | null {
  if (precision === "hidden") return null;
  const step = precision === "exact" ? 0.001 : precision === "city" ? 0.05 : 0.5;
  return { lat: Math.round(lat / step) * step, lon: Math.round(lon / step) * step };
}
