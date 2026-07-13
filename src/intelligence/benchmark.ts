/**
 * Evidence from the research paper's retrospective benchmark, served from the published artifacts
 * in data/research. Files are hash-checked against the paper's manifest; calibration curves are
 * recomputed from the sanitized test predictions with equal-frequency bins (paper Figure 8).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { BenchmarkDto } from "@allora-global/shared/contracts";
import { sha256Hex } from "../platform/crypto";

const DATA_DIR = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../data/research");

const METHODS: Array<{ key: string; label: string; column: string; resultKey: string }> = [
  { key: "prevalence", label: "Late-2018 prevalence", column: "p_late_2018_prevalence_baseline", resultKey: "Late-2018 prevalence baseline" },
  { key: "organizer_rate", label: "Sequential organizer rate", column: "p_sequential_organizer_rate_baseline", resultKey: "Sequential organizer-rate baseline" },
  { key: "best_worker", label: "Best router-block worker", column: "p_best_router_block_worker", resultKey: "Best router-block worker" },
  { key: "equal", label: "Equal ensemble", column: "p_equal_ensemble", resultKey: "Equal ensemble" },
  { key: "static", label: "Static stacking", column: "p_static_stacking", resultKey: "Static stacking" },
  { key: "context", label: "Context-aware ensemble", column: "p_context_aware_ensemble", resultKey: "Context-aware ensemble" },
];

interface MethodMetrics {
  brier: number;
  brier_ci_low: number;
  brier_ci_high: number;
  log_loss: number;
  auprc: number;
  auroc: number;
  ece_10: number;
  top20_quorum_yield: number | null;
}

interface ResultsFile {
  study: string;
  dataset_doi: string;
  dataset_license: string;
  seed: number;
  truth_lag_days: number;
  primary: {
    split_counts: Record<string, number>;
    test_prevalence: number;
    test_positive: number;
    test_n: number;
    metrics: Record<string, MethodMetrics>;
    reported_brier_comparisons: Record<string, { difference_context_minus_comparator: number; bootstrap_ci_low: number; bootstrap_ci_high: number; relative_brier_skill: number; p_value: number; holm_adjusted_p: number }>;
    worker_router_brier: Record<string, number>;
    weight_summary: Record<string, { mean_weight: number; std_weight: number }>;
    effective_worker_count_mean: number;
    effective_worker_count_event_quantiles: [number, number];
    subgroups: Array<{ subgroup: string; n: number; method: string; brier: number }>;
    clone_sensitivity: Record<string, { brier: number; difference_from_no_clone: number }>;
  };
  sensitivity: Record<string, { test_positive: number; test_n: number; metrics: Record<string, MethodMetrics> }>;
  rolling_origin: Array<{ test_year: number; test_n: number; equal_brier: number; context_brier: number; difference_context_minus_equal: number }>;
  scope: { observed: string; not_observed: string };
}

function parseCsv(text: string): Array<Record<string, string>> {
  const lines = text.trim().split(/\r?\n/);
  const header = (lines.shift() ?? "").split(",");
  return lines.map((line) => {
    const cells = line.split(",");
    return Object.fromEntries(header.map((h, i) => [h, cells[i] ?? ""]));
  });
}

/** Equal-frequency reliability bins (deciles of predicted probability). */
export function equalFrequencyBins(pairs: Array<{ p: number; y: number }>, bins = 10) {
  const sorted = [...pairs].sort((a, b) => a.p - b.p);
  const out: Array<{ lower: number; upper: number; count: number; meanPredicted: number; observedRate: number }> = [];
  for (let b = 0; b < bins; b += 1) {
    const slice = sorted.slice(Math.floor((b * sorted.length) / bins), Math.floor(((b + 1) * sorted.length) / bins));
    if (slice.length === 0) continue;
    out.push({
      lower: slice[0]!.p,
      upper: slice[slice.length - 1]!.p,
      count: slice.length,
      meanPredicted: slice.reduce((a, s) => a + s.p, 0) / slice.length,
      observedRate: slice.reduce((a, s) => a + s.y, 0) / slice.length,
    });
  }
  return out;
}

let cached: BenchmarkDto | null = null;

