import {
  BASE_SPEED,
  CARRIER_DROPS,
  CARRIER_FIRST_WAVE,
  CARRIER_PAIR_WAVE,
  CARRIER_Y,
  DART_FIRST_WAVE,
  DART_SPEED_FACTOR,
  DOME_COUNT,
  FORK_COUNT,
  FORK_Y,
  MAX_DARTS,
  MAX_METEORS,
  MAX_SPEED,
  MAX_SPLITTERS,
  MAX_WAVE_SECONDS,
  METEORS_BASE,
  METEORS_PER_WAVE,
  SPAWN_MARGIN,
  SPEED_JITTER,
  SPEED_PER_WAVE,
  SPLITTER_FIRST_WAVE,
  type ThreatKind,
  TOWER_CHANCE,
  TOWER_TARGET,
  WAVE_LEAD_SECONDS,
  WAVE_SECONDS_BASE,
  WAVE_SECONDS_PER_WAVE,
  WIDTH,
} from './config';
import type { Rng } from '../../shared/rng';

/** Wave schedules: what arrives, when, from where and aimed at what. Rolled up front from one seeded generator. No Phaser here. */

/** A meteor a carrier lets go as it passes `x`. */
export interface Drop {
  x: number;
  target: number;
}

/** One scheduled arrival. Fields a kind does not use are left at their empty values. */
export interface Spawn {
  /** Seconds into the wave. */
  at: number;
  kind: ThreatKind;
  /** Where it enters along the top edge. Unused by carriers, which enter from a side. */
  x: number;
  /** A dome index, or TOWER_TARGET. A carrier carries its first drop's target. */
  target: number;
  /** Speed in pixels per second: its own for a falling threat, its drops' for a carrier. */
  speed: number;
  /** Splitters: the height it forks at, and what each fragment then heads for. */
  forkY: number;
  forkTargets: number[];
  /** Carriers: the side it flies toward (1 right, -1 left), its height, and its drops in the order it reaches them. */
  dir: 1 | -1;
  y: number;
  drops: Drop[];
}

export type WaveCounts = Record<ThreatKind, number>;

/** How many of each kind a wave sends. Later kinds join in turn, and no count ever falls from one wave to the next. */
export function waveCounts(wave: number): WaveCounts {
  const w = Math.max(1, Math.floor(wave));
  return {
    meteor: Math.min(MAX_METEORS, METEORS_BASE + METEORS_PER_WAVE * (w - 1)),
    splitter: w < SPLITTER_FIRST_WAVE ? 0 : Math.min(MAX_SPLITTERS, w - SPLITTER_FIRST_WAVE + 1),
    dart: w < DART_FIRST_WAVE ? 0 : Math.min(MAX_DARTS, w - DART_FIRST_WAVE + 1),
    carrier: w < CARRIER_FIRST_WAVE ? 0 : w < CARRIER_PAIR_WAVE ? 1 : 2,
  };
}

/** A meteor's fall speed in a wave, before its own small variation. */
export function waveSpeed(wave: number): number {
  return Math.min(MAX_SPEED, BASE_SPEED + SPEED_PER_WAVE * (Math.max(1, Math.floor(wave)) - 1));
}

/** Seconds over which a wave's threats arrive. */
export function waveSeconds(wave: number): number {
  return Math.min(MAX_WAVE_SECONDS, WAVE_SECONDS_BASE + WAVE_SECONDS_PER_WAVE * (Math.max(1, Math.floor(wave)) - 1));
}

function between(rng: Rng, min: number, max: number): number {
  return min + rng.next() * (max - min);
}

function pickTarget(rng: Rng): number {
  return rng.next() < TOWER_CHANCE ? TOWER_TARGET : rng.between(0, DOME_COUNT - 1);
}

function jitter(rng: Rng, speed: number): number {
  return speed * between(rng, 1 - SPEED_JITTER, 1 + SPEED_JITTER);
}

function falling(kind: ThreatKind, at: number, rng: Rng, speed: number): Spawn {
  return { at, kind, x: between(rng, SPAWN_MARGIN, WIDTH - SPAWN_MARGIN), target: pickTarget(rng), speed, forkY: 0, forkTargets: [], dir: 1, y: 0, drops: [] };
}

/**
 * The schedule of one wave, in arrival order. Everything random comes from `rng`, so the same
 * generator state always gives the same wave: that is what makes a Daily run the same for everyone.
 */
export function generateWave(wave: number, rng: Rng): Spawn[] {
  const counts = waveCounts(wave);
  const speed = waveSpeed(wave);
  const seconds = waveSeconds(wave);
  const spawns: Spawn[] = [];
  /** A moment in the part of the wave from `from` to `to`, as fractions of its length. */
  const moment = (from: number, to: number) => WAVE_LEAD_SECONDS + between(rng, from, to) * seconds;

  for (let i = 0; i < counts.meteor; i++) spawns.push(falling('meteor', moment(0, 1), rng, jitter(rng, speed)));

  // Splitters keep clear of the last stretch, so their fragments do not drag the wave out.
  for (let i = 0; i < counts.splitter; i++) {
    const s = falling('splitter', moment(0.05, 0.85), rng, jitter(rng, speed));
    s.forkY = between(rng, FORK_Y[0], FORK_Y[1]);
    const all = Array.from({ length: DOME_COUNT + 1 }, (_, t) => t);
    s.forkTargets = rng.shuffle(all).slice(0, rng.between(FORK_COUNT[0], FORK_COUNT[1]));
    spawns.push(s);
  }

  // Darts hold off until the wave is under way: they are the ones that punish a drained meter.
  for (let i = 0; i < counts.dart; i++) spawns.push(falling('dart', moment(0.2, 1), rng, jitter(rng, speed * DART_SPEED_FACTOR)));

  for (let i = 0; i < counts.carrier; i++) {
    const dir = rng.next() < 0.5 ? 1 : -1;
    const xs = Array.from({ length: rng.between(CARRIER_DROPS[0], CARRIER_DROPS[1]) }, () => between(rng, 80, WIDTH - 80));
    // In the order the carrier passes over them.
    xs.sort((a, b) => (a - b) * dir);
    const drops = xs.map((x) => ({ x, target: pickTarget(rng) }));
    spawns.push({
      at: moment(0.1, 0.6),
      kind: 'carrier',
      x: 0,
      target: drops[0].target,
      speed,
      forkY: 0,
      forkTargets: [],
      dir,
      y: between(rng, CARRIER_Y[0], CARRIER_Y[1]),
      drops,
    });
  }

  return spawns.sort((a, b) => a.at - b.at);
}

/** Every threat a schedule puts in the sky, counting a splitter's fragments and a carrier's drops. */
export function threatTotal(spawns: readonly Spawn[]): number {
  let n = 0;
  for (const s of spawns) n += 1 + s.forkTargets.length + s.drops.length;
  return n;
}
