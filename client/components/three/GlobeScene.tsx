"use client";

import { Line } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";

function latLon(lat: number, lon: number, radius: number): [number, number, number] {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = ((lon + 180) * Math.PI) / 180;
  return [-radius * Math.sin(phi) * Math.cos(theta), radius * Math.cos(phi), radius * Math.sin(phi) * Math.sin(theta)];
}

const PLACES: Array<[number, number]> = [
  [37.7, -122.4],
  [40.7, -74],
  [41.8, -87.6],
  [29.7, -95.3],
  [47.6, -122.3],
  [25.7, -80.2],
  [39.7, -105],
  [42.3, -71],
];

function Scene({ reducedMotion }: { reducedMotion: boolean }) {
  const globe = useRef<THREE.Group>(null);
  const rings = useRef<Array<THREE.Mesh | null>>([]);
  const pulses = useRef<Array<THREE.Mesh | null>>([]);
  const nodes = useMemo(() => PLACES.map(([lat, lon]) => latLon(lat, lon, 1.22)), []);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (!reducedMotion && globe.current) globe.current.rotation.y = t * 0.18;
    rings.current.forEach((mesh, index) => {
      if (!mesh) return;
      const scale = 1 + Math.sin(t * 0.9 + index * 0.8) * (reducedMotion ? 0 : 0.08);
      mesh.scale.setScalar(scale);
    });
    pulses.current.forEach((mesh, index) => {
      if (!mesh) return;
      const cycle = reducedMotion ? 0.35 : (t * 0.22 + index * 0.33) % 1;
      const scale = 1.15 + cycle * 1.35;
      mesh.scale.setScalar(scale);
      const material = mesh.material as THREE.MeshBasicMaterial;
      material.opacity = 0.55 * (1 - cycle);
    });
  });
  return (
    <>
      <ambientLight intensity={0.45} />
      <pointLight position={[4, 3, 5]} intensity={18} color="#d9fff4" distance={14} />
      <pointLight position={[-4, -2, -3]} intensity={8} color="#ffbd61" distance={12} />
      <group ref={globe}>
        <mesh>
          <sphereGeometry args={[1.05, 48, 48]} />
          <meshStandardMaterial color="#10242c" emissive="#14584e" emissiveIntensity={0.35} roughness={0.55} metalness={0.25} />
        </mesh>
        <mesh>
          <sphereGeometry args={[1.08, 24, 16]} />
          <meshBasicMaterial color="#6ff0d3" wireframe transparent opacity={0.22} />
        </mesh>
        {[1.55, 1.9, 2.25].map((radius, index) => (
          <mesh
            key={radius}
            ref={(mesh) => {
              rings.current[index] = mesh;
            }}
            rotation={[Math.PI / 2.6 + index * 0.45, index * 0.4, 0]}
          >
            <torusGeometry args={[radius, 0.012, 8, 96]} />
            <meshBasicMaterial color={index === 2 ? "#ffbd61" : "#7ef3dc"} transparent opacity={0.75} />
          </mesh>
        ))}
        {nodes.map((position, index) => (
          <mesh key={index} position={position}>
            <sphereGeometry args={[0.045, 12, 12]} />
            <meshBasicMaterial color="#e9fff8" />
          </mesh>
        ))}
        {nodes.slice(0, -1).map((position, index) => (
          <Line key={`link-${index}`} points={[position, nodes[index + 1]!]} color="#8eb6ff" lineWidth={1} transparent opacity={0.55} />
        ))}
        <Line points={[nodes[0]!, nodes[3]!, nodes[5]!]} color="#6ff0d3" lineWidth={1} transparent opacity={0.4} />
        <Line points={[nodes[2]!, nodes[6]!, nodes[4]!]} color="#ffbd61" lineWidth={1} transparent opacity={0.4} />
      </group>
      {[0, 1, 2].map((index) => (
        <mesh
          key={`pulse-${index}`}
          ref={(mesh) => {
            pulses.current[index] = mesh;
          }}
        >
          <ringGeometry args={[1.12, 1.16, 72]} />
          <meshBasicMaterial color={index === 2 ? "#ffbd61" : "#7ef3dc"} transparent opacity={0.4} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </>
  );
}

export default function GlobeScene({ reducedMotion, className }: { reducedMotion: boolean; className?: string }) {
  return (
    <div className={className}>
      <Canvas camera={{ position: [0, 0.4, 5.1], fov: 42 }} dpr={[1, 1.75]} frameloop={reducedMotion ? "demand" : "always"}>
        <color attach="background" args={["#070b14"]} />
        <Scene reducedMotion={reducedMotion} />
      </Canvas>
    </div>
  );
}
