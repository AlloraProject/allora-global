"use client";

import { OrbitControls, Html, QuadraticBezierLine } from "@react-three/drei";
import { Canvas, useFrame, type ThreeEvent } from "@react-three/fiber";
import clsx from "clsx";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { ZoneDto } from "@allora-global/shared/contracts";
import { GUILD_MODES, type GuildMode } from "@allora-global/shared/domain";
import { axialToWorld, MODE_HEX, useInView } from "./support";
import { LiquidityMarkers, type LiquidityMarker } from "./liquidity-markers";
import { SceneTooltip, useTooltipStore, type TooltipStore } from "./tooltip";

export interface TerritoryArc {
  fromZoneId: string;
  toZoneId: string;
  mode: GuildMode;
}

interface Props {
  zones: ZoneDto[];
  arcs?: TerritoryArc[];
  selectedZoneId?: string | null;
  markers?: LiquidityMarker[];
  onSelectZone?: (zoneId: string) => void;
  reducedMotion: boolean;
  interactive?: boolean;
  className?: string;
}

const CELL = 1;

function dominantMode(zone: ZoneDto): GuildMode {
  return GUILD_MODES.reduce((best, m) => (zone.liquidity.byMode[m] > zone.liquidity.byMode[best] ? m : best), GUILD_MODES[0]);
}

function Zone({ zone, maxLiquidity, selected, hovered, onHover, onSelect, reducedMotion, tips }: {
  zone: ZoneDto;
  maxLiquidity: number;
  selected: boolean;
  hovered: boolean;
  onHover: (id: string | null) => void;
  onSelect?: (id: string) => void;
  reducedMotion: boolean;
  tips?: TooltipStore;
}) {
  const [x, z] = axialToWorld(zone.q, zone.r, CELL);
  const intensity = maxLiquidity > 0 ? zone.liquidity.total / maxLiquidity : 0;
  const height = 0.12 + intensity * 1.6;
  const mode = dominantMode(zone);
  const base = useMemo(() => new THREE.Color("#121a2b").lerp(new THREE.Color(MODE_HEX[mode]), 0.25 + intensity * 0.55), [mode, intensity]);
  const emissive = useMemo(() => new THREE.Color(MODE_HEX[mode]), [mode]);
  const showTip = (e: ThreeEvent<PointerEvent>) =>
    tips?.show(
      e.nativeEvent.clientX,
      e.nativeEvent.clientY,
      <>
        <p className="font-medium text-fog-50">{zone.name}</p>
        <p className="text-fog-300">{zone.activityBucket === "none" ? "Quiet right now" : "People are gathering here"}</p>
        <p className="num text-signal-300">liquidity {zone.liquidity.total.toFixed(2)}</p>
      </>,
    );

  return (
    <group position={[x, 0, z]}>
      <mesh
        position={[0, height / 2, 0]}
        rotation={[0, Math.PI / 6, 0]}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHover(zone.id);
          showTip(e);
        }}
        onPointerMove={showTip}
        onPointerOut={() => {
          onHover(null);
          tips?.hide();
        }}
        onClick={(e) => {
          e.stopPropagation();
          onSelect?.(zone.id);
        }}
      >
        <cylinderGeometry args={[CELL * 0.93, CELL * 0.93, height, 6]} />
        <meshStandardMaterial color={base} emissive={emissive} emissiveIntensity={selected ? 0.55 : hovered ? 0.4 : 0.08 + intensity * 0.25} roughness={0.55} metalness={0.15} />
      </mesh>
      {(selected || hovered) && (
        <mesh position={[0, height + 0.02, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 6]}>
          <ringGeometry args={[CELL * 0.72, CELL * 0.96, 6]} />
          <meshBasicMaterial color={selected ? "#ffbd61" : "#6ff0d3"} />
        </mesh>
      )}
      <Html position={[0, height + 0.55, 0]} center sprite distanceFactor={7} zIndexRange={[12, 0]}>
        <img src="/brand-mark.svg" alt="" className={reducedMotion ? "liq-beacon" : selected ? "liq-beacon is-live" : "liq-beacon"} style={{ width: 18 + intensity * 16 }} />
      </Html>
    </group>
  );
}

