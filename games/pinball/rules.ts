import {
  BALL_R,
  BALL_SAVE_TIME,
  BALLS,
  FLIPPER_LEN,
  FLIPPER_R,
  FLIPPER_REST,
  FLIPPER_SPEED,
  FLIPPER_UP,
  GRAVITY,
  HEIGHT,
  LAUNCH_MAX,
  LAUNCH_MIN,
  MAX_MULTIPLIER,
  MAX_SPEED,
  PLUNGE_CHARGE_TIME,
} from './config';
import type { Circle, Point, Segment, Table } from './table';

/**
 * Neon Pinball's rules, free of Phaser so they can be unit tested: how the ball falls and bounces
 * off walls, posts and moving flippers, what a kicker does to it, when it is out or saved, how the
 * plunger launches it, and how points and the multiplier add up. The table's geometry comes from
 * table.ts.
 */

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface Flipper {
  pivot: Point;
  /** +1 for the left flipper, -1 for the right, which mirrors every angle. */
  side: 1 | -1;
  angle: number;
  /** How fast it is turning, in radians per second. */
  omega: number;
  held: boolean;
}

export interface Hit {
  nx: number;
  ny: number;
  /** Closing speed along the normal, before the bounce. */
  impact: number;
}

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

// ---------------------------------------------------------------- bounce

/** How much speed a bounce keeps, by what the ball hit. */
export const BOUNCE = { wall: 0.45, sling: 0.5, target: 0.4, standup: 0.4, post: 0.5, bumper: 0.6, flipper: 0.3 } as const;
/** Half the thickness of a drop target or standup, on top of the ball's radius. */
export const TARGET_THICK = 3;
/** A slingshot only kicks (and scores) when the ball closes on it faster than this. */
export const SLING_MIN_IMPACT = 120;
/** A standup only scores when the ball closes on it faster than this. */
export const STANDUP_MIN_IMPACT = 60;
/** A contact slower than this does not bounce, so a ball resting on a flipper settles instead of jittering. */
export const SOFT_CONTACT = 60;

/** Gravity and one substep of movement (changing `b` in place). */
export function fall(b: Ball, h: number): void {
  b.vy += GRAVITY * h;
  b.x += b.vx * h;
  b.y += b.vy * h;
}

/** Holds the ball to its top speed. */
export function capSpeed(b: Ball): void {
  const speed = Math.hypot(b.vx, b.vy);
  if (speed > MAX_SPEED) {
    b.vx *= MAX_SPEED / speed;
    b.vy *= MAX_SPEED / speed;
  }
}

/**
 * Resolves the ball against a point it must stay `minDist` from, on something moving at `surface`
 * velocity (changing `b` in place). A ball inside that distance is pushed out; one that was also
 * approaching bounces, and the contact normal and closing speed are returned.
 */
export function resolve(b: Ball, px: number, py: number, minDist: number, bounce: number, surface?: Point): Hit | null {
  const dx = b.x - px;
  const dy = b.y - py;
  const d2 = dx * dx + dy * dy;
  if (d2 >= minDist * minDist) return null;
  const d = Math.sqrt(d2) || 0.0001;
  const nx = dx / d;
  const ny = dy / d;
  b.x = px + nx * minDist;
  b.y = py + ny * minDist;
  const sx = surface?.x ?? 0;
  const sy = surface?.y ?? 0;
  let rvx = b.vx - sx;
  let rvy = b.vy - sy;
  const vn = rvx * nx + rvy * ny;
  if (vn >= 0) return null;
  // Soft contacts don't bounce, so a ball resting on a flipper settles instead of jittering.
  if (vn > -SOFT_CONTACT) bounce = 0;
  rvx -= (1 + bounce) * vn * nx;
  rvy -= (1 + bounce) * vn * ny;
  b.vx = rvx + sx;
  b.vy = rvy + sy;
  return { nx, ny, impact: -vn };
}

/**
 * Resolves the ball against a thick segment moving with `surface` velocity at the contact point.
 * Returns the contact normal and closing speed when they touched while approaching.
 */
export function collideSegment(b: Ball, s: Segment, thick: number, bounce: number, surface?: (x: number, y: number) => Point): Hit | null {
  const abx = s.b.x - s.a.x;
  const aby = s.b.y - s.a.y;
  const t = clamp(((b.x - s.a.x) * abx + (b.y - s.a.y) * aby) / (abx * abx + aby * aby), 0, 1);
  const px = s.a.x + abx * t;
  const py = s.a.y + aby * t;
  return resolve(b, px, py, BALL_R + thick, bounce, surface?.(px, py));
}

