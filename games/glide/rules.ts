import { gateTop, type Obstacle, type Orb, speedAtDistance } from './cave';
import {
  GLIDER_RADIUS,
  GRAVITY,
  HOVER_DISTANCE,
  MAX_MULTIPLIER,
  MAX_VY,
  ORB_MISS_BEHIND,
  ORB_POINTS,
  ORB_REACH,
  ORBS_PER_STEP,
  PLAYER_X,
  PX_PER_METRE,
  SEGMENT,
  THRUST,
  WIDTH,
} from './config';

/**
 * Pure Neon Glide rules: how the glider moves, what counts as a crash, orb pickup and the score.
 * No Phaser here, so the rules can be tested; the scene owns input, drawing and sound.
 */

// ---------------------------------------------------------------- flight

export interface Glider {
  y: number;
  /** Vertical speed in pixels per second; down is positive. */
  vy: number;
}

/** Moves the glider through `dt` seconds: holding thrust pushes it up, letting go lets it sink. */
export function stepGlider(g: Glider, thrusting: boolean, dt: number): void {
  const accel = GRAVITY - (thrusting ? THRUST : 0);
  g.vy = Math.max(-MAX_VY, Math.min(MAX_VY, g.vy + accel * dt));
  g.y += g.vy * dt;
}

// ---------------------------------------------------------------- collisions

/** Anything that can say how high the ceiling and floor are at a world x (the Cave does). */
export interface Tunnel {
  ceilingAt(x: number): number;
  floorAt(x: number): number;
}

/** True when a circle touches the ceiling or the floor. Checked under its middle and both sides, so slopes count. */
export function hitsTunnel(tunnel: Tunnel, x: number, y: number, r: number): boolean {
  const top = y - r;
  const bottom = y + r;
  return (
    top <= tunnel.ceilingAt(x - r) ||
    top <= tunnel.ceilingAt(x) ||
    top <= tunnel.ceilingAt(x + r) ||
    bottom >= tunnel.floorAt(x - r) ||
    bottom >= tunnel.floorAt(x) ||
    bottom >= tunnel.floorAt(x + r)
  );
}

/** True when a circle touches (or is inside) an upright rectangle. */
export function circleHitsRect(cx: number, cy: number, r: number, left: number, top: number, right: number, bottom: number): boolean {
  const dx = cx - Math.max(left, Math.min(right, cx));
  const dy = cy - Math.max(top, Math.min(bottom, cy));
  return dx * dx + dy * dy <= r * r;
}

/** Squared distance from a point to the line segment a-b. */
export function distanceSqToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const abx = bx - ax;
  const aby = by - ay;
  const len = abx * abx + aby * aby;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / len));
  const dx = px - (ax + abx * t);
  const dy = py - (ay + aby * t);
  return dx * dx + dy * dy;
}

/** True when a point is inside the triangle a-b-c (either winding), edges included. */
export function pointInTriangle(px: number, py: number, ax: number, ay: number, bx: number, by: number, cx: number, cy: number): boolean {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const negative = d1 < 0 || d2 < 0 || d3 < 0;
  const positive = d1 > 0 || d2 > 0 || d3 > 0;
  return !(negative && positive);
}

/** True when a circle touches (or is inside) the triangle a-b-c. */
export function circleHitsTriangle(px: number, py: number, r: number, ax: number, ay: number, bx: number, by: number, cx: number, cy: number): boolean {
  if (pointInTriangle(px, py, ax, ay, bx, by, cx, cy)) return true;
  const rr = r * r;
  return (
    distanceSqToSegment(px, py, ax, ay, bx, by) <= rr ||
    distanceSqToSegment(px, py, bx, by, cx, cy) <= rr ||
    distanceSqToSegment(px, py, cx, cy, ax, ay) <= rr
  );
}

/**
 * True when a circle at world (x, y) touches the obstacle. `distance` is how far the player has
 * flown, which is what moves a gate.
 */
export function hitsObstacle(o: Obstacle, x: number, y: number, r: number, distance: number): boolean {
  if (Math.abs(x - o.x) > o.halfW + r) return false;
  switch (o.kind) {
    case 'spike':
      return circleHitsTriangle(x, y, r, o.x - o.halfW, o.leftY, o.x + o.halfW, o.rightY, o.x, o.tipY);
    case 'block':
      return circleHitsRect(x, y, r, o.x - o.halfW, o.top, o.x + o.halfW, o.bottom);
    case 'gate': {
      const top = gateTop(o, distance);
      return circleHitsRect(x, y, r, o.x - o.halfW, top, o.x + o.halfW, top + o.height);
    }
  }
}

export function hitsAnyObstacle(obstacles: readonly Obstacle[], x: number, y: number, r: number, distance: number): boolean {
  for (const o of obstacles) {
    if (hitsObstacle(o, x, y, r, distance)) return true;
  }
  return false;
}

// ---------------------------------------------------------------- orbs and score

/**
 * What becomes of a live orb with the glider's centre at world (x, y): 'taken' when it is within
 * reach, 'missed' once it is behind the glider, otherwise still 'live'.
 */
export function orbOutcome(orb: Orb, x: number, y: number): Orb['state'] {
  if (orb.state !== 'live') return orb.state;
  const dx = orb.x - x;
  const dy = orb.y - y;
  if (dx * dx + dy * dy <= ORB_REACH * ORB_REACH) return 'taken';
  return dx < -ORB_MISS_BEHIND ? 'missed' : 'live';
}

