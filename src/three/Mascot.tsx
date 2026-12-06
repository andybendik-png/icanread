import { useFrame } from '@react-three/fiber';
import { PerspectiveCamera } from '@react-three/drei';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { AvatarConfig } from '../domain/types';

export type Mood = 'idle' | 'happy' | 'sleepy' | 'listening' | 'party';

interface MascotProps {
  avatar: AvatarConfig;
  mood?: Mood;
  /** Called every frame; returns 0..1 microphone level (Recording Studio). */
  level?: () => number;
  hovered?: boolean;
  scale?: number;
  /** Phase offset so a row of mascots doesn't bob in sync. */
  seed?: number;
}

const WHITE = new THREE.Color('#ffffff');
const INK = new THREE.Color('#1f2937');

/** Low-poly reading buddy built from ~10 primitives (no model files, tiny GPU cost). */
export function Mascot({ avatar, mood = 'idle', level, hovered = false, scale = 1, seed = 0 }: MascotProps) {
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const eyes = useRef<THREE.Group>(null);
  const mouth = useRef<THREE.Mesh>(null);
  const book = useRef<THREE.Group>(null);
  const color = useMemo(() => new THREE.Color(avatar.color), [avatar.color]);
  const accent = useMemo(() => new THREE.Color(avatar.accent), [avatar.accent]);
  const squash = useRef(1);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime + seed * 1.7;
    const g = root.current;
    const b = body.current;
    if (!g || !b) return;
    const lvl = level?.() ?? 0;

    let y = Math.sin(t * 2) * 0.06;
    let spin = 0;
    let s = 1;
    if (mood === 'happy') y = Math.abs(Math.sin(t * 4)) * 0.22;
    if (mood === 'party') {
      y = Math.abs(Math.sin(t * 5)) * 0.35;
      spin = t * 2.2;
    }
    if (mood === 'sleepy') y = Math.sin(t * 0.8) * 0.03 - 0.05;
    if (mood === 'listening') s = 1 + lvl * 0.18;
    if (hovered) y += Math.abs(Math.sin(t * 6)) * 0.12;

    // Squash & stretch on landing gives a tactile, cartoony feel.
    const targetSquash = mood === 'happy' || mood === 'party' || hovered ? 1 + Math.cos(t * (mood === 'party' ? 10 : 8)) * 0.06 : 1;
    squash.current += (targetSquash - squash.current) * Math.min(1, delta * 10);
    b.position.y = y;
    b.scale.set(s / squash.current ** 0.5, s * squash.current, s / squash.current ** 0.5);

    // Tilt toward pointer (profile picker) or gently sway.
    const px = hovered ? state.pointer.x : Math.sin(t * 0.7) * 0.15;
    const py = hovered ? state.pointer.y : 0;
    g.rotation.y = THREE.MathUtils.lerp(g.rotation.y, spin || px * 0.6, Math.min(1, delta * 6));
    g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, -py * 0.25, Math.min(1, delta * 6));
    g.rotation.z = mood === 'sleepy' ? Math.sin(t * 0.8) * 0.08 : 0;

    // Blink every ~3.5 s; sleepy = half-closed.
    if (eyes.current) {
      const blink = (t % 3.5) < 0.12 ? 0.1 : 1;
      eyes.current.scale.y = mood === 'sleepy' ? 0.35 : blink;
    }
    if (mouth.current) {
      // open: 0 = closed smile line, 1 = wide open (happy / loud reading)
      const open = mood === 'listening' ? Math.min(1, 0.15 + lvl * 1.4) : mood === 'happy' || mood === 'party' ? 0.8 : mood === 'sleepy' ? 0 : 0.25;
      mouth.current.scale.y = THREE.MathUtils.lerp(mouth.current.scale.y, 0.03 + open * 0.11, Math.min(1, delta * 12));
    }
    if (book.current) book.current.rotation.x = -0.5 + Math.sin(t * 3) * (mood === 'listening' ? 0.05 + lvl * 0.2 : 0.03);
  });

  return (
    <group ref={root} scale={scale}>
      <group ref={body}>
        {/* body */}
        <mesh castShadow>
          <icosahedronGeometry args={[1, 2]} />
          <meshStandardMaterial color={color} flatShading roughness={0.55} />
        </mesh>
        {/* belly */}
        <mesh position={[0, -0.4, 0.6]} scale={[0.55, 0.45, 0.32]}>
          <icosahedronGeometry args={[1, 1]} />
          <meshStandardMaterial color={accent} flatShading roughness={0.7} />
        </mesh>
        {/* eyes */}
        <group ref={eyes} position={[0, 0.28, 0.82]}>
          {[-0.32, 0.32].map((x) => (
            <group key={x} position={[x, 0, 0]}>
              <mesh scale={[0.24, 0.27, 0.12]}>
                <sphereGeometry args={[1, 16, 12]} />
                <meshStandardMaterial color={WHITE} roughness={0.3} />
              </mesh>
              <mesh position={[0.02, -0.02, 0.1]} scale={[0.12, 0.14, 0.06]}>
                <sphereGeometry args={[1, 12, 10]} />
                <meshStandardMaterial color={INK} roughness={0.2} />
              </mesh>
            </group>
          ))}
        </group>
        {/* mouth */}
        <mesh ref={mouth} position={[0, -0.12, 0.99]} scale={[0.16, 0.05, 0.05]}>
          <sphereGeometry args={[1, 12, 10]} />
          <meshStandardMaterial color="#7f1d1d" />
        </mesh>
        {avatar.shape === 'owl' && (
          <>
            {[-0.55, 0.55].map((x) => (
              <mesh key={x} position={[x, 0.95, 0]} rotation={[0, 0, x > 0 ? -0.4 : 0.4]}>
                <coneGeometry args={[0.22, 0.5, 5]} />
                <meshStandardMaterial color={color} flatShading />
              </mesh>
            ))}
            <mesh position={[0, 0.08, 1]} rotation={[Math.PI / 2, 0, 0]}>
              <coneGeometry args={[0.1, 0.25, 4]} />
              <meshStandardMaterial color="#f59e0b" flatShading />
            </mesh>
          </>
        )}
        {avatar.shape === 'bear' &&
          [-0.62, 0.62].map((x) => (
            <mesh key={x} position={[x, 0.8, 0]} scale={0.32}>
              <icosahedronGeometry args={[1, 1]} />
              <meshStandardMaterial color={color} flatShading />
            </mesh>
          ))}
        {avatar.shape === 'blob' && (
          <>
            <mesh position={[0, 1.15, 0]} scale={[0.04, 0.3, 0.04]}>
              <cylinderGeometry args={[1, 1, 1, 6]} />
              <meshStandardMaterial color={color} />
            </mesh>
            <mesh position={[0, 1.35, 0]} scale={0.13}>
              <icosahedronGeometry args={[1, 1]} />
              <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.4} flatShading />
            </mesh>
          </>
        )}
        {/* held book */}
        <group ref={book} position={[0, -0.72, 1.02]}>
          <mesh position={[-0.27, 0, 0]} rotation={[0, 0.25, 0]}>
            <boxGeometry args={[0.52, 0.66, 0.05]} />
            <meshStandardMaterial color="#ef4444" flatShading />
          </mesh>
          <mesh position={[0.27, 0, 0]} rotation={[0, -0.25, 0]}>
            <boxGeometry args={[0.52, 0.66, 0.05]} />
            <meshStandardMaterial color="#3b82f6" flatShading />
          </mesh>
          <mesh position={[0, 0, 0.04]} scale={[0.95, 0.58, 0.02]}>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color="#fffbeb" />
          </mesh>
        </group>
      </group>
    </group>
  );
}

/** Camera + lights every 3D view needs. */
export function StageRig({ z = 4.6, y = 0 }: { z?: number; y?: number }) {
  return (
    <>
      <PerspectiveCamera makeDefault position={[0, y, z]} fov={38} />
      <ambientLight intensity={0.9} />
      <directionalLight position={[3, 4, 5]} intensity={1.6} />
      <directionalLight position={[-4, -1, 2]} intensity={0.45} color="#bfdbfe" />
    </>
  );
}
