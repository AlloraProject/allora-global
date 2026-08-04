"use client";

import { Html, Line, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useInView } from "./support";

export interface SynthesisNode {
  key: string;
  label: string;
  value: number;
  /** Relative influence in [0, 1] (synthesis weight, or |one-out delta| when weights are unknown). */
  influence: number;
}

interface Props {
  inferers: SynthesisNode[];
  forecasters: SynthesisNode[];
  combined: number;
  /** Optional mapping forecaster → inferer weights (formation topic records include them). */
  links?: Record<string, Record<string, number>>;
  format: (v: number) => string;
  reducedMotion: boolean;
  className?: string;
}

function ring(count: number, radius: number, phase = 0) {
  return Array.from({ length: count }, (_, i) => {
    const a = (i / Math.max(1, count)) * Math.PI * 2 + phase;
    return [Math.cos(a) * radius, Math.sin(a) * radius] as const;
  });
}

function Node({ position, size, color, label, detail }: { position: [number, number, number]; size: number; color: string; label: string; detail: string }) {
  const [hover, setHover] = useState(false);
  return (
    <group position={position}>
      <mesh onPointerOver={(e) => (e.stopPropagation(), setHover(true))} onPointerOut={() => setHover(false)}>
        <sphereGeometry args={[size, 24, 24]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={hover ? 0.9 : 0.35} roughness={0.35} />
      </mesh>
      {hover && (
        <Html center position={[0, size + 0.35, 0]} distanceFactor={8} style={{ pointerEvents: "none" }}>
          <div className="whitespace-nowrap rounded-lg border border-ink-600 bg-ink-850/95 px-3 py-1.5 text-xs shadow-xl">
            <p className="font-medium text-fog-50">{label}</p>
            <p className="num text-fog-300">{detail}</p>
          </div>
        </Html>
      )}
    </group>
  );
}

function Scene({ inferers, forecasters, combined, links, format, reducedMotion }: Omit<Props, "className">) {
  const group = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (!reducedMotion && group.current) group.current.rotation.y += delta * 0.12;
  });
  const values = [...inferers.map((i) => i.value), combined];
  const spread = Math.max(1e-9, Math.max(...values) - Math.min(...values));
  const innerPos = ring(inferers.length, 2.3);
  const outerPos = ring(forecasters.length, 3.6, Math.PI / Math.max(2, forecasters.length));
  const infererXYZ = useMemo(
    () =>
      inferers.map((inf, i) => {
        const [x, z] = innerPos[i]!;
        return [x, ((inf.value - combined) / spread) * 1.6, z] as [number, number, number];
      }),
    [inferers, innerPos, combined, spread],
  );

  return (
    <group ref={group}>
      <mesh>
        <sphereGeometry args={[0.55, 32, 32]} />
        <meshStandardMaterial color="#6ff0d3" emissive="#33d6b2" emissiveIntensity={0.8} roughness={0.25} />
      </mesh>
      <Html center position={[0, 0.95, 0]} distanceFactor={8} style={{ pointerEvents: "none" }}>
        <div className="num whitespace-nowrap rounded-md bg-ink-900/80 px-2 py-0.5 text-xs text-signal-200">network {format(combined)}</div>
      </Html>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[2.3, 0.008, 8, 96]} />
        <meshBasicMaterial color="#29355a" />
      </mesh>
      {forecasters.length > 0 && (
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[3.6, 0.008, 8, 96]} />
          <meshBasicMaterial color="#29355a" />
        </mesh>
      )}
      {inferers.map((inf, i) => (
        <group key={inf.key}>
          <Line points={[[0, 0, 0], infererXYZ[i]!]} color="#6ff0d3" lineWidth={1 + inf.influence * 3} transparent opacity={0.25 + inf.influence * 0.6} />
          <Node position={infererXYZ[i]!} size={0.14 + Math.sqrt(inf.influence) * 0.32} color="#a2f9e5" label={inf.label} detail={`${format(inf.value)} · influence ${(inf.influence * 100).toFixed(0)}%`} />
        </group>
      ))}
      {forecasters.map((f, i) => {
        const [x, z] = outerPos[i]!;
        const pos: [number, number, number] = [x, 0, z];
        const weights = links?.[f.key] ?? {};
        return (
          <group key={f.key}>
            <Line points={[pos, [0, 0, 0]]} color="#a092ff" lineWidth={1 + f.influence * 2.5} transparent opacity={0.2 + f.influence * 0.5} dashed dashSize={0.15} gapSize={0.1} />
            {inferers.map((inf, j) =>
              weights[inf.key] ? <Line key={inf.key} points={[pos, infererXYZ[j]!]} color="#ffbd61" lineWidth={0.5 + weights[inf.key]! * 2} transparent opacity={0.12 + weights[inf.key]! * 0.5} /> : null,
            )}
            <Node position={pos} size={0.12 + Math.sqrt(f.influence) * 0.28} color="#a092ff" label={f.label} detail={`forecast-implied ${format(f.value)}`} />
          </group>
        );
      })}
    </group>
  );
}

export default function SynthesisScene(props: Props) {
  const wrapper = useRef<HTMLDivElement>(null);
  const inView = useInView(wrapper);
  return (
    <div ref={wrapper} className={props.className}>
      <Canvas dpr={[1, 1.75]} frameloop={inView && !props.reducedMotion ? "always" : "demand"} camera={{ position: [0, 4.2, 7.4], fov: 42 }}>
        <ambientLight intensity={0.4} />
        <pointLight position={[0, 4, 0]} intensity={20} color="#c9fff2" distance={14} />
        <pointLight position={[-6, 2, -4]} intensity={12} color="#a092ff" distance={16} />
        <Scene {...props} />
        <OrbitControls enablePan={false} enableZoom={false} maxPolarAngle={Math.PI / 1.9} />
      </Canvas>
    </div>
  );
}
