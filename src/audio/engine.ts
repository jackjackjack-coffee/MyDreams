import { useSyncExternalStore } from 'react';

// Fully procedural soundscape — every sound is synthesized in WebAudio at
// runtime, so the game ships zero audio files. Layers:
//   · pad    — slow-breathing detuned drone chord (D minor-ish, warm + hollow)
//   · wind   — band-passed noise with a slow gust LFO
//   · chimes — sparse random pentatonic bells, panned around the head
// Plus one-shots: footsteps, opening a dream, planting a dream, UI ticks.
//
// The AudioContext can only start after a user gesture; `unlock()` is called
// from the title-screen Begin button and on pointer-lock.

const VOLUME_KEY = 'mydreams.volume';
const MUTED_KEY = 'mydreams.muted';

type AudioSettings = { volume: number; muted: boolean };

function loadSettings(): AudioSettings {
  const v = parseFloat(localStorage.getItem(VOLUME_KEY) ?? '0.6');
  return {
    volume: Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.6,
    muted: localStorage.getItem(MUTED_KEY) === '1',
  };
}

let settings = loadSettings();
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((l) => l());
}

export function useAudioSettings(): AudioSettings {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => settings,
    () => settings,
  );
}

// ---------------------------------------------------------------------------

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let ambientStarted = false;
let chimeTimer: ReturnType<typeof setTimeout> | null = null;

function targetGain() {
  return settings.muted ? 0 : settings.volume * settings.volume; // perceptual-ish curve
}

function ensureContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = targetGain();
    master.connect(ctx.destination);
  }
  return ctx;
}

export function setVolume(volume: number) {
  settings = { ...settings, volume };
  localStorage.setItem(VOLUME_KEY, String(volume));
  if (ctx && master) master.gain.setTargetAtTime(targetGain(), ctx.currentTime, 0.05);
  notify();
}

export function setMuted(muted: boolean) {
  settings = { ...settings, muted };
  localStorage.setItem(MUTED_KEY, muted ? '1' : '0');
  if (ctx && master) master.gain.setTargetAtTime(targetGain(), ctx.currentTime, 0.05);
  notify();
}

/** Resume the context after a user gesture and start the ambient bed once. */
export function unlock() {
  const c = ensureContext();
  if (!c) return;
  if (c.state === 'suspended') void c.resume();
  startAmbient();
}

// --- ambient bed -----------------------------------------------------------

