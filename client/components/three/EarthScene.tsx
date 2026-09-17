"use client";

import { Line, OrbitControls, useTexture } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { earthPosition, groupPoints, zoomForEarthDistance } from "@allora-global/shared/field";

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
  strike?: { id: string; lat: number; lon: number } | null;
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

function Face({ url, position, onClick }: { url: string; position: [number, number, number]; onClick?: () => void }) {
  const texture = useTexture(url);
  const sprite = useRef<THREE.Sprite>(null);
  texture.colorSpace = THREE.SRGBColorSpace;
  useFrame(({ camera }) => {
    const node = sprite.current;
    if (!node) return;
    const distance = camera.position.length();
    const size = Math.min(0.05, Math.max(0.022, (distance - 0.9) * 0.028));
    node.scale.set(size, size, 1);
    const world = new THREE.Vector3();
    node.getWorldPosition(world);
    const normal = world.clone().normalize();
    node.visible = normal.dot(camera.position.clone().sub(world).normalize()) > 0.12;
  });
  return (
    <sprite ref={sprite} position={position} scale={[0.04, 0.04, 1]} onClick={(event) => { event.stopPropagation(); onClick?.(); }}>
      <spriteMaterial map={texture} transparent depthTest />
    </sprite>
  );
}

function People({ people, onSelect }: { people: EarthPerson[]; onSelect?: (person: EarthPerson) => void }) {
  const { camera } = useThree();
  const zoomRef = useRef(3);
  const [zoom, setZoom] = useState(3);
  useFrame(() => {
    const next = zoomForEarthDistance(camera.position.length());
    if (Math.abs(next - zoomRef.current) <= 0.35) return;
    zoomRef.current = next;
    queueMicrotask(() => setZoom(next));
  });
  const groups = useMemo(() => groupPoints(people, zoom), [people, zoom]);
  return (
    <Suspense fallback={null}>
      {groups.map((group) => {
        const [x, y, z] = earthPosition(group.lat, group.lon, 1.03);
        if (group.clustered) {
          const lead = group.items[0]!;
          return <Face key={`cluster:${group.lon.toFixed(2)}:${group.lat.toFixed(2)}`} url={lead.portrait} position={[x, y, z]} onClick={() => onSelect?.(lead)} />;
        }
        const person = group.items[0]!;
        return <Face key={person.id} url={person.portrait} position={[x, y, z]} onClick={() => onSelect?.(person)} />;
      })}
    </Suspense>
  );
}

function boltPoints(lat: number, lon: number, seed: number): [number, number, number][] {
  const tip = new THREE.Vector3(...earthPosition(lat, lon, 1.02));
  const sky = tip.clone().normalize().multiplyScalar(1.22);
  const points: [number, number, number][] = [];
  const steps = 6;
  for (let step = 0; step <= steps; step += 1) {
    const point = sky.clone().lerp(tip, step / steps);
    if (step !== 0 && step !== steps) {
      point.x += Math.sin(seed + step * 4.1) * 0.018;
      point.y += Math.cos(seed * 1.7 + step * 2.4) * 0.018;
      point.z += Math.sin(seed * 2.3 + step) * 0.014;
    }
    points.push([point.x, point.y, point.z]);
  }
  return points;
}

function flashOn(elapsed: number, seed: number, reduced: boolean): boolean {
  if (reduced) return true;
  const cycle = 0.92 + (seed % 7) * 0.19;
  const pace = 0.82 + (seed % 5) * 0.08;
  const x = (elapsed * pace + (seed % 97) * 0.013) % cycle;
  return x < 0.18 || (x > 0.24 && x < 0.38) || (x > cycle * 0.62 && x < cycle * 0.62 + 0.14);
}

function BoltSegment({ a, b, radius, color }: { a: [number, number, number]; b: [number, number, number]; radius: number; color: string }) {
  const mesh = useRef<THREE.Mesh>(null);
  useLayoutEffect(() => {
    const node = mesh.current;
    if (!node) return;
    const start = new THREE.Vector3(...a);
    const end = new THREE.Vector3(...b);
    const direction = end.clone().sub(start);
    const length = Math.max(direction.length(), 0.0001);
    node.position.copy(start).add(end).multiplyScalar(0.5);
    node.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    node.scale.set(1, length, 1);
  }, [a, b]);
  return (
    <mesh ref={mesh} renderOrder={6}>
      <cylinderGeometry args={[radius, radius, 1, 6, 1]} />
      <meshBasicMaterial color={color} transparent opacity={0.92} toneMapped={false} depthWrite={false} />
    </mesh>
  );
}