export function loadBenchmark(): BenchmarkDto {
  if (cached) return cached;
  const read = (name: string) => readFileSync(resolve(DATA_DIR, name));
  const manifest = JSON.parse(read("empirical-artifact-manifest.json").toString("utf8")) as { files: Array<{ path: string; sha256: string }> };
  const files = ["empirical-results.json", "test-predictions.csv", "subgroup-results.csv"].map((name) => {
    const expected = manifest.files.find((f) => f.path.endsWith(`/${name}`))?.sha256 ?? "";
    const actual = sha256Hex(read(name));
    return { path: `data/research/${name}`, sha256: actual, verified: actual === expected };
  });

  const results = JSON.parse(read("empirical-results.json").toString("utf8")) as ResultsFile;
  const predictions = parseCsv(read("test-predictions.csv").toString("utf8"));
  const p = results.primary;

  const calibration: BenchmarkDto["calibration"] = {};
  for (const m of METHODS) {
    calibration[m.key] = equalFrequencyBins(predictions.map((row) => ({ p: Number(row[m.column]), y: Number(row.quorum) })));
  }

  const subgroupNames = [...new Set(p.subgroups.map((s) => s.subgroup))];
  const methodKeyFor = (label: string) => METHODS.find((m) => m.resultKey === label)?.key ?? label;

  const thresholdRow = (threshold: number, positives: number, total: number, metrics: Record<string, MethodMetrics>) => ({
    threshold,
    positives,
    total,
    equal: metrics["Equal ensemble"]!.brier,
    static: metrics["Static stacking"]!.brier,
    context: metrics["Context-aware ensemble"]!.brier,
  });

  cached = {
    study: results.study,
    datasetDoi: results.dataset_doi,
    datasetLicense: results.dataset_license,
    seed: results.seed,
    truthLagDays: results.truth_lag_days,
    split: p.split_counts,
    testPrevalence: p.test_prevalence,
    methods: METHODS.map((m) => {
      const r = p.metrics[m.resultKey]!;
      return {
        key: m.key,
        label: m.label,
        brier: r.brier,
        brierCi: [r.brier_ci_low, r.brier_ci_high] as [number, number],
        logLoss: r.log_loss,
        auprc: r.auprc,
        auroc: r.auroc,
        ece: r.ece_10,
        top20Yield: r.top20_quorum_yield,
      };
    }),
    comparisons: Object.entries(p.reported_brier_comparisons).map(([comparator, c]) => ({
      comparator,
      difference: c.difference_context_minus_comparator,
      ci: [c.bootstrap_ci_low, c.bootstrap_ci_high] as [number, number],
      relativeSkill: c.relative_brier_skill,
      p: c.p_value,
      pHolm: c.holm_adjusted_p,
    })),
    workers: Object.entries(p.weight_summary).map(([name, w]) => ({
      name,
      routerBrier: p.worker_router_brier[name] ?? Number.NaN,
      meanWeight: w.mean_weight,
      weightSd: w.std_weight,
    })),
    effectiveWorkers: { mean: p.effective_worker_count_mean, p025: p.effective_worker_count_event_quantiles[0], p975: p.effective_worker_count_event_quantiles[1] },
    subgroups: subgroupNames.map((name) => {
      const rows = p.subgroups.filter((s) => s.subgroup === name);
      return { subgroup: name, n: rows[0]?.n ?? 0, values: Object.fromEntries(rows.map((r) => [methodKeyFor(r.method), r.brier])) };
    }),
    calibration,
    rollingOrigin: results.rolling_origin.map((r) => ({
      testYear: r.test_year,
      n: r.test_n,
      equalBrier: r.equal_brier,
      contextBrier: r.context_brier,
      difference: r.difference_context_minus_equal,
    })),
    thresholds: [
      thresholdRow(3, results.sensitivity["3"]!.test_positive, results.sensitivity["3"]!.test_n, results.sensitivity["3"]!.metrics),
      thresholdRow(5, p.test_positive, p.test_n, p.metrics),
      thresholdRow(10, results.sensitivity["10"]!.test_positive, results.sensitivity["10"]!.test_n, results.sensitivity["10"]!.metrics),
    ],
    cloneSensitivity: Object.entries(p.clone_sensitivity).map(([clones, c]) => ({ clones: Number(clones), brier: c.brier, difference: c.difference_from_no_clone })),
    scope: { observed: results.scope.observed, notObserved: results.scope.not_observed },
    provenance: { files, source: "Allora Global research paper v1.0, results/empirical (OSF EHA4R, CC BY-SA 4.0)" },
  };
  return cached;
}