/** Resolves the ball against a round post or bumper of radius `r`. */
export function collideCircle(b: Ball, c: Point, r: number, bounce: number): Hit | null {
  return resolve(b, c.x, c.y, BALL_R + r, bounce);
}

/** A kicker (bumper or slingshot) makes sure the ball leaves at least `strength` fast along the contact normal. */
export function kickAway(b: Ball, hit: Hit, strength: number): void {
  const vn = b.vx * hit.nx + b.vy * hit.ny;
  if (vn < strength) {
    b.vx += hit.nx * (strength - vn);
    b.vy += hit.ny * (strength - vn);
  }
}

/** True when the ball is over a rollover sensor. */
export function overLane(b: Ball, lane: Circle): boolean {
  return Math.hypot(b.x - lane.x, b.y - lane.y) < lane.r + BALL_R;
}

// ---------------------------------------------------------------- flippers

/** The angle a flipper rests at, or is raised to; the right flipper mirrors the left. */
export function flipperAngle(side: 1 | -1, up: boolean): number {
  const a = up ? FLIPPER_UP : FLIPPER_REST;
  return side === 1 ? a : Math.PI - a;
}

/** Swings a flipper toward where it is held for one substep, and records how fast it turned. */
export function swingFlipper(f: Flipper, h: number): void {
  const target = flipperAngle(f.side, f.held);
  const delta = clamp(target - f.angle, -FLIPPER_SPEED * h, FLIPPER_SPEED * h);
  f.angle += delta;
  f.omega = delta / h;
}

/** The far end of a flipper. */
export function flipperTip(f: Flipper): Point {
  return { x: f.pivot.x + Math.cos(f.angle) * FLIPPER_LEN, y: f.pivot.y + Math.sin(f.angle) * FLIPPER_LEN };
}

/** Resolves the ball against a flipper, which hits harder the further out and the faster it is turning. */
export function collideFlipper(b: Ball, f: Flipper): Hit | null {
  // A point on a turning flipper moves at omega x r.
  return collideSegment(b, { a: f.pivot, b: flipperTip(f) }, FLIPPER_R, BOUNCE.flipper, (x, y) => ({ x: -f.omega * (y - f.pivot.y), y: f.omega * (x - f.pivot.x) }));
}

// ---------------------------------------------------------------- plunger, ball out and ball save

/** The plunger's charge (0 to 1) after being held for another `dt` seconds. */
export function chargePlunger(charge: number, dt: number): number {
  return Math.min(1, charge + dt / PLUNGE_CHARGE_TIME);
}

/** How fast the ball leaves the plunger, for a charge from 0 to 1. */
export function launchSpeed(charge: number): number {
  return LAUNCH_MIN + (LAUNCH_MAX - LAUNCH_MIN) * charge;
}

/** `saveUntil` once a ball save has been used: no more saves for this ball. */
export const SAVE_USED = -1;

/**
 * When the ball save runs out for a launch at `clock` (both in milliseconds). Each ball gets one
 * save: once it has been used (`SAVE_USED`), launching again does not bring it back.
 */
export function saveUntilAfterLaunch(saveUntil: number, clock: number): number {
  return saveUntil >= 0 ? clock + BALL_SAVE_TIME * 1000 : saveUntil;
}

/** True while a drained ball would come back. */
export function ballSaveOn(clock: number, saveUntil: number): boolean {
  return clock < saveUntil;
}

/** The ball fell back down the launch lane and should be set on the plunger again. */
export function backOnPlunger(b: Ball, table: Pick<Table, 'laneInner' | 'plungerY'>): boolean {
  return b.x > table.laneInner && b.y > table.plungerY && b.vy >= 0;
}

/** The ball has dropped out of the bottom of the table. */
export function drained(b: Ball): boolean {
  return b.y >= HEIGHT + 20;
}

/** Which ball is in play, counting from 1, for the display. */
export function ballNumber(ballsLeft: number): number {
  return Math.min(BALLS - ballsLeft + 1, BALLS);
}

// ---------------------------------------------------------------- scoring

/** What a score is worth with the multiplier applied. */
export function scoreGain(points: number, multiplier: number): number {
  return points * multiplier;
}

/** The multiplier after all the lanes are lit: one higher, up to the cap. */
export function nextMultiplier(multiplier: number): number {
  return multiplier < MAX_MULTIPLIER ? multiplier + 1 : multiplier;
}

/**
 * True when an element that last scored at `last` (undefined if never) may score again at `clock`,
 * so one touch that lasts several substeps pays once.
 */
export function offCooldown(last: number | undefined, clock: number, cooldownMs: number): boolean {
  return clock - (last ?? -Infinity) >= cooldownMs;
}
