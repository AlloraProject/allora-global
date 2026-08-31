/**
 * Loading screen: hexagonal zones of the territory light up like a city at night, then the guild
 * mark assembles. CSS/SVG only, so it appears before any WebGL loads; static under reduced motion.
 */
const CELLS: Array<[number, number]> = [
  [0, 0],
  [1, -1],
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [2, -1],
  [-2, 1],
  [1, 1],
  [-1, -1],
  [2, -2],
  [-2, 2],
];

function hexPoints(cx: number, cy: number, size: number) {
  return Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i + Math.PI / 6;
    return `${(cx + size * Math.cos(a)).toFixed(2)},${(cy + size * Math.sin(a)).toFixed(2)}`;
  }).join(" ");
}

export function BrandLoader({ label = "Assembling the capability graph" }: { label?: string }) {
  const size = 9;
  return (
    <div className="flex flex-col items-center justify-center gap-5 py-16" role="status" aria-live="polite">
      <svg viewBox="-60 -50 120 100" className="h-28 w-36" aria-hidden="true">
        <style>{`
          .ag-cell { fill: #121a2b; stroke: #29355a; stroke-width: 0.8; animation: ag-glow 2.6s ease-in-out infinite; }
          .ag-cell.warm { animation-name: ag-glow-warm; }
          @keyframes ag-glow { 0%,100% { fill: #121a2b; } 45% { fill: rgba(111,240,211,0.55); } }
          @keyframes ag-glow-warm { 0%,100% { fill: #121a2b; } 45% { fill: rgba(255,189,97,0.6); } }
          @media (prefers-reduced-motion: reduce) { .ag-cell { animation: none; fill: rgba(111,240,211,0.25); } }
        `}</style>
        {CELLS.map(([q, r], i) => {
          const x = size * Math.sqrt(3) * (q + r / 2);
          const y = size * 1.5 * r;
          return <polygon key={`${q},${r}`} className={i % 3 === 0 ? "ag-cell warm" : "ag-cell"} points={hexPoints(x, y, size - 0.8)} style={{ animationDelay: `${(i * 0.17).toFixed(2)}s` }} />;
        })}
      </svg>
      <p className="eyebrow">{label}…</p>
    </div>
  );
}
