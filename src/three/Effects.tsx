import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';

const tmp = new THREE.Object3D();

/** Instanced floating stars + mini books orbiting the companion (2 draw calls total). */
export function FloatingStuff({ count = 14, radius = 2.3, intensity = 1 }: { count?: number; radius?: number; intensity?: number }) {
  const stars = useRef<THREE.InstancedMesh>(null);
  const books = useRef<THREE.InstancedMesh>(null);
  const seeds = useMemo(
    () => Array.from({ length: count }, (_, i) => ({ a: (i / count) * Math.PI * 2, r: radius * (0.8 + Math.random() * 0.4), y: (Math.random() - 0.5) * 2, s: 0.5 + Math.random() * 0.8 })),
    [count, radius],
  );
  const half = Math.ceil(count / 2);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    seeds.forEach((p, i) => {
      const a = p.a + t * 0.25 * p.s;
      tmp.position.set(Math.cos(a) * p.r, p.y + Math.sin(t * p.s + i) * 0.25, Math.sin(a) * p.r * 0.5 - 1);
      tmp.rotation.set(t * p.s, t * 0.7 * p.s, 0);
      tmp.scale.setScalar((i < half ? 0.11 : 0.15) * (0.6 + 0.4 * intensity));
      tmp.updateMatrix();
      const mesh = i < half ? stars.current : books.current;
      mesh?.setMatrixAt(i < half ? i : i - half, tmp.matrix);
    });
    if (stars.current) stars.current.instanceMatrix.needsUpdate = true;
    if (books.current) books.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <instancedMesh ref={stars} args={[undefined, undefined, half]}>
        <octahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#fde047" emissive="#facc15" emissiveIntensity={0.5} flatShading />
      </instancedMesh>
      <instancedMesh ref={books} args={[undefined, undefined, count - half]}>
        <boxGeometry args={[1, 1.3, 0.35]} />
        <meshStandardMaterial color="#60a5fa" flatShading />
      </instancedMesh>
    </>
  );
}

/** Spinning low-poly trophy. */
export function Trophy() {
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }, dt) => {
    if (!g.current) return;
    g.current.rotation.y += dt * 1.4;
    g.current.position.y = Math.sin(clock.elapsedTime * 2) * 0.08;
  });
  const gold = <meshStandardMaterial color="#fcc419" emissive="#b45309" emissiveIntensity={0.25} metalness={0.35} roughness={0.35} flatShading />;
  return (
    <group ref={g} position={[0, -0.1, 0]}>
      <mesh position={[0, 0.55, 0]}>
        <cylinderGeometry args={[0.75, 0.35, 0.95, 10, 1, true]} />
        {gold}
      </mesh>
      <mesh position={[0, 0.08, 0]}>
        <sphereGeometry args={[0.36, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
        {gold}
      </mesh>
      {[-0.78, 0.78].map((x) => (
        <mesh key={x} position={[x, 0.6, 0]} rotation={[0, 0, Math.PI / 2]}>
          <torusGeometry args={[0.22, 0.06, 6, 12]} />
          {gold}
        </mesh>
      ))}
      <mesh position={[0, -0.25, 0]}>
        <cylinderGeometry args={[0.1, 0.14, 0.4, 8]} />
        {gold}
      </mesh>
      <mesh position={[0, -0.5, 0]}>
        <boxGeometry args={[0.8, 0.18, 0.8]} />
        <meshStandardMaterial color="#7c3aed" flatShading />
      </mesh>
      <mesh position={[0, 0.62, 0.68]} rotation={[0.15, 0, 0]}>
        <octahedronGeometry args={[0.18, 0]} />
        <meshStandardMaterial color="#fff" emissive="#fde68a" emissiveIntensity={0.8} flatShading />
      </mesh>
    </group>
  );
}

const COLORS = ['#58cc02', '#1cb0f6', '#ff4b4b', '#ffc800', '#ce82ff', '#ff9600'];

/** Instanced confetti burst that re-fires every few seconds (1 draw call). */
export function ParticleBurst({ count = 140, every = 3.2 }: { count?: number; every?: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const parts = useMemo(
    () =>
      Array.from({ length: count }, () => ({
        v: new THREE.Vector3((Math.random() - 0.5) * 6, 3 + Math.random() * 4, (Math.random() - 0.5) * 3),
        spin: Math.random() * 10,
      })),
    [count],
  );
  const colored = useRef(false);
  useFrame(({ clock }) => {
    const m = mesh.current;
    if (!m) return;
    if (!colored.current) {
      const c = new THREE.Color();
      for (let i = 0; i < count; i++) m.setColorAt(i, c.set(COLORS[i % COLORS.length]));
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      colored.current = true;
    }
    const t = clock.elapsedTime % every;
    parts.forEach((p, i) => {
      tmp.position.set(p.v.x * t, 0.4 + p.v.y * t - 4.5 * t * t, p.v.z * t);
      tmp.rotation.set(p.spin * t, p.spin * t * 0.7, 0);
      tmp.scale.setScalar(t < every - 0.4 ? 0.07 : 0.07 * Math.max(0, (every - t) / 0.4));
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, count]}>
      <tetrahedronGeometry args={[1, 0]} />
      <meshStandardMaterial vertexColors={false} flatShading />
    </instancedMesh>
  );
}
