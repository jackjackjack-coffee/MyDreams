import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

// Knee-high blue-tinted ground fog in low patches (per the art brief).
// Three big horizontal sheets at ankle/knee/waist height, each with drifting
// value-noise alpha thresholded into patches, softly feathered at the field
// edge. Viewed from standing eye height they read as slow mist pooling in
// the hollows.

const vert = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const frag = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform vec2 uDrift;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
  }
  float fbm(vec2 p) {
    float v = 0.0;
    v += 0.55 * noise(p);
    v += 0.28 * noise(p * 2.1 + 13.7);
    v += 0.17 * noise(p * 4.3 - 7.2);
    return v;
  }

  void main() {
    vec2 p = vUv * 9.0 + uDrift * uTime;
    float n = fbm(p);

    // Threshold into patches rather than a uniform sheet.
    // (Named "mist" because "patch" is a reserved word in GLSL.)
    float mist = smoothstep(0.46, 0.72, n);

    // Feather at the plane's edge so the sheet boundary never shows.
    vec2 fromCenter = vUv - 0.5;
    float edge = 1.0 - smoothstep(0.28, 0.5, length(fromCenter));

    // Fade with distance from the camera so fog near the player stays subtle.
    float dist = distance(vWorld, cameraPosition);
    float near = smoothstep(2.0, 10.0, dist);

    gl_FragColor = vec4(uColor, mist * edge * near * uOpacity);
  }
`;

function FogSheet({
  y,
  size,
  opacity,
  drift,
  seedOffset,
}: {
  y: number;
  size: number;
  opacity: number;
  drift: [number, number];
  seedOffset: number;
}) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: vert,
        fragmentShader: frag,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: seedOffset },
          uColor: { value: new THREE.Color('#8fa8c8') },
          uOpacity: { value: opacity },
          uDrift: { value: new THREE.Vector2(...drift) },
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useFrame(({ clock }) => {
    material.uniforms.uTime.value = clock.elapsedTime + seedOffset;
  });

  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, y, 0]}
      material={material}
      renderOrder={10}
    >
      <planeGeometry args={[size, size]} />
    </mesh>
  );
}

export function GroundFog() {
  return (
    <group>
      <FogSheet y={0.35} size={160} opacity={0.16} drift={[0.010, 0.006]} seedOffset={0} />
      <FogSheet y={0.7} size={150} opacity={0.11} drift={[-0.008, 0.011]} seedOffset={37} />
      <FogSheet y={1.15} size={140} opacity={0.06} drift={[0.006, -0.009]} seedOffset={91} />
    </group>
  );
}
