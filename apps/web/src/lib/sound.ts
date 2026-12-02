/**
 * Vegas sound engine: every sound is synthesised at runtime with the Web Audio API (no audio files, so no
 * licensing questions; design.md §10, §12). The AudioContext starts on the first user gesture, as browsers require.
 */
import { getPrefs } from "./prefs";

export type SoundName =
  | "deal"
  | "flip"
  | "check"
  | "chips"
  | "raise"
  | "allIn"
  | "fold"
  | "sweep"
  | "yourTurn"
  | "timerLow"
  | "win"
  | "reaction"
  | "ritPrompt"
  | "bounty"
  | "bombPot"
  | "jackpot";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;

/** Call once at startup: unlocks audio on the first tap or key press. */
export function installAudioUnlock(): void {
  const unlock = () => {
    ensureContext();
    void ctx?.resume();
  };
  window.addEventListener("pointerdown", unlock, { passive: true });
  window.addEventListener("keydown", unlock);
}

function ensureContext(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx = new Ctor();
  master = ctx.createGain();
  master.connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noise.getChannelData(0);
  // Deterministic pseudo-noise (xorshift) so every session sounds the same.
  let x = 0x9e3779b9;
  for (let i = 0; i < data.length; i++) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    data[i] = ((x >>> 0) / 0xffffffff) * 2 - 1;
  }
  return ctx;
}

// ---------------------------------------------------------------- building blocks

function env(g: GainNode, t: number, peak: number, attack: number, decay: number): void {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

function tone(t: number, freq: number, dur: number, peak: number, type: OscillatorType = "sine", glideTo?: number): void {
  const c = ctx!;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
  env(g, t, peak, 0.005, dur);
  o.connect(g).connect(master!);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function burst(t: number, dur: number, peak: number, filter: BiquadFilterType, freq: number, q = 1, freqTo?: number): void {
  const c = ctx!;
  const src = c.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = 0.9 + ((t * 1000) % 7) / 30;
  const f = c.createBiquadFilter();
  f.type = filter;
  f.frequency.setValueAtTime(freq, t);
  if (freqTo) f.frequency.exponentialRampToValueAtTime(freqTo, t + dur);
  f.Q.value = q;
  const g = c.createGain();
  env(g, t, peak, 0.003, dur);
  src.connect(f).connect(g).connect(master!);
  src.start(t, (t * 13) % 0.5);
  src.stop(t + dur + 0.05);
}

/** One ceramic-chip clack: a resonant noise tick with a faint ring. */
function clack(t: number, peak = 0.35): void {
  burst(t, 0.028, peak, "bandpass", 4200 + ((t * 9973) % 1800), 9);
  tone(t, 2600 + ((t * 7919) % 900), 0.04, peak * 0.12, "triangle");
}

// ---------------------------------------------------------------- sounds

const SOUNDS: Record<SoundName, (t: number) => void> = {
  deal: (t) => burst(t, 0.06, 0.18, "highpass", 2500, 0.7, 6000),
  flip: (t) => {
    burst(t, 0.018, 0.22, "bandpass", 2600, 2);
    burst(t + 0.035, 0.03, 0.16, "bandpass", 1900, 2);
  },
  check: (t) => {
    tone(t, 190, 0.07, 0.4, "sine", 95);
    tone(t + 0.11, 175, 0.07, 0.32, "sine", 90);
  },
  chips: (t) => [0, 0.045, 0.1].forEach((d, i) => clack(t + d, 0.32 - i * 0.05)),
  raise: (t) => {
    [0, 0.04, 0.085, 0.13, 0.17].forEach((d) => clack(t + d, 0.3));
    tone(t + 0.05, 440, 0.18, 0.08, "triangle", 660);
  },
  allIn: (t) => {
    for (let i = 0; i < 9; i++) clack(t + i * 0.035 + (i % 3) * 0.006, 0.28);
    tone(t, 98, 0.7, 0.18, "sawtooth", 196);
    burst(t + 0.05, 0.6, 0.06, "lowpass", 900, 0.5, 300);
  },
  fold: (t) => burst(t, 0.26, 0.12, "lowpass", 2200, 0.8, 380),
  sweep: (t) => {
    burst(t, 0.36, 0.1, "bandpass", 1500, 1.2, 5200);
    for (let i = 0; i < 6; i++) clack(t + 0.03 + i * 0.05, 0.16);
  },
  yourTurn: (t) => {
    tone(t, 880, 0.16, 0.22, "triangle");
    tone(t + 0.13, 1318.5, 0.22, 0.2, "triangle");
  },
  timerLow: (t) => tone(t, 1050, 0.035, 0.12, "square"),
  win: (t) => {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(t + i * 0.085, f, 0.22, 0.16, "triangle"));
    for (let i = 0; i < 5; i++) clack(t + 0.36 + i * 0.04, 0.2);
  },
  reaction: (t) => tone(t, 920, 0.08, 0.2, "sine", 300),
  ritPrompt: (t) => {
    tone(t, 659.25, 0.14, 0.18, "sine");
    tone(t + 0.14, 880, 0.2, 0.18, "sine");
    burst(t + 0.14, 0.25, 0.03, "highpass", 6000, 0.5);
  },
  bounty: (t) => fanfare(t, [392, 493.88, 587.33, 783.99]),
  bombPot: (t) => {
    tone(t, 82.4, 0.6, 0.35, "sine", 41.2);
    burst(t, 0.5, 0.25, "lowpass", 1200, 0.7, 120);
    fanfare(t + 0.25, [329.63, 415.3, 493.88, 659.25]);
  },
  jackpot: (t) => {
    fanfare(t, [523.25, 659.25, 783.99, 1046.5]);
    fanfare(t + 0.45, [587.33, 739.99, 880, 1174.66]);
    for (let i = 0; i < 14; i++) clack(t + 0.9 + i * 0.03, 0.22);
  },
};

function fanfare(t: number, notes: readonly number[]): void {
  notes.slice(0, 3).forEach((f) => tone(t, f, 0.35, 0.07, "sawtooth"));
  notes.forEach((f, i) => tone(t + 0.12 + i * 0.07, f * 2, 0.18, 0.12, "triangle"));
  burst(t, 0.5, 0.04, "highpass", 7000, 0.4);
}

/** Plays a sound now (or after delayMs), honouring the mute toggle and volume in personal settings. */
export function play(name: SoundName, delayMs = 0): void {
  const prefs = getPrefs();
  if (!prefs.sound || prefs.volume <= 0) return;
  const c = ensureContext();
  if (!c || !master || c.state !== "running") return;
  master.gain.value = prefs.volume * 0.9;
  SOUNDS[name](c.currentTime + Math.max(0, delayMs) / 1000 + 0.01);
}
