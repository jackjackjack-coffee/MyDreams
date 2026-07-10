import { useSyncExternalStore } from 'react';

// Fully procedural soundscape — every sound is synthesized in WebAudio at
// runtime, so the game ships zero audio files. Layers:
//   · pad    — airy Dsus2 chord (D3 A3 D4 E4 + a whisper of D5), each voice a
//              detuned pair breathing on its own slow LFO
//   · wind   — looped pink noise through a slowly wandering low-pass, gusting
//              on two incommensurate LFOs, drifting gently across the stereo
//              field
//   · chimes — sparse pentatonic bells with soft attacks, sometimes answering
//              themselves with a second note, panned around the head
// Everything runs through a generated convolution reverb (a decaying-noise
// impulse response — no audio files) and a safety compressor, which is most
// of the difference between "synth demo" and "place".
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
let chain: Chain | null = null;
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
    chain = createChain(ctx, master);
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
  if (!ambientStarted && chain) {
    ambientStarted = true;
    // Long fade-in so the world "wakes up" rather than clicking on.
    startPad(c, chain, 6);
    startWind(c, chain, 6);
    scheduleChime();
  }
}

// --- shared signal chain -----------------------------------------------------
//
// sources ──dry──► bus ──► compressor ──► out (master volume)
//     └────wet────► convolver ──► verb gain ──┘(into bus)
//
// The builders below take any BaseAudioContext so the same graph can be
// rendered on an OfflineAudioContext (used by the QA harness to check levels
// and export a listenable preview).

export type Chain = {
  /** Dry bus every source connects to. */
  input: GainNode;
  /** Reverb send — connect a per-source send gain here. */
  verb: GainNode;
};

function makeWhiteNoiseBuffer(c: BaseAudioContext, seconds = 2): AudioBuffer {
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

/**
 * Looped pink noise (Paul Kellet's filter). Pink's 1/f rolloff is what air
 * actually sounds like — white noise reads as hiss. The loop seam is
 * crossfaded so it doesn't click every few seconds.
 */
function makePinkNoiseBuffer(c: BaseAudioContext, seconds = 5): AudioBuffer {
  const len = Math.floor(c.sampleRate * seconds);
  const fade = Math.floor(c.sampleRate * 0.25);
  const raw = new Float32Array(len + fade);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < raw.length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
    b6 = white * 0.115926;
  }
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  data.set(raw.subarray(0, len));
  for (let i = 0; i < fade; i++) {
    const w = i / fade;
    data[i] = data[i] * w + raw[len + i] * (1 - w);
  }
  return buf;
}

/**
 * Impulse response for the convolver: stereo decaying noise whose tail gets
 * progressively darker (a real room absorbs highs first). Energy-normalized
 * so wet level is controlled purely by the verb gain.
 */
function makeImpulseResponse(c: BaseAudioContext, seconds = 3.4): AudioBuffer {
  const rate = c.sampleRate;
  const len = Math.floor(rate * seconds);
  const preDelay = Math.floor(rate * 0.02);
  const buf = c.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    let energy = 0;
    for (let i = preDelay; i < len; i++) {
      const t = (i - preDelay) / (len - preDelay);
      const a = 0.32 - 0.26 * t; // one-pole coefficient — tail darkens
      lp += a * (Math.random() * 2 - 1 - lp);
      d[i] = lp * Math.exp(-4.2 * t);
      energy += d[i] * d[i];
    }
    const k = 1 / Math.sqrt(energy);
    for (let i = 0; i < len; i++) d[i] *= k;
  }
  return buf;
}

export function createChain(c: BaseAudioContext, out: AudioNode): Chain {
  const bus = c.createGain();

  // Safety compressor: at normal levels it's transparent; it only steps in
  // when several bells stack on top of the bed.
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.knee.value = 10;
  comp.ratio.value = 5;
  comp.attack.value = 0.004;
  comp.release.value = 0.25;

  const verb = c.createGain();
  const convolver = c.createConvolver();
  convolver.buffer = makeImpulseResponse(c);
  const verbOut = c.createGain();
  verbOut.gain.value = 0.9;

  verb.connect(convolver);
  convolver.connect(verbOut);
  verbOut.connect(bus);
  bus.connect(comp);
  comp.connect(out);

  return { input: bus, verb };
}

// --- ambient bed -------------------------------------------------------------

