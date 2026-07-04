import { useEffect, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { KeyboardControls, PointerLockControls, PerformanceMonitor } from '@react-three/drei';
import { Physics } from '@react-three/rapier';
import { World } from './world/World';
import { Player } from './world/Player';
import { Postprocess } from './world/effects/Postprocess';
import { Settings } from './ui/Settings';
import { TitleScreen } from './ui/TitleScreen';
import { Hud } from './ui/Hud';
import { DreamForm } from './dreams/DreamForm';
import { DreamPopup } from './dreams/DreamPopup';
import { getAimedDream } from './dreams/aim';
import { useQualityProfile } from './settings/quality';
import { unlock as unlockAudio, openDreamSound } from './audio/engine';
import type { Dream } from './dreams/types';

const KEYS = [
  { name: 'forward', keys: ['ArrowUp', 'KeyW'] },
  { name: 'backward', keys: ['ArrowDown', 'KeyS'] },
  { name: 'left', keys: ['ArrowLeft', 'KeyA'] },
  { name: 'right', keys: ['ArrowRight', 'KeyD'] },
  { name: 'jump', keys: ['Space'] },
  { name: 'sprint', keys: ['ShiftLeft', 'ShiftRight'] },
];

const SENSITIVITY_KEY = 'mydreams.mouseSensitivity';

function loadSensitivity(): number {
  const v = parseFloat(localStorage.getItem(SENSITIVITY_KEY) ?? '1');
  return Number.isFinite(v) && v > 0 ? v : 1;
}

export default function App() {
  const [entered, setEntered] = useState(false);
  // Black veil that fades out right after entering — covers the first seconds
  // of shader warm-up (which can flash oddly on slow GPUs) with a clean,
  // intentional-looking fade-in.
  const [veil, setVeil] = useState(true);
  const [locked, setLocked] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sensitivity, setSensitivity] = useState(loadSensitivity);
  const [formOpen, setFormOpen] = useState(false);
  const [selected, setSelected] = useState<Dream | null>(null);

  const { maxDpr } = useQualityProfile();

  // Adaptive resolution: start at the device's native ratio (capped by the
  // quality preset) and let the PerformanceMonitor walk it down on weak
  // machines / back up when there's headroom.
  const [dpr, setDpr] = useState(() => Math.min(window.devicePixelRatio, maxDpr));
  useEffect(() => {
    setDpr(Math.min(window.devicePixelRatio, maxDpr));
  }, [maxDpr]);

  useEffect(() => {
    localStorage.setItem(SENSITIVITY_KEY, String(sensitivity));
  }, [sensitivity]);

  // Press E to leave a dream. Only while locked (in-game), and only when no
  // other modal is already open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyE') return;
      if (!locked) return;
      if (formOpen || selected) return;
      e.preventDefault();
      document.exitPointerLock();
      setLocked(false);
      setFormOpen(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [locked, formOpen, selected]);

  const modalOpen = formOpen || selected !== null;

  // Clicking while locked opens the dream the crosshair is resting on.
  // (Pointer-lock freezes the cursor position, so r3f's pointer raycasting
  // can't be trusted here — the aim store is fed from the camera ray instead.)
  useEffect(() => {
    const onMouseDown = () => {
      if (!locked || modalOpen) return;
      const aimed = getAimedDream();
      if (!aimed) return;
      openDreamSound();
      document.exitPointerLock();
      setLocked(false);
      setSelected(aimed);
    };
    window.addEventListener('mousedown', onMouseDown);
    return () => window.removeEventListener('mousedown', onMouseDown);
  }, [locked, modalOpen]);

  // Belt-and-braces: whenever a modal is open, make sure pointer lock is
  // actually released so the cursor is visible. exitPointerLock() is a no-op
  // if already unlocked, so this is safe.
  useEffect(() => {
    if (modalOpen) document.exitPointerLock();
  }, [modalOpen]);

  return (
    <div
      className="relative h-full w-full"
      style={{ cursor: modalOpen ? 'auto' : undefined }}
    >
      <KeyboardControls map={KEYS}>
        <Canvas
          shadows
          dpr={dpr}
          camera={{ position: [0, 1.7, 6], fov: 70 }}
          gl={{ antialias: false, powerPreference: 'high-performance' }}
        >
          <PerformanceMonitor
            onDecline={() => setDpr((d) => Math.max(0.75, Math.round(d * 0.8 * 100) / 100))}
            onIncline={() => setDpr((d) => Math.min(maxDpr, Math.round(d * 1.15 * 100) / 100))}
          />
          <Physics gravity={[0, -20, 0]}>
            <World />
            <Player />
          </Physics>
          {/*
            Only mount the look-controls when the player is in the world and no
            modal is open. While the dream form or popup is up, the controls are
            fully unmounted, so there is no listener left to re-grab the pointer
            or keep rotating the camera.
          */}
          {entered && !modalOpen && (
            <PointerLockControls
              pointerSpeed={sensitivity}
              onLock={() => {
                unlockAudio();
                setLocked(true);
              }}
              onUnlock={() => setLocked(false)}
            />
          )}
          <Postprocess />
        </Canvas>
      </KeyboardControls>

      <Hud locked={locked} />

      {!locked && (
        <div className="pointer-events-none absolute left-1/2 top-6 -translate-x-1/2 text-center">
          <h1
            className="text-2xl font-light italic tracking-wider text-white/90 drop-shadow"
            style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
          >
            MyDreams
          </h1>
          <p className="text-xs text-white/60">
            a place to leave a wish for a stranger
          </p>
        </div>
      )}

      <Settings
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        sensitivity={sensitivity}
        onSensitivityChange={setSensitivity}
        locked={locked}
      />

      <DreamForm open={formOpen} onClose={() => setFormOpen(false)} />
      <DreamPopup dream={selected} onClose={() => setSelected(null)} />

      {entered && !locked && !modalOpen && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/30 backdrop-blur-sm">
          <div className="modal-pop rounded-lg bg-black/60 px-6 py-4 text-center text-white/90 ring-1 ring-white/10">
            <p className="text-sm font-medium">Click to enter the garden</p>
            <p className="mt-1 text-xs text-white/60">
              WASD to walk · mouse to look · Shift to run · Space to jump · E to
              leave a dream · Esc to release
            </p>
          </div>
        </div>
      )}

      {entered && veil && (
        <div
          className="veil-fade pointer-events-none absolute inset-0 z-30 bg-black"
          onAnimationEnd={() => setVeil(false)}
        />
      )}

      {!entered && <TitleScreen onEnter={() => setEntered(true)} />}
    </div>
  );
}
