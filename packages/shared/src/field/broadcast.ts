const MIN_DWELL_MS = 4_200;
const MAX_DWELL_MS = 14_000;
const TARGET_MEDIAN_MS = 7_000;

function median(values: number[]): number {
  const ordered = [...values].sort((a, b) => a - b);
  return ordered[Math.floor(ordered.length / 2)] ?? TARGET_MEDIAN_MS;
}

/**
 * How long each story stays on screen, in the same order as `times`.
 * The hold follows the real gap between events, scaled so a typical gap is
 * about seven seconds and a burst stays short. It is not one fixed interval.
 */
export function broadcastDwells(times: readonly number[]): number[] {
  const sorted = times.filter((time) => Number.isFinite(time));
  if (sorted.length === 0) return [];
  if (sorted.length === 1) return [TARGET_MEDIAN_MS];
  const gaps: number[] = [];
  for (let index = 1; index < sorted.length; index += 1) gaps.push(Math.max(1, sorted[index]! - sorted[index - 1]!));
  const typical = median(gaps);
  const scale = (gap: number) => Math.round(Math.min(MAX_DWELL_MS, Math.max(MIN_DWELL_MS, (TARGET_MEDIAN_MS * gap) / typical)));
  return [scale(typical), ...gaps.map(scale)];
}

/** When to ask the feeds again, from the recent spacing of events rather than a constant poll. */
export function refreshAfterMs(times: readonly number[]): number {
  const sorted = [...times].filter((time) => Number.isFinite(time)).sort((a, b) => a - b);
  if (sorted.length < 2) return 120_000;
  const gaps: number[] = [];
  for (let index = 1; index < sorted.length; index += 1) gaps.push(Math.max(1, sorted[index]! - sorted[index - 1]!));
  return Math.round(Math.min(8 * 60_000, Math.max(45_000, median(gaps) / 6)));
}
