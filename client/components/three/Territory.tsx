"use client";

import dynamic from "next/dynamic";
import type { ZoneDto } from "@allora-global/shared/contracts";
import { GUILD_MODES } from "@allora-global/shared/domain";
import { BrandLoader } from "@/components/brand/loader";
import { axialToWorld, MODE_HEX, useRenderSupport } from "./support";
import type { TerritoryArc } from "./TerritoryScene";
import type { LiquidityMarker } from "./liquidity-markers";

const TerritoryScene = dynamic(() => import("./TerritoryScene"), {
  ssr: false,
  loading: () => <BrandLoader label="Rendering the territory" />,
});

/** SVG version of the territory for devices without WebGL; same data, no motion. */
export function TerritoryHexMap({ zones, selectedZoneId, onSelectZone }: { zones: ZoneDto[]; selectedZoneId?: string | null; onSelectZone?: (id: string) => void }) {
  const size = 22;
  const max = Math.max(0.0001, ...zones.map((z) => z.liquidity.total));
  const points = (cx: number, cy: number) =>
    Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i + Math.PI / 6;
      return `${(cx + (size - 1.5) * Math.cos(a)).toFixed(1)},${(cy + (size - 1.5) * Math.sin(a)).toFixed(1)}`;
    }).join(" ");
  return (
    <svg viewBox="-130 -110 260 220" className="h-full w-full" role="img" aria-label="Map of zones shaded by effective local liquidity">
      {zones.map((zone) => {
        const [x, y] = axialToWorld(zone.q, zone.r, size);
        const mode = GUILD_MODES.reduce((best, m) => (zone.liquidity.byMode[m] > zone.liquidity.byMode[best] ? m : best), GUILD_MODES[0]);
        const t = zone.liquidity.total / max;
        return (
          <g
            key={zone.id}
            onClick={() => onSelectZone?.(zone.id)}
            className={onSelectZone ? "cursor-pointer" : undefined}
            role={onSelectZone ? "button" : undefined}
            tabIndex={onSelectZone ? 0 : undefined}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelectZone?.(zone.id)}
            aria-label={`${zone.name}, effective liquidity ${zone.liquidity.total.toFixed(2)}`}
          >
            <polygon points={points(x, y)} fill={MODE_HEX[mode]} fillOpacity={0.12 + t * 0.6} stroke={zone.id === selectedZoneId ? "#ffbd61" : "#29355a"} strokeWidth={zone.id === selectedZoneId ? 2.5 : 1} />
            <text x={x} y={y + 3} textAnchor="middle" className="fill-fog-100 font-mono" fontSize="7">
              {zone.code}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function Territory({
  zones,
  arcs,
  markers,
  selectedZoneId,
  onSelectZone,
  interactive = true,
  className = "h-full w-full",
}: {
  zones: ZoneDto[];
  arcs?: TerritoryArc[];
  markers?: LiquidityMarker[];
  selectedZoneId?: string | null;
  onSelectZone?: (id: string) => void;
  interactive?: boolean;
  className?: string;
}) {
  const { ready, webgl, reducedMotion } = useRenderSupport();
  if (!ready) return <BrandLoader label="Rendering the territory" />;
  if (!webgl) return <TerritoryHexMap zones={zones} selectedZoneId={selectedZoneId} onSelectZone={onSelectZone} />;
  return (
    <TerritoryScene
      zones={zones}
      arcs={arcs}
      markers={markers}
      selectedZoneId={selectedZoneId}
      onSelectZone={onSelectZone}
      reducedMotion={reducedMotion}
      interactive={interactive}
      className={className}
    />
  );
}

export type { TerritoryArc };
