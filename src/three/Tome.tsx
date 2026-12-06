import { useFrame } from '@react-three/fiber';
import { Environment, Lightformer, PerspectiveCamera, RoundedBox } from '@react-three/drei';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { KidTheme } from '../domain/types';
import { PALETTES, tierForLevel, type Palette } from '../theme/palette';
import { glowTexture } from './sprites';

export type TomeMode = 'idle' | 'listening' | 'celebrate' | 'sleepy';

interface TomeProps {
  theme: KidTheme;
  level: number;
  mode?: TomeMode;
  /** 0..1 live mic amplitude, read every frame (Recording Studio). */
  mic?: () => number;
  hovered?: boolean;
  scale?: number;
  seed?: number;
}

const W = 1.12; // cover width (one side)
const H = 1.56;
const T = 0.075;
const RING_R = 1.62;
const easeInOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);
const lerp = THREE.MathUtils.lerp;

/**
 * The Levitating Tome: a beveled clearcoat hardcover with gold spine trim, fluttering pages and an
 * emissive energy core, surrounded by theme-specific orbiters that evolve with the kid's level:
 *   tier 1 (L1-3)  one ring, 3 crystals
 *   tier 2 (L4-7)  two counter-rotating rings, 6 crystals, denser energy
 *   tier 3 (L8+)   + golden halo, 9 crystals, fast energy particles
 * Every animated value is driven from refs inside useFrame — zero React re-renders per frame.
 */
