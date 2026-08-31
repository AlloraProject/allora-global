"use client";

import { OrbitControls, QuadraticBezierLine } from "@react-three/drei";
import { Canvas, useFrame, type ThreeEvent } from "@react-three/fiber";
import clsx from "clsx";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { ZoneDto } from "@allora-global/shared/contracts";
import { GUILD_MODES, type GuildMode } from "@allora-global/shared/domain";
import { axialToWorld, MODE_HEX, useInView } from "./support";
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
  onSelectZone?: (zoneId: string) => void;
  reducedMotion: boolean;
  interactive?: boolean;
  className?: string;
}

const CELL = 1;
const BUCKET_MOTES: Record<ZoneDto["activityBucket"], number> = { none: 0, few: 2, some: 4, many: 7 };

function dominantMode(zone: ZoneDto): GuildMode {
  return GUILD_MODES.reduce((best, m) => (zone.liquidity.byMode[m] > zone.liquidity.byMode[best] ? m : best), GUILD_MODES[0]);
}

/** Deterministic pseudo-random offset per zone; motes are illustrative and never encode real positions. */
function hash01(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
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
  const motes = BUCKET_MOTES[zone.activityBucket];
  const moteRefs = useRef<THREE.Mesh[]>([]);
  const showTip = (e: ThreeEvent<PointerEvent>) =>
    tips?.show(
      e.nativeEvent.clientX,
      e.nativeEvent.clientY,
      <>
        <p className="font-medium text-fog-50">{zone.name}</p>
        <p className="num text-signal-300">n_eff {zone.liquidity.total.toFixed(2)}</p>
        <p className="text-fog-400">activity: {zone.activityBucket}</p>
      </>,
    );

  useFrame(({ clock }) => {
    if (reducedMotion) return;
    const t = clock.getElapsedTime();
    moteRefs.current.forEach((mesh, i) => {
      if (mesh) mesh.position.y = height + 0.25 + Math.sin(t * 1.4 + i * 1.7 + x) * 0.06;
    });
  });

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
        <mesh position={[0, height + 0.01, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 6]}>
          <ringGeometry args={[CELL * 0.82, CELL * 0.93, 6]} />
          <meshBasicMaterial color={selected ? "#ffbd61" : "#6ff0d3"} />
        </mesh>
      )}
      {Array.from({ length: motes }, (_, i) => {
        const angle = hash01(`${zone.code}:${i}`) * Math.PI * 2;
        const radius = 0.25 + hash01(`${zone.code}:r${i}`) * 0.45;
        return (
          <mesh
            key={i}
            ref={(m) => {
              if (m) moteRefs.current[i] = m;
            }}
            position={[Math.cos(angle) * radius, height + 0.25, Math.sin(angle) * radius]}
          >
            <sphereGeometry args={[0.055, 12, 12]} />
            <meshBasicMaterial color={i % 3 === 0 ? "#ffd08a" : "#e9edf7"} />
          </mesh>
        );
      })}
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

export default function TerritoryScene({ zones, arcs = [], selectedZoneId = null, onSelectZone, reducedMotion, interactive = true, className }: Props) {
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
        camera={{ position: [6.5, 7.5, 8.5], fov: 38 }}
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
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
            <circleGeometry args={[8, 48]} />
            <meshStandardMaterial color="#090d17" roughness={1} />
          </mesh>
        </group>
        <OrbitControls enablePan={false} enableZoom={interactive} minDistance={7} maxDistance={18} maxPolarAngle={Math.PI / 2.3} autoRotate={!reducedMotion} autoRotateSpeed={0.35} />
      </Canvas>
      <SceneTooltip store={tips} />
    </div>
  );
}
