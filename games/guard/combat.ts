import {
  BLAST_GROW_SECONDS,
  BLAST_HOLD_SECONDS,
  BLAST_SHRINK_SECONDS,
  CHARGE_BONUS,
  DOME_BONUS,
  MAX_CHAIN,
  REBUILD_EVERY,
  RETICLE_ACCEL_SECONDS,
  RETICLE_BOUNDS,
  RETICLE_SPEED_MAX,
  RETICLE_SPEED_MIN,
  THREAT_POINTS,
  type ThreatKind,
} from './config';
import { type Point, targetPoint } from './field';

/** The rules of shooting: blasts, hits, chains, scoring and flight. No Phaser here. */

/** How long a blast lasts from first spark to nothing. */
export const BLAST_SECONDS = BLAST_GROW_SECONDS + BLAST_HOLD_SECONDS + BLAST_SHRINK_SECONDS;

/**
 * The radius of a blast `age` seconds after it went off: it swells quickly (easing out) to
 * `maxRadius`, holds, then shrinks away. Zero before it starts and once it is over.
 */
export function blastRadius(age: number, maxRadius: number): number {
  if (age <= 0 || age >= BLAST_SECONDS) return 0;
  if (age < BLAST_GROW_SECONDS) {
    const t = age / BLAST_GROW_SECONDS;
    return maxRadius * (1 - (1 - t) * (1 - t));
  }
  if (age <= BLAST_GROW_SECONDS + BLAST_HOLD_SECONDS) return maxRadius;
  return maxRadius * (1 - (age - BLAST_GROW_SECONDS - BLAST_HOLD_SECONDS) / BLAST_SHRINK_SECONDS);
}

export function blastOver(age: number): boolean {
  return age >= BLAST_SECONDS;
}

/** True when a blast of the given radius at (bx, by) touches a threat of radius `r` at (x, y). A blast of no size hits nothing. */
export function inBlast(bx: number, by: number, radius: number, x: number, y: number, r: number): boolean {
  if (radius <= 0) return false;
  const dx = x - bx;
  const dy = y - by;
  const reach = radius + r;
  return dx * dx + dy * dy <= reach * reach;
}

/**
 * The score multiplier of a blast by its place in a chain: the cannon's own blast is level 1, the
 * blast of a threat it destroys is level 2, and so on up to MAX_CHAIN.
 */
export function chainMultiplier(level: number): number {
  return Math.max(1, Math.min(MAX_CHAIN, Math.floor(level)));
}

/** Points for a threat destroyed by a blast of the given chain level. */
export function killPoints(kind: ThreatKind, level: number): number {
  return THREAT_POINTS[kind] * chainMultiplier(level);
}

export interface WaveBonus {
  domes: number;
  charge: number;
  total: number;
}

/** The wave-clear tally: so much per standing dome, and so much per point of charge left unspent. */
export function waveBonus(domesStanding: number, chargeLeft: number): WaveBonus {
  const domes = Math.max(0, domesStanding) * DOME_BONUS;
  const charge = Math.max(0, Math.floor(chargeLeft)) * CHARGE_BONUS;
  return { domes, charge, total: domes + charge };
}

/** How many spare domes a score change earns: one for every multiple of REBUILD_EVERY it passes. */
export function sparesEarned(before: number, after: number): number {
  return Math.max(0, Math.floor(after / REBUILD_EVERY) - Math.floor(before / REBUILD_EVERY));
}

/** Seconds a shot takes from `from` to `to` at `speed` pixels per second. */
export function travelTime(from: Point, to: Point, speed: number): number {
  return Math.hypot(to.x - from.x, to.y - from.y) / speed;
}

/** Where a shot is `elapsed` seconds into a flight of `duration` seconds: it flies straight and stops at `to`. */
export function shotPosition(from: Point, to: Point, elapsed: number, duration: number): Point {
  const t = duration <= 0 ? 1 : Math.max(0, Math.min(1, elapsed / duration));
  return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
}

/** The velocity that carries something from `from` straight toward `to` at `speed`. Straight down if they coincide. */
export function velocityToward(from: Point, to: Point, speed: number): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const d = Math.hypot(dx, dy);
  if (d === 0) return { x: 0, y: speed };
  return { x: (dx / d) * speed, y: (dy / d) * speed };
}

export interface Fragment {
  target: number;
  vx: number;
  vy: number;
}

/** A splitter forking at `at`: one meteor for each target, each flying straight for it at `speed`. */
export function forkSplitter(at: Point, targets: readonly number[], speed: number): Fragment[] {
  return targets.map((target) => {
    const v = velocityToward(at, targetPoint(target), speed);
    return { target, vx: v.x, vy: v.y };
  });
}

/** A point pulled inside the box the reticle may aim in. */
export function clampAim(x: number, y: number): Point {
  return {
    x: Math.max(RETICLE_BOUNDS.left, Math.min(RETICLE_BOUNDS.right, x)),
    y: Math.max(RETICLE_BOUNDS.top, Math.min(RETICLE_BOUNDS.bottom, y)),
  };
}

/** Reticle speed under keys or a stick after the direction has been held for `heldSeconds`. */
export function reticleSpeed(heldSeconds: number): number {
  const t = Math.max(0, Math.min(1, heldSeconds / RETICLE_ACCEL_SECONDS));
  return RETICLE_SPEED_MIN + (RETICLE_SPEED_MAX - RETICLE_SPEED_MIN) * t;
}
