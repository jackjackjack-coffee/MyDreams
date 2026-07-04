import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { terrainHeight } from './heightmap';
import { useQualityProfile } from '../../settings/quality';

// A field of tens of thousands of individual grass blades in a single draw
// call. Each blade is a tiny 3-segment strip; per-instance attributes place,
// rotate, scale and tint it, and the vertex shader bends the upper segments
// with layered wind. Tips fade to silver per the art brief.

const FIELD_RADIUS = 78;
const BLADE_HEIGHT_MIN = 0.28;
const BLADE_HEIGHT_MAX = 0.62;

// Lake footprint (see Lake.tsx: 26x20 plane at (-22, -38)) — no grass in water.
function inLake(x: number, z: number) {
  const dx = (x + 22) / 15;
  const dz = (z + 38) / 12;
  return dx * dx + dz * dz < 1;
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const vert = /* glsl */ `
  attribute vec3 aOffset;
  attribute float aScale;
  attribute float aRot;
  attribute float aPhase;
  attribute float aTint;

  uniform float uTime;

  varying float vHeight;   // 0 at root, 1 at tip
  varying float vTint;
  varying float vFog;
  uniform float uFogNear;
  uniform float uFogFar;

  void main() {
    vHeight = uv.y;
    vTint = aTint;

    vec3 p = position;
    // Taper: full width at the root, nearly a point at the tip.
    p.x *= 1.0 - uv.y * 0.88;

    // Per-blade yaw so the field doesn't shimmer with aligned quads.
    float c = cos(aRot);
    float s = sin(aRot);
    p = vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);

    p *= aScale;

    // Wind: a slow travelling gust envelope modulating a faster sway.
    // Bend grows quadratically toward the tip so roots stay planted.
    float gust = 0.5 + 0.5 * sin(uTime * 0.35 + aOffset.x * 0.055 + aOffset.z * 0.04);
    float sway = sin(uTime * 1.5 + aPhase + aOffset.x * 0.2 + aOffset.z * 0.15);
    float bend = sway * (0.05 + 0.11 * gust) * uv.y * uv.y;
    p.x += bend;
    p.z += bend * 0.55;

    vec3 world = p + aOffset;
    float dist = distance(world, cameraPosition);
    vFog = smoothstep(uFogNear, uFogFar, dist);

    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

const frag = /* glsl */ `
  varying float vHeight;
  varying float vTint;
  varying float vFog;

  uniform vec3 uBaseA;
  uniform vec3 uBaseB;
  uniform vec3 uTip;
  uniform vec3 uFogColor;

  void main() {
    // Blade body: per-blade tint between two sage-teal greens,
    // darker toward the root, silver kiss at the tip.
    vec3 body = mix(uBaseA, uBaseB, vTint);
    body *= 0.72 + 0.28 * vHeight;
    vec3 col = mix(body, uTip, smoothstep(0.55, 1.0, vHeight) * 0.75);

    col = mix(col, uFogColor, vFog);
    gl_FragColor = vec4(col, 1.0);
  }
`;

function buildGeometry(count: number): THREE.InstancedBufferGeometry {
  // Base blade: a narrow 3-segment strip, root at y=0.
  const base = new THREE.PlaneGeometry(0.055, 1, 1, 3);
  base.translate(0, 0.5, 0);

  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  geo.setAttribute('uv', base.getAttribute('uv'));

  const offsets = new Float32Array(count * 3);
  const scales = new Float32Array(count);
  const rots = new Float32Array(count);
  const phases = new Float32Array(count);
  const tints = new Float32Array(count);

  const rand = mulberry32(1337);
  let placed = 0;
  while (placed < count) {
    const angle = rand() * Math.PI * 2;
    const radius = Math.sqrt(rand()) * FIELD_RADIUS;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (inLake(x, z)) continue;

    offsets[placed * 3 + 0] = x;
    // Sink the root slightly so blades never float on terrain-mesh facets.
    offsets[placed * 3 + 1] = terrainHeight(x, z) - 0.03;
    offsets[placed * 3 + 2] = z;
    scales[placed] =
      BLADE_HEIGHT_MIN + rand() * (BLADE_HEIGHT_MAX - BLADE_HEIGHT_MIN);
    rots[placed] = rand() * Math.PI * 2;
    phases[placed] = rand() * Math.PI * 2;
    tints[placed] = rand();
    placed++;
  }

  geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3));
  geo.setAttribute('aScale', new THREE.InstancedBufferAttribute(scales, 1));
  geo.setAttribute('aRot', new THREE.InstancedBufferAttribute(rots, 1));
  geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
  geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tints, 1));
  geo.instanceCount = count;

  // Blades are spread across the whole field; skip per-frame culling math.
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), FIELD_RADIUS + 5);
  return geo;
}

const noRaycast = () => {};

export function Grass() {
  const { grassCount } = useQualityProfile();

  const geometry = useMemo(() => buildGeometry(grassCount), [grassCount]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: vert,
        fragmentShader: frag,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uBaseA: { value: new THREE.Color('#44705f') },
          uBaseB: { value: new THREE.Color('#6b9a88') },
          uTip: { value: new THREE.Color('#b9cfd8') },
          uFogColor: { value: new THREE.Color('#3a3358') },
          uFogNear: { value: 35 },
          uFogFar: { value: 220 },
        },
      }),
    [],
  );

  const meshRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    material.uniforms.uTime.value = clock.elapsedTime;
  });

  return (
    <mesh
      ref={meshRef}
      geometry={geometry}
      material={material}
      frustumCulled={false}
      raycast={noRaycast}
    />
  );
}
