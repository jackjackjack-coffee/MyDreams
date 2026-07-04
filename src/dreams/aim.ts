import { useSyncExternalStore } from 'react';
import type { Dream } from './types';

// Which dream marker the player is currently looking at (within reach).
// Written every frame from inside the Canvas (Dreams.tsx), read both by
// markers (to glow) and by the HUD outside the Canvas (crosshair + prompt).

let aimed: Dream | null = null;
const listeners = new Set<() => void>();

export function setAimedDream(d: Dream | null) {
  if (aimed?.id === d?.id) return;
  aimed = d;
  listeners.forEach((l) => l());
}

export function getAimedDream(): Dream | null {
  return aimed;
}

export function useAimedDream(): Dream | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getAimedDream,
    getAimedDream,
  );
}