/** Slow sine LFO wired to an AudioParam, offsetting around its base value. */
function breathe(c: BaseAudioContext, param: AudioParam, depth: number, hz: number) {
  const lfo = c.createOscillator();
  lfo.type = 'sine';
  lfo.frequency.value = hz;
  const amp = c.createGain();
  amp.gain.value = depth;
  lfo.connect(amp);
  amp.connect(param);
  lfo.start();
}

export function startPad(c: BaseAudioContext, chain: Chain, fadeIn = 6) {
  const bed = c.createGain();
  bed.gain.value = 0;
  bed.gain.setTargetAtTime(1, c.currentTime, fadeIn / 3);
  bed.connect(chain.input);
  const send = c.createGain();
  send.gain.value = 0.3;
  bed.connect(send);
  send.connect(chain.verb);

  // Dsus2, voiced from D3 up — high enough that nothing reads as "hum", open
  // enough (no third) that it's neither happy nor sad, just calm. Each voice
  // is a ±2.5-cent pair, so every interval shimmers very slowly.
  const voices: { freq: number; gain: number; lfoHz: number; type: OscillatorType }[] = [
    { freq: 146.83, gain: 0.024, lfoHz: 0.021, type: 'triangle' }, // D3 — warmth
    { freq: 220.0, gain: 0.019, lfoHz: 0.034, type: 'sine' }, // A3
    { freq: 293.66, gain: 0.012, lfoHz: 0.047, type: 'sine' }, // D4
    { freq: 329.63, gain: 0.009, lfoHz: 0.028, type: 'sine' }, // E4 — the sus2 color
    { freq: 587.33, gain: 0.0045, lfoHz: 0.016, type: 'sine' }, // D5 — air
  ];

  // One gentle low-pass mellows the single triangle voice; sines pass as-is.
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 520;
  lp.Q.value = 0.2;
  lp.connect(bed);

  voices.forEach((v) => {
    const voice = c.createGain();
    voice.gain.value = v.gain;
    [-2.5, 2.5].forEach((detune) => {
      const osc = c.createOscillator();
      osc.type = v.type;
      osc.frequency.value = v.freq;
      osc.detune.value = detune;
      osc.connect(voice);
      osc.start();
    });
    voice.connect(v.type === 'triangle' ? lp : bed);
    // Deep, slow swell — the pad should feel like breathing, not a held note.
    breathe(c, voice.gain, v.gain * 0.55, v.lfoHz);
  });
}

export function startWind(c: BaseAudioContext, chain: Chain, fadeIn = 6) {
  const noise = c.createBufferSource();
  noise.buffer = makePinkNoiseBuffer(c);
  noise.loop = true;

  // Wandering low-pass: soft distant air, never hissy, never static.
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 760;
  lp.Q.value = 0.4;
  breathe(c, lp.frequency, 260, 0.023);

  const wind = c.createGain();
  wind.gain.value = 0;
  wind.gain.setTargetAtTime(0.013, c.currentTime, fadeIn / 3);
  // Two incommensurate LFOs make the gusting irregular instead of metronomic.
  breathe(c, wind.gain, 0.006, 0.05);
  breathe(c, wind.gain, 0.004, 0.013);

  const pan = c.createStereoPanner();
  breathe(c, pan.pan, 0.35, 0.021);

  noise.connect(lp);
  lp.connect(wind);
  wind.connect(pan);
  pan.connect(chain.input);
  const send = c.createGain();
  send.gain.value = 0.2;
  pan.connect(send);
  send.connect(chain.verb);
  noise.start();
}

// --- bells ---------------------------------------------------------------------

// D-major pentatonic, D5–D6 — always consonant against the D drone.
export const CHIME_NOTES = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66];

export type BellOpts = {
  freq: number;
  gain: number;
  decay: number;
  when?: number;
  pan?: number;
  /** Reverb send level, 0–1. Bells live mostly in the reverb. */
  send?: number;
};

/**
 * A soft glass bell: sine fundamental + octave + one quiet inharmonic
 * partial, each with its own envelope. The 15 ms attack is what separates
 * "distant bell" from "alarm ping".
 */