export function Tome({ theme, level, mode = 'idle', mic, hovered = false, scale = 1, seed = 0 }: TomeProps) {
  const pal = PALETTES[theme];
  const tier = tierForLevel(level);
  const root = useRef<THREE.Group>(null);
  const book = useRef<THREE.Group>(null);
  const left = useRef<THREE.Group>(null);
  const right = useRef<THREE.Group>(null);
  const pages = useRef<(THREE.Group | null)[]>([]);
  const core = useRef<THREE.Mesh>(null);
  const coreGlow = useRef<THREE.Sprite>(null);
  const light = useRef<THREE.PointLight>(null);
  const ringA = useRef<THREE.Group>(null);
  const ringB = useRef<THREE.Group>(null);
  const halo = useRef<THREE.Group>(null);
  const open = useRef(0.5);
  const energy = useRef(0);

  const mats = useMemo(() => makeMaterials(pal), [pal]);

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime + seed * 2.3;
    const k = Math.min(1, dt * 6);
    const amp = mic?.() ?? 0;
    const listening = mode === 'listening';
    energy.current = lerp(energy.current, listening ? amp : mode === 'celebrate' ? 0.7 : hovered ? 0.35 : mode === 'sleepy' ? 0 : 0.15, Math.min(1, dt * 10));
    const e = energy.current;

    // ---- book opening (wider while reading aloud)
    const targetOpen = listening ? 0.62 + amp * 0.36 : mode === 'celebrate' ? 0.92 : hovered ? 0.74 : mode === 'sleepy' ? 0.3 : 0.56 + Math.sin(t * 0.9) * 0.03;
    open.current = lerp(open.current, targetOpen, k);
    const phi = (1 - open.current) * (Math.PI / 2) * 0.95;
    if (left.current) left.current.rotation.y = phi;
    if (right.current) right.current.rotation.y = -phi;

    // ---- page flutter: pages sweep across the front of the spine
    pages.current.forEach((pg, i) => {
      if (!pg) return;
      let p: number;
      if (listening || mode === 'celebrate') p = ((t * (mode === 'celebrate' ? 0.9 : 0.35 + amp * 0.9) + i / 3) % 1);
      else p = 0.04 + 0.05 * (0.5 + 0.5 * Math.sin(t * 1.4 + i * 1.3)) + (hovered ? 0.06 * i : 0);
      pg.rotation.y = lerp(-phi, -(Math.PI - phi), easeInOut(p));
    });

    // ---- levitation, breathing & pointer tilt
    const g = root.current;
    if (g) {
      const bob = mode === 'celebrate' ? Math.abs(Math.sin(t * 3.2)) * 0.22 : Math.sin(t * 1.3) * (mode === 'sleepy' ? 0.03 : 0.08);
      g.position.y = bob;
      const px = mode === 'celebrate' ? 0 : state.pointer.x;
      const py = mode === 'celebrate' ? 0 : state.pointer.y;
      g.rotation.y = mode === 'celebrate' ? t * 1.1 : lerp(g.rotation.y, px * (hovered ? 0.55 : 0.28) + Math.sin(t * 0.5) * 0.08, k);
      g.rotation.x = lerp(g.rotation.x, -py * 0.18, k);
      const s = 1 + Math.sin(t * 1.6) * 0.012 + (hovered ? 0.04 : 0);
      g.scale.setScalar(lerp(g.scale.x, s, k));
    }

    // ---- energy core pulses with mic amplitude
    if (core.current) {
      const pulse = 1 + Math.sin(t * 4) * 0.06 + e * 0.9;
      core.current.scale.setScalar(pulse);
      core.current.rotation.set(t * 0.9, t * 1.3, 0);
      (core.current.material as THREE.MeshStandardMaterial).emissiveIntensity = (mode === 'sleepy' ? 1.2 : 2.6) + e * 6;
    }
    if (coreGlow.current) coreGlow.current.scale.setScalar(0.8 + e * 1.3 + Math.sin(t * 3) * 0.05);
    if (light.current) light.current.intensity = (mode === 'sleepy' ? 0.6 : 1.4) + e * 6;

    // ---- orbit rings & crystals
    const spin = (mode === 'sleepy' ? 0.25 : 1) * (1 + e * 3.5) * (tier === 3 ? 1.35 : 1);
    if (ringA.current) {
      ringA.current.rotation.z += dt * 0.35 * spin;
      ringA.current.scale.setScalar(1 + e * 0.1);
    }
    if (ringB.current) {
      ringB.current.rotation.z -= dt * 0.5 * spin;
      ringB.current.scale.setScalar(1 + e * 0.12);
    }
    if (halo.current) {
      halo.current.rotation.z += dt * 0.6;
      halo.current.position.y = H / 2 + 0.48 + Math.sin(t * 2) * 0.04;
    }
  });

  const crystals = tier === 1 ? 3 : tier === 2 ? 6 : 9;

  return (
    <group ref={root} scale={scale}>
      {/* ------------------------------------------------ the book */}
      <group ref={book} rotation={[-0.32, 0, 0]} position={[0, -0.05, 0]}>
        {/* spine */}
        <mesh material={mats.trim}>
          <cylinderGeometry args={[0.065, 0.065, H + 0.02, 16]} />
        </mesh>
        {[-1, 1].map((side) => (
          <group key={side} ref={side < 0 ? left : right}>
            <RoundedBox args={[W, H, T]} radius={0.03} smoothness={3} position={[(side * W) / 2, 0, 0]} material={mats.cover} />
            {/* gold corner/edge trim on the outer edge */}
            <mesh position={[side * (W - 0.02), 0, 0]} material={mats.trim}>
              <boxGeometry args={[0.05, H + 0.01, T + 0.012]} />
            </mesh>
            {/* glowing inlay line on the cover */}
            <mesh position={[(side * W) / 2, 0, -T / 2 - 0.002]} material={mats.inlay}>
              <boxGeometry args={[W * 0.7, 0.018, 0.004]} />
            </mesh>
            {/* page block */}
            <mesh position={[side * (W / 2 - 0.02), 0, T / 2 + 0.055]} material={mats.pages}>
              <boxGeometry args={[W - 0.1, H - 0.1, 0.11]} />
            </mesh>
          </group>
        ))}
        {/* fluttering loose pages (hinged at the spine) */}
        {[0, 1, 2].map((i) => (
          <group key={i} ref={(el) => (pages.current[i] = el)} position={[0, 0, T / 2 + 0.11]}>
            <mesh position={[(W - 0.12) / 2, 0, 0]} material={mats.page}>
              <planeGeometry args={[W - 0.12, H - 0.14]} />
            </mesh>
          </group>
        ))}
        {/* energy core above the pages */}
        <group position={[0, 0.05, 0.62]}>
          <mesh ref={core} material={mats.core}>
            <icosahedronGeometry args={[0.15, 0]} />
          </mesh>
          <sprite ref={coreGlow} material={mats.coreGlow} scale={1.1} />
          <pointLight ref={light} color={pal.primary} intensity={1.4} distance={3} decay={2} />
        </group>
      </group>

      {/* ------------------------------------------------ orbiters */}
      <group rotation={[Math.PI / 2 - 0.42, 0, 0.12]}>
        <group ref={ringA}>
          <ThemeRing theme={theme} pal={pal} mats={mats} radius={RING_R} />
        </group>
      </group>
      {tier >= 2 && (
        <group rotation={[Math.PI / 2 + 0.55, 0.35, 0]}>
          <group ref={ringB}>
            <ThemeRing theme={theme} pal={pal} mats={mats} radius={RING_R * 0.86} secondary />
          </group>
        </group>
      )}
      {tier === 3 && (
        <group ref={halo} position={[0, H / 2 + 0.48, -0.15]} rotation={[Math.PI / 2 - 0.25, 0, 0]}>
          <mesh material={mats.haloMat}>
            <torusGeometry args={[0.5, 0.032, 12, 64]} />
          </mesh>
          <sprite material={mats.haloGlow} scale={1.6} />
        </group>
      )}
      <Crystals theme={theme} count={crystals} mats={mats} speed={tier === 3 ? 1.6 : 1} />
      <Energy pal={pal} count={tier === 1 ? 36 : tier === 2 ? 70 : 120} speed={tier === 3 ? 2.2 : tier === 2 ? 1.4 : 1} energy={energy} />
    </group>
  );
}