export interface Tally {
  /** Orbs taken in a row without missing one. */
  streak: number;
  /** Orbs taken this run. */
  orbs: number;
  /** Points from orbs this run. */
  bonus: number;
  /** The highest multiplier reached this run. */
  bestMultiplier: number;
}

export function newTally(): Tally {
  return { streak: 0, orbs: 0, bonus: 0, bestMultiplier: 1 };
}

/** The multiplier for a streak: x1, and one more for every ORBS_PER_STEP orbs in a row, up to MAX_MULTIPLIER. */
export function multiplierFor(streak: number): number {
  return Math.min(MAX_MULTIPLIER, 1 + Math.floor(Math.max(0, streak) / ORBS_PER_STEP));
}

/** Takes an orb: the streak grows first, so the orb that completes a step already pays the higher rate. Returns its points. */
export function takeOrb(t: Tally): number {
  t.streak++;
  t.orbs++;
  const multiplier = multiplierFor(t.streak);
  t.bestMultiplier = Math.max(t.bestMultiplier, multiplier);
  const points = ORB_POINTS * multiplier;
  t.bonus += points;
  return points;
}

/** Misses an orb: the streak, and the multiplier with it, starts over. Returns true if a multiplier above x1 was lost. */
export function missOrb(t: Tally): boolean {
  const lost = multiplierFor(t.streak) > 1;
  t.streak = 0;
  return lost;
}

export function metresFlown(distance: number): number {
  return Math.floor(Math.max(0, distance) / PX_PER_METRE);
}

/** The score: one point per metre flown, plus the orb points. */
export function runScore(distance: number, bonus: number): number {
  return metresFlown(distance) + bonus;
}

/** The end screen's line for a finished run. */
export function runDetail(distance: number, t: Tally): string {
  return `${metresFlown(distance)}m   ${t.orbs} ORBS   BEST x${t.bestMultiplier}`;
}

// ---------------------------------------------------------------- one frame of flight

/** The cavern as a frame of flight needs it (the Cave does all of this). */
export interface Cavern extends Tunnel {
  readonly orbs: readonly Orb[];
  readonly obstacles: readonly Obstacle[];
  extendTo(x: number): void;
  trimBefore(x: number): void;
}

/** A run in flight. flyStep changes it in place. */
export interface Flight {
  /** Distance flown, in pixels. The glider is at world x `scroll + PLAYER_X`. */
  scroll: number;
  glider: Glider;
  tally: Tally;
  /** True at the start of a run while the glider holds level, waiting for the first thrust. */
  hovering: boolean;
}

/**
 * Something that happened to an orb this frame, for the scene to show and sound. `taken`: the orb
 * at world (x, y) was picked up, leaving the streak and multiplier given. `lost`: an orb went by
 * and a multiplier above x1 went with it.
 */
export type OrbEvent = { kind: 'taken'; x: number; y: number; streak: number; multiplier: number } | { kind: 'lost' };

export interface FlyResult {
  crashed: boolean;
  /** In the order they happened. */
  orbs: OrbEvent[];
}

/** Settles every orb the glider at world (x, y) has reached or passed, and returns what happened. */
export function collectOrbs(orbs: readonly Orb[], tally: Tally, x: number, y: number): OrbEvent[] {
  const events: OrbEvent[] = [];
  for (const orb of orbs) {
    // Orbs are in order of x: the rest are still ahead.
    if (orb.x > x + ORB_REACH) break;
    if (orb.state !== 'live') continue;
    const outcome = orbOutcome(orb, x, y);
    if (outcome === 'live') continue;
    orb.state = outcome;
    if (outcome === 'taken') {
      takeOrb(tally);
      events.push({ kind: 'taken', x: orb.x, y: orb.y, streak: tally.streak, multiplier: multiplierFor(tally.streak) });
    } else if (missOrb(tally)) events.push({ kind: 'lost' });
  }
  return events;
}

/**
 * Flies one frame of `dt` seconds. In order: the hover ends on the first thrust or once
 * HOVER_DISTANCE is behind; the cavern scrolls at the speed for the distance flown (so a Daily
 * cavern plays the same at any frame rate) and is built ahead and dropped behind; the glider moves
 * unless it is hovering; orbs are settled; and only then is the crash checked, so an orb touched on
 * the frame of a crash still counts.
 */
export function flyStep(f: Flight, cave: Cavern, thrust: boolean, dt: number): FlyResult {
  if (f.hovering && (thrust || f.scroll > HOVER_DISTANCE)) f.hovering = false;

  f.scroll += speedAtDistance(f.scroll) * dt;
  cave.extendTo(f.scroll + WIDTH + SEGMENT * 2);
  cave.trimBefore(f.scroll - SEGMENT * 2);
  if (!f.hovering) stepGlider(f.glider, thrust, dt);

  const x = f.scroll + PLAYER_X;
  const y = f.glider.y;
  const orbs = collectOrbs(cave.orbs, f.tally, x, y);
  const crashed = hitsTunnel(cave, x, y, GLIDER_RADIUS) || hitsAnyObstacle(cave.obstacles, x, y, GLIDER_RADIUS, f.scroll);
  return { crashed, orbs };
}
