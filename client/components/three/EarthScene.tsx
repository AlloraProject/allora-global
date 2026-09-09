"use client";

import { Html, OrbitControls, useTexture } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { earthPosition, groupPoints, zoomForEarthDistance } from "@allora-global/shared/field";
import { LogoMark } from "@/components/brand/logo";

export interface EarthPerson {
  id: string;
  name: string;
  portrait: string;
  city: string;
  state: string;
  lon: number;
  lat: number;
  opening: boolean;
  atDestination: boolean;
}

interface Props {
  people: EarthPerson[];
  reducedMotion: boolean;
  onSelect?: (person: EarthPerson) => void;
  selectedId?: string | null;
}

function EarthSurface() {
  const texture = useTexture("/earth/day.jpg");
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return (
    <mesh>
      <sphereGeometry args={[1, 96, 64]} />
      <meshStandardMaterial map={texture} roughness={1} metalness={0} />
    </mesh>
  );
}

function Atmosphere() {
  const uniforms = useMemo(() => ({ glow: { value: new THREE.Color("#9ec9ff") } }), []);
  return (
    <mesh scale={1.06}>
      <sphereGeometry args={[1, 64, 48]} />
      <shaderMaterial
        transparent
        side={THREE.BackSide}
        depthWrite={false}
        uniforms={uniforms}
        vertexShader={`varying vec3 vNormal; void main(){ vNormal = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`}
        fragmentShader={`varying vec3 vNormal; uniform vec3 glow; void main(){ float rim = pow(0.62 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 2.2); gl_FragColor = vec4(glow, clamp(rim, 0.0, 0.85)); }`}
      />
    </mesh>
  );
}

function Marker({
  position,
  children,
}: {
  position: [number, number, number];
  children: ReactNode;
}) {
  const group = useRef<THREE.Group>(null);
  const [shown, setShown] = useState(true);
  useFrame(({ camera }) => {
    const node = group.current;
    if (!node) return;
    const world = new THREE.Vector3();
    node.getWorldPosition(world);
    const visible = world.clone().normalize().dot(camera.position.clone().sub(world).normalize()) > 0.08;
    if (visible !== shown) setShown(visible);
  });
  return (
    <group ref={group} position={position}>
      <Html center sprite zIndexRange={[20, 0]} style={{ opacity: shown ? 1 : 0, pointerEvents: shown ? "auto" : "none" }}>
        {children}
      </Html>
    </group>
  );
}

function People({ people, onSelect, selectedId }: { people: EarthPerson[]; onSelect?: (person: EarthPerson) => void; selectedId?: string | null }) {
  const { camera } = useThree();
  const [zoom, setZoom] = useState(3);
  useFrame(() => {
    const next = zoomForEarthDistance(camera.position.length());
    setZoom((current) => (Math.abs(current - next) > 0.35 ? next : current));
  });
  const groups = useMemo(() => groupPoints(people, zoom), [people, zoom]);
  return (
    <>
      {groups.map((group) => {
        const [x, y, z] = earthPosition(group.lat, group.lon, 1.015);
        if (group.clustered) {
          return (
            <Marker key={`cluster:${group.lon.toFixed(2)}:${group.lat.toFixed(2)}`} position={[x, y, z]}>
              <button
                type="button"
                className="field-cluster"
                aria-label={`${group.items.length} people in this region. Move closer to separate them.`}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => onSelect?.(group.items[0]!)}
              >
                <LogoMark className="field-pin-logo" />
                <span className="field-cluster-faces">
                  {group.items.slice(0, 3).map((person) => (
                    <img key={person.id} src={person.portrait} alt="" />
                  ))}
                </span>
                <strong>{group.items.length}</strong>
              </button>
            </Marker>
          );
        }
        const person = group.items[0]!;
        const live = person.opening || person.atDestination;
        return (
          <Marker key={person.id} position={[x, y, z]}>
            <button
              type="button"
              className={`liq-marker ${person.opening ? "liq-opening" : "liq-person"} ${selectedId === person.id ? "is-selected" : ""}`}
              aria-label={`${person.name}, ${person.city}, ${person.state}${person.opening ? ", opening" : person.atDestination ? ", destination" : ""}`}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => onSelect?.(person)}
            >
              <LogoMark className={`liq-marker-logo ${live ? "is-live" : ""}`} />
              <img src={person.portrait} alt="" className="liq-marker-face" />
              <span>{person.opening ? "Opening" : person.atDestination ? "Destination" : person.city}</span>
            </button>
          </Marker>
        );
      })}
    </>
  );
}

function Flight({ goal, onDone }: { goal: THREE.Vector3 | null; onDone: () => void }) {
  const { camera } = useThree();
  const tracked = useRef<THREE.Vector3 | null>(null);
  const sent = useRef(false);
  useFrame(() => {
    if (goal !== tracked.current) {
      tracked.current = goal;
      sent.current = false;
    }
    if (!goal || sent.current) return;
    camera.position.lerp(goal, 0.08);
    camera.lookAt(0, 0, 0);
    if (camera.position.distanceTo(goal) < 0.05) {
      sent.current = true;
      onDone();
    }
  });
  return null;
}

function Scene({ people, reducedMotion, onSelect, selectedId, focus, onDone }: Props & { focus: THREE.Vector3 | null; onDone: () => void }) {
  return (
    <>
      <color attach="background" args={["#02040a"]} />
      <ambientLight intensity={0.22} />
      <directionalLight position={[5, 2, 3]} intensity={2.4} color="#fff6e8" />
      <directionalLight position={[-4, -1, -2]} intensity={0.25} color="#8eb4ff" />
      <Suspense fallback={null}>
        <EarthSurface />
      </Suspense>
      <Atmosphere />
      <People people={people} onSelect={onSelect} selectedId={selectedId} />
      <Flight goal={focus} onDone={onDone} />
      <OrbitControls enablePan={false} minDistance={1.22} maxDistance={3.6} autoRotate={!reducedMotion && !focus} autoRotateSpeed={0.35} enableDamping />
    </>
  );
}

export default function EarthScene({
  people,
  reducedMotion,
  onSelect,
  selectedId,
  className,
}: Props & { className?: string }) {
  const [focus, setFocus] = useState<THREE.Vector3 | null>(null);
  function choose(person: EarthPerson) {
    const [x, y, z] = earthPosition(person.lat, person.lon, 1.55);
    setFocus(new THREE.Vector3(x, y, z));
    onSelect?.(person);
  }
  return (
    <div className={className ?? "h-full w-full"}>
      <Canvas camera={{ position: [0, 0.35, 2.7], fov: 35 }} dpr={[1, 1.75]} gl={{ antialias: true }}>
        <Scene people={people} reducedMotion={reducedMotion} onSelect={choose} selectedId={selectedId} focus={focus} onDone={() => setFocus(null)} />
      </Canvas>
    </div>
  );
}
