"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, useGLTF } from "@react-three/drei";
import { Suspense, useMemo, useRef } from "react";
import { Box3, Group, Vector3 } from "three";

export interface ShowcaseModel {
  key: string;
  src: string;
}

function Model({ src, spin }: { src: string; spin: boolean }) {
  const { scene } = useGLTF(src, false, true);
  const object = useMemo(() => {
    const clone = scene.clone(true);
    const box = new Box3().setFromObject(clone);
    const size = box.getSize(new Vector3());
    const scale = 2.3 / Math.max(size.x, size.y, size.z, 1e-6);
    clone.scale.setScalar(scale);
    clone.position.copy(box.getCenter(new Vector3()).multiplyScalar(-scale));
    return clone;
  }, [scene]);
  const group = useRef<Group>(null);
  const grow = useRef(0);
  useFrame((state, delta) => {
    const node = group.current;
    if (!node) return;
    grow.current = Math.min(1, grow.current + delta * 2.4);
    const eased = 1 - Math.pow(1 - grow.current, 3);
    node.scale.setScalar(0.6 + 0.4 * eased);
    if (spin) node.rotation.y += delta * 0.55;
    node.position.y = Math.sin(state.clock.elapsedTime * 1.2) * 0.06;
  });
  return (
    <group ref={group}>
      <primitive object={object} />
    </group>
  );
}

/** One rotating glTF model on a soft stage, lit by local light formers so nothing is fetched at runtime. */
export default function ModelShowcase({ model, spin = true, className }: { model: ShowcaseModel; spin?: boolean; className?: string }) {
  return (
    <Canvas className={className} dpr={[1, 1.75]} camera={{ position: [0, 0.4, 4.2], fov: 38 }} gl={{ antialias: true, alpha: true }}>
      <ambientLight intensity={0.5} />
      <directionalLight position={[3, 4, 3]} intensity={1.6} />
      <directionalLight position={[-4, 2, -2]} intensity={0.6} color="#a092ff" />
      <Environment resolution={128}>
        <Lightformer intensity={2.2} position={[0, 3, 2]} scale={[6, 2, 1]} color="#ffffff" />
        <Lightformer intensity={1.4} position={[-4, 0, 1]} scale={[2, 4, 1]} color="#6ff0d3" />
        <Lightformer intensity={1.2} position={[4, 0, 1]} scale={[2, 4, 1]} color="#ffbd61" />
      </Environment>
      <Suspense fallback={null}>
        <Model key={model.key} src={model.src} spin={spin} />
      </Suspense>
      <ContactShadows position={[0, -1.35, 0]} opacity={0.45} scale={6} blur={2.6} far={3} color="#000000" />
    </Canvas>
  );
}