type Mats = ReturnType<typeof makeMaterials>;

function makeMaterials(pal: Palette) {
  const glow = glowTexture();
  return {
    cover: new THREE.MeshPhysicalMaterial({ color: pal.cover, roughness: 0.38, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.18 }),
    trim: new THREE.MeshStandardMaterial({ color: pal.gold, metalness: 1, roughness: 0.22, emissive: pal.gold, emissiveIntensity: 0.12 }),
    inlay: new THREE.MeshBasicMaterial({ color: pal.coverEdge, toneMapped: false }),
    pages: new THREE.MeshStandardMaterial({ color: '#cfc3a8', roughness: 0.9, emissive: pal.primary, emissiveIntensity: 0.04 }),
    page: new THREE.MeshStandardMaterial({ color: '#d9cfb8', roughness: 0.85, side: THREE.DoubleSide, emissive: pal.primary, emissiveIntensity: 0.04 }),
    core: new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: pal.primary, emissiveIntensity: 2.6, flatShading: true, toneMapped: false }),
    coreGlow: new THREE.SpriteMaterial({ map: glow, color: pal.primary, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 }),
    ringMain: new THREE.MeshBasicMaterial({ color: pal.secondary, toneMapped: false, transparent: true, opacity: 0.95 }),
    ringSoft: new THREE.MeshBasicMaterial({ color: pal.secondary, toneMapped: false, transparent: true, opacity: 0.35 }),
    ringGold: new THREE.MeshStandardMaterial({ color: pal.gold, metalness: 1, roughness: 0.25, emissive: pal.gold, emissiveIntensity: 0.35 }),
    ringPrimary: new THREE.MeshBasicMaterial({ color: pal.primary, toneMapped: false, transparent: true, opacity: 0.9 }),
    crystal: new THREE.MeshStandardMaterial({ color: pal.crystal, emissive: pal.crystal, emissiveIntensity: 0.7, roughness: 0.15, metalness: 0.3, flatShading: true }),
    crystalAlt: new THREE.MeshStandardMaterial({ color: pal.secondary, emissive: pal.secondary, emissiveIntensity: 0.7, roughness: 0.15, metalness: 0.3, flatShading: true }),
    haloMat: new THREE.MeshStandardMaterial({ color: pal.gold, emissive: pal.gold, emissiveIntensity: 1.4, metalness: 0.8, roughness: 0.2, toneMapped: false }),
    haloGlow: new THREE.SpriteMaterial({ map: glow, color: pal.gold, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.7 }),
    sparkle: new THREE.SpriteMaterial({ map: glow, color: pal.gold, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
  };
}

/** boy: holographic hex ring · girl: golden starlight ring · explorer: gold compass ring. */
function ThemeRing({ theme, mats, radius, secondary = false }: { theme: KidTheme; pal: Palette; mats: Mats; radius: number; secondary?: boolean }) {
  if (theme === 'boy') {
    return (
      <>
        <mesh material={secondary ? mats.ringPrimary : mats.ringMain}>
          <torusGeometry args={[radius, 0.022, 3, 6]} />
        </mesh>
        <mesh material={mats.ringSoft} rotation={[0, 0, Math.PI / 6]}>
          <torusGeometry args={[radius - 0.1, 0.008, 3, 6]} />
        </mesh>
      </>
    );
  }
  if (theme === 'girl') {
    return (
      <>
        <mesh material={secondary ? mats.ringPrimary : mats.ringGold}>
          <torusGeometry args={[radius, 0.016, 8, 128]} />
        </mesh>
        {Array.from({ length: secondary ? 4 : 7 }, (_, i) => {
          const a = (i / (secondary ? 4 : 7)) * Math.PI * 2;
          return <sprite key={i} material={mats.sparkle} position={[Math.cos(a) * radius, Math.sin(a) * radius, 0]} scale={0.22} />;
        })}
      </>
    );
  }
  return (
    <>
      <mesh material={secondary ? mats.ringPrimary : mats.ringGold}>
        <torusGeometry args={[radius, 0.028, 10, 96]} />
      </mesh>
      {!secondary &&
        Array.from({ length: 16 }, (_, i) => {
          const a = (i / 16) * Math.PI * 2;
          const major = i % 4 === 0;
          return (
            <mesh key={i} material={mats.ringGold} position={[Math.cos(a) * (radius - 0.09), Math.sin(a) * (radius - 0.09), 0]} rotation={[0, 0, a]}>
              <boxGeometry args={[major ? 0.16 : 0.08, 0.025, 0.025]} />
            </mesh>
          );
        })}
    </>
  );
}