function Arcs({ arcs, zones, reducedMotion }: { arcs: TerritoryArc[]; zones: ZoneDto[]; reducedMotion: boolean }) {
  const byId = useMemo(() => new Map(zones.map((z) => [z.id, z])), [zones]);
  const dots = useRef<THREE.Mesh[]>([]);
  const curves = useMemo(
    () =>
      arcs
        .map((arc) => {
          const a = byId.get(arc.fromZoneId);
          const b = byId.get(arc.toZoneId);
          if (!a || !b) return null;
          const [ax, az] = axialToWorld(a.q, a.r, CELL);
          const [bx, bz] = axialToWorld(b.q, b.r, CELL);
          const start = new THREE.Vector3(ax, 0.9, az);
          const end = new THREE.Vector3(bx, 0.9, bz);
          const mid = start.clone().add(end).multiplyScalar(0.5).add(new THREE.Vector3(0, 1.4 + start.distanceTo(end) * 0.25, 0));
          return { start, end, mid, color: MODE_HEX[arc.mode] ?? "#6ff0d3", curve: new THREE.QuadraticBezierCurve3(start, mid, end) };
        })
        .filter((c): c is NonNullable<typeof c> => c !== null),
    [arcs, byId],
  );
  useFrame(({ clock }) => {
    if (reducedMotion) return;
    const t = clock.getElapsedTime();
    curves.forEach((c, i) => {
      const dot = dots.current[i];
      if (dot) dot.position.copy(c.curve.getPoint(((t * 0.25 + i * 0.37) % 1 + 1) % 1));
    });
  });
  return (
    <>
      {curves.map((c, i) => (
        <group key={i}>
          <QuadraticBezierLine start={c.start} end={c.end} mid={c.mid} color={c.color} lineWidth={1.5} transparent opacity={0.65} />
          <mesh
            ref={(m) => {
              if (m) dots.current[i] = m;
            }}
            position={c.curve.getPoint(0.5)}
          >
            <sphereGeometry args={[0.07, 12, 12]} />
            <meshBasicMaterial color={c.color} />
          </mesh>
        </group>
      ))}
    </>
  );
}

export default function TerritoryScene({ zones, arcs = [], markers = [], selectedZoneId = null, onSelectZone, reducedMotion, interactive = true, className }: Props) {
  const wrapper = useRef<HTMLDivElement>(null);
  const inView = useInView(wrapper);
  const tips = useTooltipStore(wrapper);
  const [hovered, setHovered] = useState<string | null>(null);
  const maxLiquidity = Math.max(0.0001, ...zones.map((z) => z.liquidity.total));
  return (
    <div ref={wrapper} className={clsx("relative", className)} aria-hidden={!interactive}>
      <Canvas
        dpr={[1, 1.75]}
        frameloop={inView && !reducedMotion ? "always" : "demand"}
        camera={{ position: [4.8, 6.4, 6.8], fov: 34 }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        onPointerMissed={() => {
          setHovered(null);
          tips.hide();
        }}
      >
        <color attach="background" args={["#05070d"]} />
        <fog attach="fog" args={["#05070d", 14, 26]} />
        <ambientLight intensity={0.35} />
        <directionalLight position={[6, 10, 4]} intensity={1.1} />
        <pointLight position={[-5, 4, -4]} intensity={18} color="#ffbd61" distance={18} />
        <pointLight position={[5, 3, 5]} intensity={14} color="#33d6b2" distance={16} />
        <group position={[0, -0.6, 0]}>
          {zones.map((zone) => (
            <Zone
              key={zone.id}
              zone={zone}
              maxLiquidity={maxLiquidity}
              selected={zone.id === selectedZoneId}
              hovered={zone.id === hovered}
              onHover={interactive ? setHovered : () => undefined}
              onSelect={interactive ? onSelectZone : undefined}
              reducedMotion={reducedMotion}
              tips={interactive ? tips : undefined}
            />
          ))}
          <Arcs arcs={arcs} zones={zones} reducedMotion={reducedMotion} />
          <LiquidityMarkers markers={markers} onSelect={interactive ? onSelectZone : undefined} />
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
            <ringGeometry args={[3.2, 3.28, 64]} />
            <meshBasicMaterial color="#1f6f62" transparent opacity={0.7} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.03, 0]}>
            <circleGeometry args={[8, 48]} />
            <meshStandardMaterial color="#090d17" roughness={1} />
          </mesh>
        </group>
        <OrbitControls enablePan={false} enableZoom={interactive} minDistance={5} maxDistance={16} maxPolarAngle={Math.PI / 2.15} autoRotate={!reducedMotion} autoRotateSpeed={0.45} />
      </Canvas>
      <SceneTooltip store={tips} />
      <p className="pointer-events-none absolute inset-x-3 bottom-3 rounded-[12px] bg-ink-950/75 px-3 py-2 text-[11px] leading-relaxed text-fog-200">
        Drag to look around. The mark is a zone. A portrait is a person. You and Opening pulse. A group means more than 10 people on that point.
      </p>
    </div>
  );
}