export function bell(c: BaseAudioContext, chain: Chain, opts: BellOpts) {
  const { freq, gain, decay, pan = 0, send = 0.8 } = opts;
  const t0 = Math.max(opts.when ?? c.currentTime, c.currentTime);

  const mix = c.createGain();
  const panner = c.createStereoPanner();
  panner.pan.value = pan;
  mix.connect(panner);
  panner.connect(chain.input);
  const sendGain = c.createGain();
  sendGain.gain.value = send;
  panner.connect(sendGain);
  sendGain.connect(chain.verb);

  const partials = [
    { ratio: 1, gain, decay },
    { ratio: 2, gain: gain * 0.14, decay: decay * 0.55 },
    { ratio: 2.76, gain: gain * 0.05, decay: decay * 0.3 },
  ];
  partials.forEach((p) => {
    const env = c.createGain();
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(p.gain, t0 + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + p.decay);
    const osc = c.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq * p.ratio;
    osc.connect(env);
    env.connect(mix);
    osc.start(t0);
    osc.stop(t0 + p.decay + 0.1);
  });
}

function scheduleChime() {
  if (chimeTimer) clearTimeout(chimeTimer);
  chimeTimer = setTimeout(() => {
    const c = ctx;
    if (c && chain && c.state === 'running') {
      // Weight toward the lower, mellower notes.
      const idx = Math.floor(Math.pow(Math.random(), 1.5) * CHIME_NOTES.length);
      const pan = Math.random() * 1.4 - 0.7;
      bell(c, chain, {
        freq: CHIME_NOTES[idx],
        gain: 0.035,
        decay: 4 + Math.random() * 2,
        pan,
      });
      // Sometimes the bell answers itself from the other side.
      if (Math.random() < 0.4) {
        const j = Math.max(0, Math.min(CHIME_NOTES.length - 1, idx + (Math.random() < 0.5 ? -1 : 2)));
        bell(c, chain, {
          freq: CHIME_NOTES[j],
          gain: 0.028,
          decay: 4 + Math.random() * 2,
          when: c.currentTime + 0.4 + Math.random() * 0.35,
          pan: -pan * 0.7,
        });
      }
    }
    scheduleChime();
  }, 9000 + Math.random() * 11000);
}

// --- one-shots ---------------------------------------------------------------

let stepBuffer: AudioBuffer | null = null;

/** Soft grass footfall: a low muffled press plus a whisper of blade-brush. */
export function footstep() {
  const c = ctx;
  if (!c || !chain || c.state !== 'running') return;
  const now = c.currentTime;
  if (!stepBuffer) stepBuffer = makeWhiteNoiseBuffer(c, 0.12);

  const pan = c.createStereoPanner();
  pan.pan.value = Math.random() * 0.24 - 0.12;
  pan.connect(chain.input);

  const thud = c.createBufferSource();
  thud.buffer = stepBuffer;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 190 + Math.random() * 90;
  const thudEnv = c.createGain();
  thudEnv.gain.setValueAtTime(0.026 + Math.random() * 0.008, now);
  thudEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
  thud.connect(lp);
  lp.connect(thudEnv);
  thudEnv.connect(pan);
  thud.start(now);
  thud.stop(now + 0.1);

  const brush = c.createBufferSource();
  brush.buffer = stepBuffer;
  const hp = c.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 1800;
  const brushEnv = c.createGain();
  brushEnv.gain.setValueAtTime(0.005 + Math.random() * 0.003, now);
  brushEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
  brush.connect(hp);
  hp.connect(brushEnv);
  brushEnv.connect(pan);
  brush.start(now);
  brush.stop(now + 0.07);
}

/** Two-note ascending bell — a dream marker was opened. */
export function openDreamSound() {
  const c = ctx;
  if (!c || !chain || c.state !== 'running') return;
  const now = c.currentTime;
  bell(c, chain, { freq: 587.33, gain: 0.05, decay: 2.6, when: now, pan: -0.15 });
  bell(c, chain, { freq: 880.0, gain: 0.04, decay: 3.2, when: now + 0.18, pan: 0.15 });
}

/** Rising four-note shimmer — a dream was planted in the world. */
export function placeDreamSound() {
  const c = ctx;
  if (!c || !chain || c.state !== 'running') return;
  const now = c.currentTime;
  [
    { freq: 587.33, gain: 0.042 },
    { freq: 739.99, gain: 0.036 },
    { freq: 880.0, gain: 0.03 },
    { freq: 1174.66, gain: 0.022 },
  ].forEach((n, i) => {
    bell(c, chain!, { ...n, decay: 3, when: now + i * 0.15, pan: (i - 1.5) * 0.14 });
  });
}

/** Tiny tick for UI open/close. */
export function uiTick() {
  const c = ctx;
  if (!c || !chain || c.state !== 'running') return;
  bell(c, chain, { freq: 987.77, gain: 0.014, decay: 0.35, send: 0.4 });
}
