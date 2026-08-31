import clsx from "clsx";

/**
 * Allora Global mark: six role nodes on a hexagon (a guild) joined to a synthesis core.
 * Hand-built SVG geometry; no generated imagery.
 */
export function LogoMark({ className }: { className?: string }) {
  const r = 9;
  const nodes = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    return [12 + r * Math.cos(a), 12 + r * Math.sin(a)] as const;
  });
  return (
    <svg viewBox="0 0 24 24" className={clsx("size-7", className)} aria-hidden="true">
      <defs>
        <radialGradient id="ag-core" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#c9fff2" />
          <stop offset="100%" stopColor="#33d6b2" />
        </radialGradient>
      </defs>
      <polygon points={nodes.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ")} fill="none" stroke="#ffbd61" strokeOpacity="0.55" strokeWidth="1" />
      {nodes.map(([x, y], i) => (
        <line key={`l${i}`} x1="12" y1="12" x2={x} y2={y} stroke="#6ff0d3" strokeOpacity="0.45" strokeWidth="0.8" />
      ))}
      {nodes.map(([x, y], i) => (
        <circle key={`n${i}`} cx={x} cy={y} r="1.9" fill={i % 2 === 0 ? "#ffbd61" : "#ffd08a"} />
      ))}
      <circle cx="12" cy="12" r="3.1" fill="url(#ag-core)" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={clsx("inline-flex items-center gap-2", className)}>
      <LogoMark />
      <span className="font-display text-[15px] font-semibold tracking-tight text-fog-50">
        Allora <span className="text-ember-300">Global</span>
      </span>
    </span>
  );
}
