import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { DreamMarker, MARKER_STEM_HEIGHT } from './DreamMarker';
import { startDreamSync, useDreams } from './store';
import { setAimedDream } from './aim';
import { terrainHeight } from '../world/terrain/heightmap';
import type { Dream } from './types';

// Furthest a dream can be read from — walk closer if you spot one far away.
const REACH = 11;

const toBloom = new THREE.Vector3();
const forward = new THREE.Vector3();

export function Dreams() {
  const { dreams } = useDreams();

  useEffect(() => {
    startDreamSync();
  }, []);

  // Bloom-orb world positions, recomputed only when the dream list changes.
  const bloomPositions = useMemo(
    () =>
      dreams.map(
        (d) =>
          new THREE.Vector3(d.x, terrainHeight(d.x, d.z) + MARKER_STEM_HEIGHT, d.z),
      ),
    [dreams],
  );

  // Aim resolution: instead of relying on pointer raycasts (unreliable under
  // pointer lock, where the cursor position is frozen), test each bloom orb
  // against the ray from the camera through screen center. The closest orb
  // within reach whose perpendicular distance to the ray is small enough wins.
  useFrame(({ camera }) => {
    camera.getWorldDirection(forward);

    let best: Dream | null = null;
    let bestAlong = Infinity;

    for (let i = 0; i < dreams.length; i++) {
      toBloom.copy(bloomPositions[i]).sub(camera.position);
      const dist = toBloom.length();
      if (dist > REACH) continue;

      const along = toBloom.dot(forward);
      if (along < 0.4) continue; // behind or on top of the camera

      const perpSq = dist * dist - along * along;
      // Aim cone widens slightly with distance so far markers stay clickable.
      const tolerance = 0.45 + along * 0.05;
      if (perpSq > tolerance * tolerance) continue;

      if (along < bestAlong) {
        bestAlong = along;
        best = dreams[i];
      }
    }

    setAimedDream(best);
  });

  // Clear any stale aim when this tree unmounts.
  useEffect(() => () => setAimedDream(null), []);

  return (
    <group>
      {dreams.map((d) => (
        <DreamMarker key={d.id} dream={d} />
      ))}
    </group>
  );
}
