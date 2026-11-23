/**
 * Loading mark: the ring of the logo draws itself and the orange point pulses. CSS and SVG only,
 * so it appears before any script or WebGL loads; it holds still under reduced motion.
 */
export function BrandLoader({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-6 py-16" role="status" aria-live="polite">
      <svg viewBox="0 0 48 48" className="size-14" fill="none" aria-hidden="true">
        <style>{`
          .ag-ring { stroke-dasharray: 104; stroke-dashoffset: 104; animation: ag-draw 1.8s cubic-bezier(0.2, 0.7, 0.2, 1) infinite; }
          .ag-dot { transform-origin: 24px 24px; animation: ag-beat 1.8s ease-in-out infinite; }
          @keyframes ag-draw { 0% { stroke-dashoffset: 104; } 55%, 80% { stroke-dashoffset: 0; } 100% { stroke-dashoffset: -104; } }
          @keyframes ag-beat { 0%, 100% { transform: scale(0.7); opacity: 0.5; } 55% { transform: scale(1); opacity: 1; } }
          @media (prefers-reduced-motion: reduce) { .ag-ring { animation: none; stroke-dashoffset: 0; } .ag-dot { animation: none; } }
        `}</style>
        <path d="M35.4 11.4A17 17 0 1 0 41 24h-7.4" stroke="#3c342b" strokeWidth="6.2" strokeLinecap="round" strokeLinejoin="round" />
        <path className="ag-ring" d="M35.4 11.4A17 17 0 1 0 41 24h-7.4" stroke="#f5ece2" strokeWidth="6.2" strokeLinecap="round" strokeLinejoin="round" />
        <circle className="ag-dot" cx="24" cy="24" r="4.3" fill="#ff6200" />
      </svg>
      <p className="eyebrow">{label}</p>
    </div>
  );
}
