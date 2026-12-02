"use client";

import { Line, OrbitControls, useTexture } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { earthPosition, groupPoints, zoomForEarthDistance } from "@allora-global/shared/field";

/** Whole Earth, with New York in the middle. Far enough that the globe fits the frame. */
const OPENING_CAMERA = earthPosition(40.7128, -74.006, 3.4);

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
  bio: string;
  skill: string;
  badges: string[];
  handle: string;
  self: boolean;
  messageable: boolean;
  moving: boolean;
}

interface Props {
  people: EarthPerson[];
  reducedMotion: boolean;
  onSelect?: (group: EarthPerson[]) => void;
  selectedId?: string | null;
  highlightId?: string | null;
  /** Showcase globes turn on their own. The app globe waits for a drag. */
  spin?: boolean;
  /** Selecting someone does not move the camera. */
  interactive?: boolean;
  link?: { from: { lat: number; lon: number }; to: { lat: number; lon: number } } | null;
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

function faceSize(distance: number): number {
  return Math.min(0.066, Math.max(0.03, (distance - 0.9) * 0.036));
}

function facing(camera: THREE.Camera, spot: THREE.Vector3): boolean {
  const normal = spot.clone().normalize();
  return normal.dot(camera.position.clone().sub(spot).normalize()) > 0.12;
}

const SPINNER_VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/** One blue arc, fixed in local space. The mesh itself turns so the stroke travels. */
const SPINNER_FRAGMENT = `
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float radius = length(p);
    float band = smoothstep(0.52, 0.56, radius) * (1.0 - smoothstep(0.74, 0.78, radius));
    float angle = atan(p.y, p.x);
    float along = mod(angle + 3.14159265, 6.2831853);
    float span = 2.4;
    float t = clamp(along / span, 0.0, 1.0);
    float alpha = band * (1.0 - smoothstep(0.0, 1.0, t)) * step(along, span);
    vec3 blue = mix(vec3(0.55, 0.86, 1.0), vec3(0.12, 0.32, 0.62), t);
    if (alpha < 0.02) discard;
    gl_FragColor = vec4(blue, alpha);
  }
`;

function Spinner({ reducedMotion }: { reducedMotion: boolean }) {
  const mesh = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!mesh.current || reducedMotion) return;
    mesh.current.rotation.z = -clock.elapsedTime * 1.8;
  });
  return (
    <mesh ref={mesh} renderOrder={4}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        glslVersion={THREE.GLSL1}
        transparent
        depthWrite={false}
        toneMapped={false}
        vertexShader={SPINNER_VERTEX}
        fragmentShader={SPINNER_FRAGMENT}
      />
    </mesh>
  );
}

/** Circular portrait with a dark outer ring and a light inner ring, so it reads on land and ocean. */
function Face({
  url,
  letter = "?",
  position,
  onClick,
  highlighted = false,
  reducedMotion = false,
}: {
  url: string;
  /** Shown when there is no photograph. */
  letter?: string;
  position: [number, number, number];
  onClick?: () => void;
  highlighted?: boolean;
  reducedMotion?: boolean;
}) {
  if (!url) return <LetterFace letter={letter} position={position} onClick={onClick} highlighted={highlighted} reducedMotion={reducedMotion} />;
  return <PhotoFace url={url} position={position} onClick={onClick} highlighted={highlighted} reducedMotion={reducedMotion} />;
}

/** Initials, for a member who has not added a photo. */
function LetterFace(props: { letter: string; position: [number, number, number]; onClick?: () => void; highlighted?: boolean; reducedMotion?: boolean }) {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext("2d");
    const result = new THREE.CanvasTexture(canvas);
    if (context) {
      context.fillStyle = "#231e18";
      context.fillRect(0, 0, 128, 128);
      context.fillStyle = "#e8c060";
      context.font = "600 72px 'Helvetica Neue', Helvetica, Arial, sans-serif";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(props.letter, 64, 70);
    }
    result.colorSpace = THREE.SRGBColorSpace;
    result.needsUpdate = true;
    return result;
  }, [props.letter]);
  return <FaceMesh {...props} texture={texture} />;
}

function PhotoFace({ url, ...props }: { url: string; position: [number, number, number]; onClick?: () => void; highlighted?: boolean; reducedMotion?: boolean }) {
  const texture = useTexture(url);
  texture.colorSpace = THREE.SRGBColorSpace;
  return <FaceMesh {...props} texture={texture} />;
}

