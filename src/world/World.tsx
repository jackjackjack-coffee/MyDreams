import { Environment } from '@react-three/drei';
import { Sky } from './sky/Sky';
import { SkyDome } from './sky/SkyDome';
import { Terrain } from './terrain/Terrain';
import { Grass } from './terrain/Grass';
import { Lake } from './terrain/Lake';
import { MotherTree } from './landmarks/MotherTree';
import { FloatingIslands } from './landmarks/FloatingIslands';
import { FarLight } from './landmarks/FarLight';
import { WishingFlowers } from './flora/WishingFlowers';
import { Mushrooms } from './flora/Mushrooms';
import { StandingStones } from './flora/StandingStones';
import { CrystalClusters } from './flora/CrystalClusters';
import { GroundSparkle } from './flora/GroundSparkle';
import { FloatingFireflies } from './flora/FloatingFireflies';
import { GroundFog } from './effects/GroundFog';
import { Dreams } from '../dreams/Dreams';
import { useQualityProfile } from '../settings/quality';

export function World() {
  const { shadows } = useQualityProfile();

  return (
    <>
      {/* Eternal-twilight atmosphere: deep blue-violet fog hides the world's edge. */}
      <fog attach="fog" args={['#3a3358', 35, 220]} />
      <color attach="background" args={['#2a2547']} />

      {/* Lighting tuned to twilight — cool ambient, warm soft key from the horizon. */}
      <ambientLight intensity={0.55} color="#8a7fb0" />
      <hemisphereLight args={['#cf8a8a', '#3a3358', 0.4]} />
      <directionalLight
        position={[-40, 30, -50]}
        intensity={0.9}
        color="#e8c279"
        castShadow={shadows}
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-60}
        shadow-camera-right={60}
        shadow-camera-top={60}
        shadow-camera-bottom={-60}
        shadow-bias={-0.0005}
      />

      {/*
        Image-based lighting — soft reflections and richer ambient colour for
        Standard/Physical materials (crystals, water, flower stems). Rendered
        procedurally from our own sky dome plus two glow blobs standing in for
        the moons, so nothing is fetched from a CDN: the old `preset="sunset"`
        HDR download crashed the whole app when its host was unreachable.
      */}
      <Environment resolution={64} frames={1} background={false}>
        <SkyDome />
        {/* Warm gold + cool silver highlights for speculars */}
        <mesh position={[-250, 90, -250]}>
          <sphereGeometry args={[70, 16, 16]} />
          <meshBasicMaterial color="#e8c279" />
        </mesh>
        <mesh position={[250, 70, -150]}>
          <sphereGeometry args={[55, 16, 16]} />
          <meshBasicMaterial color="#a8c5e0" />
        </mesh>
        {/* Dark ground so downward reflections aren't sky-bright */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -40, 0]}>
          <planeGeometry args={[2000, 2000]} />
          <meshBasicMaterial color="#2f2a48" />
        </mesh>
      </Environment>

      <Sky />

      <Terrain />
      <Grass />
      <Lake />

      <MotherTree />
      <FloatingIslands />
      <FarLight />

      <WishingFlowers />
      <Mushrooms />
      <StandingStones />
      <CrystalClusters />
      <GroundSparkle />
      <FloatingFireflies />
      <GroundFog />

      <Dreams />
    </>
  );
}
