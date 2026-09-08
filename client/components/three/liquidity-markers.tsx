"use client";

import { Html } from "@react-three/drei";
import { LogoMark } from "@/components/brand/logo";
import { axialToWorld } from "./support";

export interface LiquidityMarker {
  id: string;
  zoneId: string;
  q: number;
  r: number;
  kind: "you" | "person" | "opening" | "cluster";
  label: string;
  portrait?: string;
  count?: number;
  offset: number;
}

/** Faces and the mark, kept readable at any camera distance. */
export function LiquidityMarkers({ markers, onSelect }: { markers: LiquidityMarker[]; onSelect?: (zoneId: string) => void }) {
  return (
    <>
      {markers.map((marker) => {
        const [x, z] = axialToWorld(marker.q, marker.r, 1);
        const angle = marker.offset * 0.85;
        const radius = marker.kind === "you" ? 0.15 : 0.42;
        return (
          <Html
            key={marker.id}
            position={[x + Math.cos(angle) * radius, 1.55, z + Math.sin(angle) * radius]}
            center
            sprite
            distanceFactor={6}
            zIndexRange={[40, 0]}
          >
            <button
              type="button"
              className={`liq-marker liq-${marker.kind}`}
              aria-label={marker.label}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => onSelect?.(marker.zoneId)}
            >
              <LogoMark className="liq-marker-logo" />
              {marker.kind === "cluster" ? (
                <strong className="num">{marker.count ?? "10+"}</strong>
              ) : (
                marker.portrait && <img src={marker.portrait} alt="" className="liq-marker-face" />
              )}
              <span>{marker.kind === "you" ? "You" : marker.kind === "opening" ? "Opening" : marker.kind === "cluster" ? "Group" : "Here"}</span>
            </button>
          </Html>
        );
      })}
    </>
  );
}
