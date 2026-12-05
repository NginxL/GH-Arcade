// Tiny WebAudio synth so games get retro sound effects without shipping audio files.
// The AudioContext is created lazily on first play, which happens after a user gesture.
// Volume and mute come from the arcade settings, so they carry across games and visits.

import { getSettings, updateSettings } from './settings';

let ctx: AudioContext | null = null;

/** Master volume multiplier, or 0 when muted. */
function master(): number {
  const s = getSettings();
  return s.muted ? 0 : Math.max(0, Math.min(1, s.volume));
}

/** The one node every sound goes through on its way out, carrying the master volume. */
let masterNode: GainNode | null = null;

/**
 * Where a sound connects: the master node, made once per AudioContext, with the volume setting
 * applied there rather than to every voice. A change of volume or a mute reaches it on the next sound.
 */
function output(ac: AudioContext): GainNode {
  if (!masterNode || masterNode.context !== ac) {
    masterNode = ac.createGain();
    masterNode.connect(ac.destination);
  }
  masterNode.gain.setValueAtTime(master(), ac.currentTime);
  return masterNode;
}

function audio(): AudioContext | null {
  if (master() <= 0) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

export interface ToneOptions {
  freq: number;
  /** Frequency to slide to over the duration. */
  toFreq?: number;
  duration?: number;
  type?: OscillatorType;
  volume?: number;
}

export function tone({ freq, toFreq, duration = 0.1, type = 'square', volume = 0.08 }: ToneOptions): void {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (toFreq) osc.frequency.exponentialRampToValueAtTime(toFreq, t + duration);
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(gain).connect(output(ac));
  osc.start(t);
  osc.stop(t + duration);
}

/** How much white noise is kept, in seconds. Every burst plays a stretch of it. */
const NOISE_SECONDS = 1;
let noiseBuffer: AudioBuffer | null = null;

/**
 * One buffer of white noise, made the first time it is needed. Games call noise() many times a
 * second (a thruster, a slide), so filling a fresh buffer per call was steady garbage.
 */
function whiteNoise(ac: AudioContext): AudioBuffer {
  if (!noiseBuffer || noiseBuffer.sampleRate !== ac.sampleRate) {
    noiseBuffer = ac.createBuffer(1, Math.ceil(ac.sampleRate * NOISE_SECONDS), ac.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return noiseBuffer;
}

/** Short burst of noise, for explosions and impacts. */
export function noise(duration = 0.2, volume = 0.1): void {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime;
  const src = ac.createBufferSource();
  src.buffer = whiteNoise(ac);
  // Looping from a random point: bursts do not all sound alike, and one longer than the buffer still plays in full.
  src.loop = true;
  const gain = ac.createGain();
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  src.connect(gain).connect(output(ac));
  src.start(t, Math.random() * NOISE_SECONDS);
  src.stop(t + duration);
}

/** The rising four-note run most games play for a win or a cleared level. */
export const SUCCESS_NOTES: readonly number[] = [523, 659, 784, 1047];

export interface NotesOptions {
  /** Milliseconds from one note to the next. */
  stepMs?: number;
  /** Milliseconds before the first note. */
  delayMs?: number;
  /** Seconds each note sounds. */
  duration?: number;
  type?: OscillatorType;
  volume?: number;
}

/** When each note of a jingle starts, in milliseconds from now: one every `stepMs`, after `delayMs`. */
export function noteTimes(count: number, stepMs: number, delayMs = 0): number[] {
  return Array.from({ length: Math.max(0, Math.trunc(count)) }, (_, i) => delayMs + i * stepMs);
}

/** The part of a Phaser scene playNotes needs: its clock, so a jingle pauses and ends with the scene. */
export interface NoteClock {
  time: { delayedCall(delayMs: number, callback: () => void): unknown };
}

/**
 * Plays a short jingle: the frequencies one after another on the scene's clock. Every game's
 * fanfare goes through here, so a change to how jingles sound is made once.
 */
export function playNotes(
  scene: NoteClock,
  freqs: readonly number[],
  { stepMs = 100, delayMs = 0, duration = 0.1, type = 'square', volume = 0.08 }: NotesOptions = {},
): void {
  noteTimes(freqs.length, stepMs, delayMs).forEach((at, i) =>
    scene.time.delayedCall(at, () => tone({ freq: freqs[i], duration, type, volume })),
  );
}

export function setMuted(value: boolean): void {
  updateSettings({ muted: value });
}

export function isMuted(): boolean {
  return getSettings().muted;
}
