import { useSyncExternalStore } from 'react';

// Graphics quality preset. Persisted so a returning visitor keeps their choice.
// Same hand-rolled external-store pattern as dreams/store.ts — no new deps.
export type Quality = 'low' | 'medium' | 'high';

const STORAGE_KEY = 'mydreams.quality';

export type QualityProfile = {
  /** Blades of grass in the instanced field. */
  grassCount: number;
  /** Upper bound for the adaptive device-pixel-ratio. */
  maxDpr: number;
  /** Whether the key light casts real-time shadows. */
  shadows: boolean;
  /** Whether the anti-aliasing pass runs (bloom always stays — it IS the look). */
  smaa: boolean;
};

export const QUALITY_PROFILES: Record<Quality, QualityProfile> = {
  low: { grassCount: 9000, maxDpr: 1, shadows: false, smaa: false },
  medium: { grassCount: 24000, maxDpr: 1.5, shadows: true, smaa: true },
  high: { grassCount: 48000, maxDpr: 2, shadows: true, smaa: true },
};

function load(): Quality {
  const v = localStorage.getItem(STORAGE_KEY);
  return v === 'low' || v === 'medium' || v === 'high' ? v : 'high';
}

let quality: Quality = load();
const listeners = new Set<() => void>();

export function setQuality(q: Quality) {
  quality = q;
  localStorage.setItem(STORAGE_KEY, q);
  listeners.forEach((l) => l());
}

export function getQuality(): Quality {
  return quality;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useQuality(): Quality {
  return useSyncExternalStore(subscribe, getQuality, getQuality);
}

export function useQualityProfile(): QualityProfile {
  return QUALITY_PROFILES[useQuality()];
}
