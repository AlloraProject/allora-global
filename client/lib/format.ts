import { ASSETS, formatUnits, MODE_LABELS, type AssetCode, type GuildMode } from "@allora-global/shared/domain";
import { zoneForState, zoneOffsetMinutes } from "@allora-global/shared/social";

export const pct = (v: number | null | undefined, digits = 0) => (v === null || v === undefined || Number.isNaN(v) ? "–" : `${(v * 100).toFixed(digits)}%`);

export const fixed = (v: number | null | undefined, digits = 3) => (v === null || v === undefined || Number.isNaN(v) ? "–" : v.toFixed(digits));

export function amount(base: string | null | undefined, asset: AssetCode, digits = 4): string {
  if (base === null || base === undefined) return "–";
  return `${formatUnits(base, ASSETS[asset].decimals, digits)} ${ASSETS[asset].symbol}`;
}

export const modeLabel = (mode: GuildMode) => MODE_LABELS[mode];

export function shortAddress(address: string | null | undefined, head = 10, tail = 6): string {
  if (!address) return "–";
  return address.length <= head + tail + 1 ? address : `${address.slice(0, head)}…${address.slice(-tail)}`;
}

export function shortHash(hash: string | null | undefined, n = 10): string {
  if (!hash) return "–";
  return hash.length > n * 2 ? `${hash.slice(0, n)}…${hash.slice(-4)}` : hash;
}

const dateTime = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const timeOnly = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });

export const when = (iso: string | null | undefined) => (iso ? dateTime.format(new Date(iso)) : "–");
export const clock = (iso: string | null | undefined) => (iso ? timeOnly.format(new Date(iso)) : "–");

export function relative(iso: string, now = Date.now()): string {
  const diff = new Date(iso).getTime() - now;
  const abs = Math.abs(diff);
  const units: Array<[number, Intl.RelativeTimeFormatUnit]> = [
    [86_400_000, "day"],
    [3_600_000, "hour"],
    [60_000, "minute"],
    [1_000, "second"],
  ];
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  for (const [ms, unit] of units) {
    if (abs >= ms || unit === "second") return rtf.format(Math.round(diff / ms), unit);
  }
  return "now";
}

export const titleCase = (s: string) => s.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });

export const day = (iso: string) => dayFormat.format(new Date(iso));

/** "in 3h", "in 2d", "12m ago": short distance to a moment. */
export function until(iso: string, now = Date.now()): string {
  const diff = new Date(iso).getTime() - now;
  const abs = Math.abs(diff);
  const text = abs < 3_600_000 ? `${Math.max(1, Math.round(abs / 60_000))}m` : abs < 86_400_000 ? `${Math.round(abs / 3_600_000)}h` : `${Math.round(abs / 86_400_000)}d`;
  return diff >= 0 ? `in ${text}` : `${text} ago`;
}

/**
 * Day and clock for a plan in the place it happens. In-person plans in a known state use that
 * state's zone and name it ("PST") when it differs from the viewer's; online plans use the viewer's.
 */
export function eventTime(iso: string, place: { state: string | null; online: boolean }): { day: string; clock: string; zone: string } {
  const date = new Date(iso);
  const zone = place.online ? null : zoneForState(place.state);
  const timeZone = zone ?? undefined;
  const dayText = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", timeZone }).format(date);
  const clockText = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", timeZone }).format(date);
  const sameAsViewer = !zone || zoneOffsetMinutes(zone, date) === -date.getTimezoneOffset();
  const zoneText = sameAsViewer ? "" : (new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "short" }).formatToParts(date).find((part) => part.type === "timeZoneName")?.value ?? "");
  return { day: dayText, clock: clockText, zone: zoneText };
}

const KM_PER_MILE = 1.609344;
export const kmToMiles = (km: number) => km / KM_PER_MILE;
export const milesToKm = (mi: number) => Math.round(mi * KM_PER_MILE * 100) / 100;

/** Distances are stored in kilometres and shown in miles: "0.5 mi", "3 mi", "25 mi". */
export function miles(km: number): string {
  const mi = kmToMiles(km);
  return `${mi < 10 ? Math.round(mi * 2) / 2 : Math.round(mi)} mi`;
}

export const compact = (n: number) => new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(n);

export const signed = (n: number) => `${n > 0 ? "+" : ""}${n}`;
