/**
 * Chance that a meetup reaches its minimum by the RSVP deadline.
 * Four workers each infer a probability; their weights come from how well each one scored on
 * meetups that already resolved, in the spirit of Allora's loss-weighted synthesis.
 */
export const CALL_MIN = 0.01;
export const CALL_MAX = 0.99;

export function clampProbability(p: number, low = CALL_MIN, high = CALL_MAX): number {
  if (!Number.isFinite(p)) return 0.5;
  return Math.min(high, Math.max(low, p));
}

export function brier(p: number, happened: boolean): number {
  const o = happened ? 1 : 0;
  return (p - o) ** 2;
}

/** Foresight for one call: how much better (or worse) it scored than the network did when the call was made. */
export function callPoints(call: number, network: number, happened: boolean): number {
  return Math.round(1000 * (brier(clampProbability(network), happened) - brier(clampProbability(call), happened)));
}

const logit = (p: number) => Math.log(p / (1 - p));
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

export const FORECAST_WORKERS = [
  { key: "momentum", label: "RSVP momentum" },
  { key: "track", label: "Host track record" },
  { key: "crowd", label: "Crowd calls" },
  { key: "base", label: "Similar plans" },
] as const;

export type WorkerKey = (typeof FORECAST_WORKERS)[number]["key"];

export interface MeetupSignals {
  going: number;
  maybe: number;
  minGoing: number;
  capacity: number;
  hoursOpen: number;
  hoursLeft: number;
  hostHosted: number;
  hostHappened: number;
  /** Share of resolved meetups in this mode that happened. */
  baseRate: number;
  calls: readonly number[];
}

export interface WorkerScore {
  /** Sum of Brier losses on resolved meetups. */
  loss: number;
  count: number;
}

export interface WorkerForecast {
  key: WorkerKey;
  label: string;
  probability: number;
  weight: number;
}

export interface MeetupForecast {
  probability: number;
  low: number;
  high: number;
  workers: WorkerForecast[];
}

/**
 * Projects RSVPs at the deadline. Arrivals slow down as a plan ages, so the remaining window is
 * discounted, and the observed rate is blended with a prior of "the minimum fills over three days".
 */
function momentum(s: MeetupSignals): number {
  const need = s.minGoing - s.going;
  if (s.hoursLeft <= 0) return need <= 0 ? 0.99 : 0.01;
  if (need <= 0) return 0.96;
  const priorHours = 12;
  const priorRate = s.minGoing / 72;
  const joined = Math.max(0, s.going - 1) + 0.5 * s.maybe;
  const rate = (joined + priorRate * priorHours) / (Math.max(0, s.hoursOpen) + priorHours);
  const window = s.hoursLeft / (1 + s.hoursLeft / 24);
  const expected = rate * window + 0.35 * s.maybe;
  return clampProbability(sigmoid((1.6 * (expected - need)) / Math.sqrt(need + 1)), 0.03, 0.97);
}

function track(s: MeetupSignals): number {
  const prior = 2;
  return clampProbability((s.hostHappened + prior * s.baseRate) / (s.hostHosted + prior), 0.05, 0.95);
}

function crowd(s: MeetupSignals): number | null {
  if (s.calls.length === 0) return null;
  const mean = s.calls.reduce((sum, p) => sum + logit(clampProbability(p)), 0) / s.calls.length;
  return clampProbability(sigmoid(mean), 0.03, 0.97);
}

function base(s: MeetupSignals): number {
  const fill = s.minGoing > 0 ? Math.min(1.5, s.going / s.minGoing) : 1;
  return clampProbability(sigmoid(logit(clampProbability(s.baseRate, 0.05, 0.95)) + 1.4 * (fill - 0.5)), 0.04, 0.96);
}

/** Weight from a worker's average loss, shrunk toward the coin-flip loss of 0.25 until it has history. */
export function workerWeight(score: WorkerScore | undefined, eta = 8): number {
  const shrink = 4;
  const average = ((score?.loss ?? 0) + 0.25 * shrink) / ((score?.count ?? 0) + shrink);
  return Math.exp(-eta * average);
}

export function forecastMeetup(signals: MeetupSignals, scores: Partial<Record<WorkerKey, WorkerScore>> = {}): MeetupForecast {
  const raw: Array<[WorkerKey, number | null]> = [
    ["momentum", momentum(signals)],
    ["track", track(signals)],
    ["crowd", crowd(signals)],
    ["base", base(signals)],
  ];
  const workers: WorkerForecast[] = [];
  for (const [key, probability] of raw) {
    if (probability === null) continue;
    let weight = workerWeight(scores[key]);
    if (key === "crowd") weight *= Math.min(1, Math.sqrt(signals.calls.length) / 3);
    if (key === "momentum") weight *= 1.5;
    workers.push({ key, label: FORECAST_WORKERS.find((w) => w.key === key)!.label, probability, weight });
  }
  const total = workers.reduce((sum, w) => sum + w.weight, 0);
  for (const worker of workers) worker.weight = worker.weight / total;
  const combined = sigmoid(workers.reduce((sum, w) => sum + w.weight * logit(w.probability), 0));
  const spread = Math.sqrt(workers.reduce((sum, w) => sum + w.weight * (w.probability - combined) ** 2, 0));
  const probability = signals.hoursLeft <= 0 ? (signals.going >= signals.minGoing ? 1 : 0) : clampProbability(combined, 0.02, 0.98);
  return {
    probability,
    low: Math.max(0, probability - 1.5 * spread),
    high: Math.min(1, probability + 1.5 * spread),
    workers,
  };
}
