import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Sparkles } from '@react-three/drei';
import { terrainHeight } from '../world/terrain/heightmap';
import { getAimedDream } from './aim';
import { DREAM_COLORS, type Dream } from './types';

export const MARKER_STEM_HEIGHT = 1.4;

type Props = {
  dream: Dream;
};

// A dream marker is part of the flora — a tall wishing-stem with a brighter,
// pulsing, color-coded bloom. Selection is aim-based (see Dreams.tsx): when
// the player looks at the bloom from within reach it brightens and the HUD
// shows a prompt; clicking opens it.
export function DreamMarker({ dream }: Props) {
  const color = DREAM_COLORS[dream.kind];
  const y = useMemo(() => terrainHeight(dream.x, dream.z), [dream.x, dream.z]);

  const bloomRef = useRef<THREE.Mesh>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const glow = useRef(0); // 0 = idle, 1 = aimed at

  const bloomMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 3,
        toneMapped: false,
      }),
    [color],
  );

  const haloMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
        toneMapped: false,
      }),
    [color],
  );

  const stemMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#3f6a5d',
        roughness: 1,
      }),
    [],
  );

  // Tall vertical beam so the dream can be spotted from across the world.
  // Additive + cone-shaped (wide at the bloom, tapering as it rises) reads as
  // a soft shaft of light, like a distant lantern. The bloom post-process
  // catches it and makes it glow.
  const beaconMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    [color],
  );

  // Gentle breathing pulse, swelling brighter while aimed at.
  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime;
    const seed = dream.id.charCodeAt(0) * 0.13;
    const aimed = getAimedDream()?.id === dream.id;
    glow.current = THREE.MathUtils.lerp(
      glow.current,
      aimed ? 1 : 0,
      1 - Math.exp(-10 * delta),
    );
    const g = glow.current;

    const pulse = 0.92 + Math.sin(t * 1.6 + seed) * 0.08 + g * 0.3;
    if (bloomRef.current) bloomRef.current.scale.setScalar(pulse);
    if (haloRef.current) haloRef.current.scale.setScalar(pulse * 1.05);
    bloomMat.emissiveIntensity = 3 + g * 2.5;
    haloMat.opacity = 0.35 + g * 0.25;
  });

  const stemH = MARKER_STEM_HEIGHT;

  return (
    <group position={[dream.x, y, dream.z]}>
      {/* Stem */}
      <mesh material={stemMat} position={[0, stemH / 2, 0]}>
        <cylinderGeometry args={[0.05, 0.08, stemH, 6]} />
      </mesh>

      {/* Bloom orb */}
      <mesh ref={bloomRef} material={bloomMat} position={[0, stemH, 0]}>
        <sphereGeometry args={[0.26, 16, 14]} />
      </mesh>

      {/* Halo */}
      <mesh ref={haloRef} material={haloMat} position={[0, stemH, 0]}>
        <sphereGeometry args={[0.42, 16, 14]} />
      </mesh>

      {/* Light beacon — base at the bloom, tapering to a point ~13 units up */}
      <mesh material={beaconMat} position={[0, stemH + 6, 0]}>
        <coneGeometry args={[0.55, 12, 10, 1, true]} />
      </mesh>

      {/* Color-matched motes */}
      <Sparkles
        count={10}
        scale={[0.8, 1.6, 0.8]}
        position={[0, stemH + 0.5, 0]}
        size={3}
        speed={0.5}
        color={color}
        opacity={0.95}
      />

      {/* Small local light so the marker spills onto nearby grass */}
      <pointLight color={color} intensity={0.8} distance={4} decay={2} position={[0, stemH, 0]} />
    </group>
  );
}