function Lightning({ lat, lon, seed, reducedMotion }: { lat: number; lon: number; seed: number; reducedMotion: boolean }) {
  const group = useRef<THREE.Group>(null);
  const light = useRef<THREE.PointLight>(null);
  const impact = useRef<THREE.Mesh>(null);
  const bolts = useMemo(() => [0, 1, 2].map((index) => boltPoints(lat, lon, seed + index * 2.2)), [lat, lon, seed]);
  const tip = earthPosition(lat, lon, 1.02);
  const [x, y, z] = earthPosition(lat, lon, 1.16);
  useFrame(({ clock }) => {
    const on = flashOn(clock.elapsedTime, seed, reducedMotion);
    if (group.current) group.current.scale.setScalar(on ? 1.15 : 1);
    if (light.current) light.current.intensity = on ? (reducedMotion ? 2 : 9) : 0.8;
    const mark = impact.current;
    if (mark) mark.scale.setScalar(on ? 1.7 : 1);
  });
  return (
    <>
      <mesh ref={impact} position={tip} renderOrder={7}>
        <sphereGeometry args={[0.014, 18, 14]} />
        <meshBasicMaterial color="#fff6c2" toneMapped={false} />
      </mesh>
      <mesh position={tip} renderOrder={6}>
        <sphereGeometry args={[0.034, 18, 14]} />
        <meshBasicMaterial color="#b9dcff" transparent opacity={0.22} toneMapped={false} depthWrite={false} />
      </mesh>
      <group ref={group}>
        {bolts.map((points, index) => (
          <group key={index}>
            <Line points={points} color={index === 1 ? "#fff4c2" : "#f7fbff"} lineWidth={index === 0 ? 3 : 1.5} transparent opacity={1} />
            {points.slice(0, -1).map((point, step) => (
              <BoltSegment key={step} a={point} b={points[step + 1]!} radius={index === 0 ? 0.008 : 0.0045} color={index === 1 ? "#fff1b0" : "#f5fbff"} />
            ))}
          </group>
        ))}
      </group>
      <pointLight ref={light} position={[x, y, z]} color="#d6e9ff" distance={0.7} decay={2} intensity={0.8} />
    </>
  );
}

function CameraLight() {
  const light = useRef<THREE.DirectionalLight>(null);
  useFrame(({ camera }) => {
    light.current?.position.copy(camera.position);
  });
  return <directionalLight ref={light} intensity={3.2} color="#fff8ee" />;
}

function Flight({ goal, onDone }: { goal: THREE.Vector3 | null; onDone: () => void }) {
  const get = useThree((state) => state.get);
  const tracked = useRef<THREE.Vector3 | null>(null);
  const sent = useRef(false);
  useFrame(() => {
    if (goal !== tracked.current) {
      tracked.current = goal;
      sent.current = false;
    }
    const { camera, controls } = get();
    if (!goal || sent.current) return;
    const current = camera.position.clone().normalize();
    const desired = goal.clone().normalize();
    const next = current.lerp(desired, 0.38);
    if (next.lengthSq() < 1e-6) next.copy(desired);
    camera.position.copy(next.normalize().multiplyScalar(goal.length()));
    camera.lookAt(0, 0, 0);
    const orbit = controls as { target?: THREE.Vector3; update?: () => void } | null;
    orbit?.target?.set(0, 0, 0);
    orbit?.update?.();
    if (camera.position.distanceTo(goal) < 0.05) {
      camera.position.copy(goal);
      camera.lookAt(0, 0, 0);
      orbit?.update?.();
      sent.current = true;
      onDone();
    }
  }, -2);
  return null;
}

function Scene({ people, reducedMotion, onSelect, focus, onDone, strike }: Props & { focus: THREE.Vector3 | null; onDone: () => void }) {
  const seed = useMemo(() => {
    if (!strike) return 0;
    let hash = 2166136261;
    for (let index = 0; index < strike.id.length; index += 1) hash = Math.imul(hash ^ strike.id.charCodeAt(index), 16777619);
    return hash >>> 0;
  }, [strike]);
  return (
    <>
      <color attach="background" args={["#02040a"]} />
      <ambientLight intensity={0.62} />
      <CameraLight />
      <directionalLight position={[-4, -1, -2]} intensity={0.35} color="#8eb4ff" />
      <Suspense fallback={null}>
        <EarthSurface />
      </Suspense>
      <Atmosphere />
      <People people={people} onSelect={onSelect} />
      {strike && <Lightning lat={strike.lat} lon={strike.lon} seed={seed} reducedMotion={reducedMotion} />}
      <OrbitControls makeDefault enablePan={false} minDistance={1.55} maxDistance={3.6} autoRotate={!reducedMotion && !focus && !strike} autoRotateSpeed={0.35} enableDamping />
      <Flight goal={focus} onDone={onDone} />
    </>
  );
}

export default function EarthScene({
  people,
  reducedMotion,
  onSelect,
  strike = null,
  className,
}: Props & { className?: string }) {
  const [focus, setFocus] = useState<THREE.Vector3 | null>(null);
  useEffect(() => {
    if (!strike) return;
    const [x, y, z] = earthPosition(strike.lat, strike.lon, 2.25);
    setFocus(new THREE.Vector3(x, y, z));
  }, [strike]);
  function choose(person: EarthPerson) {
    const [x, y, z] = earthPosition(person.lat, person.lon, 1.55);
    setFocus(new THREE.Vector3(x, y, z));
    onSelect?.(person);
  }
  return (
    <div className={className ?? "h-full w-full"}>
      <Canvas
        camera={{ position: [0, 0.35, 2.7], fov: 35 }}
        dpr={[1, 1.75]}
        gl={{ antialias: true }}
        onCreated={({ camera, gl }) => {
          camera.lookAt(0, 0, 0);
          gl.toneMappingExposure = 1.25;
        }}
      >
        <Scene people={people} reducedMotion={reducedMotion} onSelect={choose} focus={focus} onDone={() => setFocus(null)} strike={strike} />
      </Canvas>
    </div>
  );
}