function makeNoiseBuffer(c: AudioContext, seconds = 2): AudioBuffer {
  const buf = c.createBuffer(1, c.sampleRate * seconds, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

function startAmbient() {
  const c = ensureContext();
  if (!c || !master || ambientStarted) return;
  ambientStarted = true;

  const bed = c.createGain();
  bed.gain.value = 0;
  bed.connect(master);
  // Long fade-in so the world "wakes up" rather than clicking on.
  bed.gain.setTargetAtTime(1, c.currentTime, 4);

  // Drone chord: D2 A2 D3 F3 — each voice a detuned triangle pair through a
  // low-pass, with its own very slow amplitude LFO so the pad breathes.
  const chord = [73.42, 110.0, 146.83, 174.61];
  chord.forEach((freq, i) => {
    const voice = c.createGain();
    voice.gain.value = 0.028 - i * 0.004;

    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520;
    lp.Q.value = 0.3;

    [-3.5, 3.5].forEach((detune) => {
      const osc = c.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      osc.detune.value = detune;
      osc.connect(lp);
      osc.start();
    });
    lp.connect(voice);
    voice.connect(bed);

    const lfo = c.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.02 + i * 0.013;
    const lfoAmp = c.createGain();
    lfoAmp.gain.value = voice.gain.value * 0.45;
    lfo.connect(lfoAmp);
    lfoAmp.connect(voice.gain);
    lfo.start();
  });

  // Wind: looped noise through a wandering band-pass, gusting slowly.
  const noise = c.createBufferSource();
  noise.buffer = makeNoiseBuffer(c, 3);
  noise.loop = true;

  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 380;
  bp.Q.value = 0.6;

  const windGain = c.createGain();
  windGain.gain.value = 0.016;

  const gust = c.createOscillator();
  gust.type = 'sine';
  gust.frequency.value = 0.06;
  const gustAmp = c.createGain();
  gustAmp.gain.value = 0.010;
  gust.connect(gustAmp);
  gustAmp.connect(windGain.gain);

  const wander = c.createOscillator();
  wander.type = 'sine';
  wander.frequency.value = 0.043;
  const wanderAmp = c.createGain();
  wanderAmp.gain.value = 140;
  wander.connect(wanderAmp);
  wanderAmp.connect(bp.frequency);

  noise.connect(bp);
  bp.connect(windGain);
  windGain.connect(bed);
  noise.start();
  gust.start();
  wander.start();

  scheduleChime();
}

// D-major pentatonic, two octaves — always consonant against the D drone.
const CHIME_NOTES = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66];

function bell(c: AudioContext, out: AudioNode, freq: number, gain: number, decay: number) {
  const now = c.currentTime;
  const env = c.createGain();
  env.gain.setValueAtTime(gain, now);
  env.gain.exponentialRampToValueAtTime(0.0001, now + decay);

  const osc = c.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = freq;

  // A quiet inharmonic partial gives it a glassy, bell-like edge.
  const partial = c.createOscillator();
  partial.type = 'sine';
  partial.frequency.value = freq * 2.76;
  const pGain = c.createGain();
  pGain.gain.setValueAtTime(gain * 0.18, now);
  pGain.gain.exponentialRampToValueAtTime(0.0001, now + decay * 0.4);

  osc.connect(env);
  partial.connect(pGain);
  pGain.connect(env);
  env.connect(out);
  osc.start(now);
  partial.start(now);
  osc.stop(now + decay + 0.1);
  partial.stop(now + decay + 0.1);
}

function scheduleChime() {
  if (chimeTimer) clearTimeout(chimeTimer);
  chimeTimer = setTimeout(() => {
    const c = ctx;
    if (c && master && c.state === 'running') {
      const pan = c.createStereoPanner();
      pan.pan.value = Math.random() * 1.6 - 0.8;
      pan.connect(master);
      const note = CHIME_NOTES[Math.floor(Math.random() * CHIME_NOTES.length)];
      bell(c, pan, note, 0.05, 3.5 + Math.random() * 2);
    }
    scheduleChime();
  }, 7000 + Math.random() * 11000);
}

// --- one-shots ---------------------------------------------------------------

/** Soft filtered-noise thump; alternates subtly, pitch-jittered. */
export function footstep() {
  const c = ctx;
  if (!c || !master || c.state !== 'running') return;
  const now = c.currentTime;

  const src = c.createBufferSource();
  src.buffer = makeNoiseBuffer(c, 0.1);

  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 240 + Math.random() * 120;

  const env = c.createGain();
  env.gain.setValueAtTime(0.05 + Math.random() * 0.015, now);
  env.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

  src.connect(lp);
  lp.connect(env);
  env.connect(master);
  src.start(now);
  src.stop(now + 0.12);
}

/** Two-note ascending bell — a dream marker was opened. */
export function openDreamSound() {
  const c = ctx;
  if (!c || !master || c.state !== 'running') return;
  bell(c, master, 587.33, 0.07, 2.2);
  setTimeout(() => {
    if (ctx && master) bell(ctx, master, 880.0, 0.06, 2.6);
  }, 130);
}

/** Rising three-note shimmer — a dream was planted in the world. */
export function placeDreamSound() {
  const c = ctx;
  if (!c || !master || c.state !== 'running') return;
  [587.33, 739.99, 1174.66].forEach((f, i) => {
    setTimeout(() => {
      if (ctx && master) bell(ctx, master, f, 0.06, 2.8);
    }, i * 160);
  });
}

/** Tiny tick for UI open/close. */
export function uiTick() {
  const c = ctx;
  if (!c || !master || c.state !== 'running') return;
  bell(c, master, 1174.66, 0.02, 0.5);
}
