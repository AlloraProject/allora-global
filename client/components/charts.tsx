/**
 * Small SVG charts. Every chart has a text alternative; values are always also shown as numbers.
 */
import clsx from "clsx";

export interface BarDatum {
  label: string;
  value: number;
  ci?: [number, number];
  highlight?: boolean;
  note?: string;
}

/** Horizontal bars with optional confidence-interval whiskers; `lowerIsBetter` only affects the caption. */
export function BarList({ data, min, max, format, caption, lowerIsBetter }: { data: BarDatum[]; min?: number; max?: number; format: (v: number) => string; caption?: string; lowerIsBetter?: boolean }) {
  const lo = min ?? Math.min(...data.map((d) => d.ci?.[0] ?? d.value)) * 0.95;
  const hi = max ?? Math.max(...data.map((d) => d.ci?.[1] ?? d.value)) * 1.02;
  const x = (v: number) => ((v - lo) / Math.max(1e-12, hi - lo)) * 100;
  return (
    <figure className="flex flex-col gap-2">
      <ul className="flex flex-col gap-2">
        {data.map((d) => (
          <li key={d.label} className="grid grid-cols-[minmax(0,10rem)_1fr_4.5rem] items-center gap-3 text-xs">
            <span className={clsx("truncate", d.highlight ? "font-medium text-fog-50" : "text-fog-300")} title={d.label}>
              {d.label}
            </span>
            <div className="relative h-3 rounded-full bg-ink-800" aria-hidden="true">
              <div className={clsx("absolute inset-y-0 left-0 rounded-full", d.highlight ? "bg-signal-400" : "bg-ink-500")} style={{ width: `${Math.max(0, Math.min(100, x(d.value)))}%` }} />
              {d.ci && (
                <div className="absolute top-1/2 h-px -translate-y-1/2 bg-fog-100" style={{ left: `${x(d.ci[0])}%`, width: `${Math.max(0.5, x(d.ci[1]) - x(d.ci[0]))}%` }}>
                  <span className="absolute -top-1 left-0 h-2.5 w-px bg-fog-100" />
                  <span className="absolute -top-1 right-0 h-2.5 w-px bg-fog-100" />
                </div>
              )}
            </div>
            <span className="num text-right text-fog-100">{format(d.value)}</span>
          </li>
        ))}
      </ul>
      {caption && (
        <figcaption className="text-[11px] text-fog-500">
          {caption}
          {lowerIsBetter ? " Lower is better." : ""}
        </figcaption>
      )}
    </figure>
  );
}

export interface ReliabilitySeries {
  label: string;
  color: string;
  points: Array<{ meanPredicted: number; observedRate: number; count: number }>;
}

/** Reliability diagram: observed frequency against mean predicted probability; the diagonal is perfect calibration. */
export function ReliabilityChart({ series, caption }: { series: ReliabilitySeries[]; caption?: string }) {
  const margin = { top: 8, right: 8, bottom: 30, left: 38 };
  const plot = 190;
  const width = margin.left + plot + margin.right;
  const height = margin.top + plot + margin.bottom;
  const scale = (v: number) => margin.left + v * plot;
  const y = (v: number) => margin.top + (1 - v) * plot;
  return (
    <figure className="flex flex-col gap-2">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full max-w-sm" role="img" aria-label={caption ?? "Reliability diagram"}>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <line x1={scale(t)} x2={scale(t)} y1={y(0)} y2={y(1)} stroke="#172036" />
            <line x1={scale(0)} x2={scale(1)} y1={y(t)} y2={y(t)} stroke="#172036" />
            <text x={scale(t)} y={y(0) + 11} textAnchor="middle" fontSize="7" className="fill-fog-500 font-mono">
              {t}
            </text>
            <text x={scale(0) - 5} y={y(t) + 2.5} textAnchor="end" fontSize="7" className="fill-fog-500 font-mono">
              {t}
            </text>
          </g>
        ))}
        <line x1={scale(0)} y1={y(0)} x2={scale(1)} y2={y(1)} stroke="#5b6686" strokeDasharray="3 3" />
        {series.map((s) => (
          <g key={s.label}>
            <polyline
              fill="none"
              stroke={s.color}
              strokeWidth="1.5"
              points={s.points
                .slice()
                .sort((a, b) => a.meanPredicted - b.meanPredicted)
                .map((p) => `${scale(p.meanPredicted)},${y(p.observedRate)}`)
                .join(" ")}
            />
            {s.points.map((p, i) => (
              <circle key={i} cx={scale(p.meanPredicted)} cy={y(p.observedRate)} r={Math.min(5, 1.5 + Math.sqrt(p.count) / 3)} fill={s.color}>
                <title>{`${s.label}: predicted ${(p.meanPredicted * 100).toFixed(0)}%, observed ${(p.observedRate * 100).toFixed(0)}% (n=${p.count})`}</title>
              </circle>
            ))}
          </g>
        ))}
        <text x={scale(0.5)} y={height - 4} textAnchor="middle" fontSize="7.5" className="fill-fog-400">
          mean predicted probability
        </text>
        <text x={9} y={y(0.5)} textAnchor="middle" fontSize="7.5" className="fill-fog-400" transform={`rotate(-90 9 ${y(0.5)})`}>
          observed frequency
        </text>
      </svg>
      <div className="flex flex-wrap gap-3 text-[11px] text-fog-300">
        {series.map((s) => (
          <span key={s.label} className="flex items-center gap-1.5">
            <span className="size-2 rounded-full" style={{ background: s.color }} /> {s.label}
          </span>
        ))}
      </div>
      {caption && <figcaption className="text-[11px] text-fog-500">{caption}</figcaption>}
    </figure>
  );
}