function FaceMesh({
  texture,
  position,
  onClick,
  highlighted = false,
  reducedMotion = false,
}: {
  texture: THREE.Texture;
  position: [number, number, number];
  onClick?: () => void;
  highlighted?: boolean;
  reducedMotion?: boolean;
}) {
  const rig = useRef<THREE.Group>(null);
  useFrame(({ camera }) => {
    const node = rig.current;
    if (!node) return;
    const spot = new THREE.Vector3(...position);
    node.visible = facing(camera, spot);
    node.position.copy(spot);
    node.lookAt(camera.position);
    node.scale.setScalar(faceSize(camera.position.length()));
  });
  return (
    <group ref={rig} position={position}>
      <mesh renderOrder={1}>
        <ringGeometry args={[0.46, 0.54, 48]} />
        <meshBasicMaterial color="#f7f8fa" toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh
        renderOrder={3}
        onClick={(event) => {
          event.stopPropagation();
          onClick?.();
        }}
      >
        <circleGeometry args={[0.45, 40]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      {highlighted && <Spinner reducedMotion={reducedMotion} />}
    </group>
  );
}

function ClusterMark({ count, position, onClick }: { count: number; position: [number, number, number]; onClick?: () => void }) {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.fillStyle = "#070b12";
    context.beginPath();
    context.arc(64, 64, 60, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.arc(64, 64, 50, 0, Math.PI * 2);
    context.fillStyle = "#121826";
    context.fill();
    context.lineWidth = 8;
    context.strokeStyle = "#ffffff";
    context.stroke();
    context.fillStyle = "#f5f7fc";
    context.font = "700 52px sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(String(count), 64, 68);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    return map;
  }, [count]);
  const rig = useRef<THREE.Group>(null);
  useFrame(({ camera }) => {
    const node = rig.current;
    if (!node) return;
    const spot = new THREE.Vector3(...position);
    node.visible = facing(camera, spot);
    node.position.copy(spot);
    node.lookAt(camera.position);
    node.scale.setScalar(faceSize(camera.position.length()) * 1.15);
  });
  if (!texture) return null;
  return (
    <group ref={rig}>
      <mesh
        onClick={(event) => {
          event.stopPropagation();
          onClick?.();
        }}
      >
        <circleGeometry args={[0.5, 32]} />
        <meshBasicMaterial map={texture} transparent />
      </mesh>
    </group>
  );
}

function People({ people, onSelect, highlightId, reducedMotion }: { people: EarthPerson[]; onSelect?: (group: EarthPerson[]) => void; highlightId?: string | null; reducedMotion: boolean }) {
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
        const featured = highlightId ? group.items.find((item) => item.id === highlightId) : undefined;
        if (group.clustered && !featured) {
          return <ClusterMark key={`cluster:${group.lon.toFixed(2)}:${group.lat.toFixed(2)}`} count={group.items.length} position={[x, y, z]} onClick={() => onSelect?.(group.items)} />;
        }
        const person = featured ?? group.items[0]!;
        return (
          <Face
            key={person.id}
            url={person.portrait}
            letter={person.name.trim().slice(0, 1).toUpperCase() || "?"}
            position={[x, y, z]}
            highlighted={featured?.id === highlightId}
            reducedMotion={reducedMotion}
            onClick={() => onSelect?.(featured ? [person] : group.items)}
          />
        );
      })}
    </Suspense>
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

function Scene({ people, reducedMotion, onSelect, focus, onDone, highlightId, spin = false, link = null }: Props & { focus: THREE.Vector3 | null; onDone: () => void }) {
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
      <People people={people} onSelect={onSelect} highlightId={highlightId} reducedMotion={reducedMotion} />
      {link && (
        <Line
          points={[earthPosition(link.from.lat, link.from.lon, 1.02), earthPosition(link.to.lat, link.to.lon, 1.02)]}
          color="#ffbd61"
          lineWidth={1.5}
          transparent
          opacity={0.85}
        />
      )}
      <OrbitControls makeDefault enablePan={false} minDistance={1.55} maxDistance={3.6} autoRotate={spin && !reducedMotion && !focus} autoRotateSpeed={0.12} enableDamping />
      <Flight goal={focus} onDone={onDone} />
    </>
  );
}

export default function EarthScene({
  people,
  reducedMotion,
  onSelect,
  highlightId = null,
  spin = false,
  interactive = false,
  link = null,
  className,
}: Props & { className?: string }) {
  const [focus, setFocus] = useState<THREE.Vector3 | null>(null);
  function choose(group: EarthPerson[]) {
    const person = group[0];
    if (person && !interactive) {
      const [x, y, z] = earthPosition(person.lat, person.lon, 1.55);
      setFocus(new THREE.Vector3(x, y, z));
    }
    onSelect?.(group);
  }
  return (
    <div className={className ?? "h-full w-full"}>
      <Canvas
        camera={{ position: OPENING_CAMERA, fov: 35 }}
        dpr={[1, 1.75]}
        gl={{ antialias: true }}
        onCreated={({ camera, gl }) => {
          camera.lookAt(0, 0, 0);
          gl.toneMappingExposure = 1.25;
        }}
      >
        <Scene people={people} reducedMotion={reducedMotion} onSelect={choose} focus={focus} onDone={() => setFocus(null)} highlightId={highlightId} spin={spin} link={link} />
      </Canvas>
    </div>
  );
}