/** Orbiting shards (boy) / prisms (girl) / emerald crystals (explorer). */
function Crystals({ theme, count, mats, speed }: { theme: KidTheme; count: number; mats: Mats; speed: number }) {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const seeds = useMemo(
    () => Array.from({ length: count }, (_, i) => ({ a: (i / count) * Math.PI * 2, r: 1.25 + (i % 3) * 0.22, y: ((i % 4) - 1.5) * 0.35, s: 0.7 + (i % 5) * 0.12 })),
    [count],
  );
  const scale: [number, number, number] = theme === 'boy' ? [0.055, 0.2, 0.055] : theme === 'girl' ? [0.1, 0.16, 0.1] : [0.085, 0.19, 0.085];
  useFrame(({ clock }) => {
    const t = clock.elapsedTime * speed;
    seeds.forEach((p, i) => {
      const m = refs.current[i];
      if (!m) return;
      const a = p.a + t * 0.35 * p.s;
      m.position.set(Math.cos(a) * p.r, p.y + Math.sin(t * 1.3 + i) * 0.12, Math.sin(a) * p.r * 0.55 - 0.2);
      m.rotation.set(t * 0.8 * p.s, t * 1.4, theme === 'boy' ? 0.5 : 0);
    });
  });
  return (
    <>
      {seeds.map((_, i) => (
        <mesh key={i} ref={(el) => (refs.current[i] = el)} scale={scale} material={i % 2 ? mats.crystalAlt : mats.crystal}>
          {theme === 'girl' ? <icosahedronGeometry args={[1, 0]} /> : <octahedronGeometry args={[1, 0]} />}
        </mesh>
      ))}
    </>
  );
}

/** Energy / aurora particles: one Points draw call, positions updated in place. */
function Energy({ pal, count, speed, energy }: { pal: Palette; count: number; speed: number; energy: React.RefObject<number> }) {
  const pts = useRef<THREE.Points>(null);
  const { geo, seeds } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const a = new THREE.Color(pal.particles);
    const b = new THREE.Color(pal.gold);
    const s = Array.from({ length: count }, (_, i) => {
      const c = i % 4 === 0 ? b : a;
      col.set([c.r, c.g, c.b], i * 3);
      return { a: Math.random() * Math.PI * 2, r: 0.9 + Math.random() * 1.4, y: (Math.random() - 0.5) * 2.4, v: 0.3 + Math.random() * 0.7, ph: Math.random() * 6 };
    });
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return { geo: g, seeds: s };
  }, [count, pal]);
  const mat = useMemo(
    () => new THREE.PointsMaterial({ size: 0.075, map: glowTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }),
    [],
  );
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const e = energy.current ?? 0;
    const arr = geo.attributes.position.array as Float32Array;
    seeds.forEach((p, i) => {
      const a = p.a + t * p.v * 0.4 * speed * (1 + e * 2);
      const r = p.r * (1 + e * 0.15);
      arr[i * 3] = Math.cos(a) * r;
      arr[i * 3 + 1] = p.y + Math.sin(t * p.v + p.ph) * 0.2;
      arr[i * 3 + 2] = Math.sin(a) * r * 0.6 - 0.2;
    });
    geo.attributes.position.needsUpdate = true;
    mat.size = 0.07 + e * 0.05;
    mat.opacity = 0.75 + e * 0.25;
  });
  return <points ref={pts} geometry={geo} material={mat} />;
}

/**
 * Camera + studio lighting for a Tome view: white key light, theme-coloured rim lights, and a
 * tiny procedural environment (Lightformers → no HDR download) so the gold trim reads as metal.
 */
export function TomeRig({ theme, z = 5.4, y = 0 }: { theme: KidTheme; z?: number; y?: number }) {
  const pal = PALETTES[theme];
  return (
    <>
      <PerspectiveCamera makeDefault position={[0, y, z]} fov={38} />
      <ambientLight intensity={0.35} />
      <directionalLight position={[2.5, 4, 5]} intensity={1.1} />
      <directionalLight position={[-4, 1.5, -3]} intensity={2.2} color={pal.secondary} />
      <directionalLight position={[4, -1, -3]} intensity={1.6} color={pal.primary} />
      <Environment resolution={64} frames={1}>
        <Lightformer intensity={2.2} position={[0, 4, 3]} scale={[8, 2, 1]} />
        <Lightformer intensity={2} color={pal.secondary} position={[-5, 0, 1]} scale={[2, 8, 1]} />
        <Lightformer intensity={2} color={pal.primary} position={[5, 0, 1]} scale={[2, 8, 1]} />
        <Lightformer intensity={1.2} color={pal.gold} position={[0, -4, 2]} scale={[8, 1.5, 1]} />
      </Environment>
    </>
  );
}
