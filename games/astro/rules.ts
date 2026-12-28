import {
  BULLET_LIFE_S,
  BULLET_SPEED,
  DRAG_PER_SECOND,
  FIRST_WAVE_ROCKS,
  HEIGHT,
  MAX_SPEED,
  MAX_WAVE_ROCKS,
  ROCKS,
  type RockSize,
  SHIP_RADIUS,
  THRUST,
  TURN_SPEED,
  UFO_FIRST_WAVE,
  UFO_RADIUS,
  UFO_SPAWN_MS,
  UFO_SPEED,
  WIDTH,
} from './config';
import type { Dice } from '../../shared/rng';

/**
 * Astro Blaster's rules, free of Phaser so they can be unit tested: how big a wave is and where its
 * rocks start, how a rock is rolled and split, how the ship and the saucer move, when the saucer
 * comes and where it shoots, what counts as a hit, and when the score earns a life.
 *
 * Every function that rolls takes the `Dice` to roll with and draws from it in a fixed order, so a
 * Daily run stays the same for everyone.
 */

export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
}
export interface Ship extends Body {
  angle: number;
}
export interface Bullet extends Body {
  life: number;
  hostile: boolean;
}
export interface Rock extends Body {
  size: RockSize;
  angle: number;
  spin: number;
  shape: number[];
}
export interface Ufo extends Body {
  fireIn: number;
  wobble: number;
}

const TAU = Math.PI * 2;

/** A rock that would start closer to the ship than this is moved away. */
export const SAFE_SPAWN_DISTANCE = 220;
/** Radius of a bullet for hit tests. */
export const BULLET_RADIUS = 2;
/** How long the saucer waits before its first shot, in milliseconds. */
export const UFO_FIRST_SHOT_MS = 800;
export const UFO_BULLET_SPEED = 320;
export const UFO_BULLET_LIFE_S = 1.6;

/** Carries a body that left the field (by `margin`) around to the opposite edge. */
export function wrap(b: Body, margin: number): void {
  if (b.x < -margin) b.x += WIDTH + margin * 2;
  else if (b.x > WIDTH + margin) b.x -= WIDTH + margin * 2;
  if (b.y < -margin) b.y += HEIGHT + margin * 2;
  else if (b.y > HEIGHT + margin) b.y -= HEIGHT + margin * 2;
}

/** True when two circles overlap. */
export function hit(a: Body, ar: number, b: Body, br: number): boolean {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy < (ar + br) * (ar + br);
}

// ---------------------------------------------------------------- waves and rocks

/** How many large rocks a wave opens with. */
export function waveRockCount(wave: number): number {
  return Math.min(FIRST_WAVE_ROCKS + wave - 1, MAX_WAVE_ROCKS);
}

/**
 * Where one of a wave's opening rocks starts: away from the ship. A spot too close moves half the
 * field over instead of being drawn again, so every rock takes the same number of draws and a Daily
 * wave stays in step for everyone.
 */
export function waveRockSpot(dice: Dice, ship: { x: number; y: number }): { x: number; y: number } {
  let x = dice.between(0, WIDTH);
  let y = dice.between(0, HEIGHT);
  const dx = x - ship.x;
  const dy = y - ship.y;
  if (Math.sqrt(dx * dx + dy * dy) < SAFE_SPAWN_DISTANCE) {
    x = (x + WIDTH / 2) % WIDTH;
    y = (y + HEIGHT / 2) % HEIGHT;
  }
  return { x, y };
}

/** How much faster rocks fly in a wave: 4% per wave past the first, up to 32%. */
export function rockSpeedScale(wave: number): number {
  return 1 + Math.min(wave - 1, 8) * 0.04;
}

/** Rolls a rock of the given size at a spot: its heading, speed, facing, spin and outline, in that order. */
export function makeRock(x: number, y: number, size: RockSize, wave: number, dice: Dice): Rock {
  const { speed } = ROCKS[size];
  const dir = dice.float(0, TAU);
  const v = dice.float(speed[0], speed[1]) * rockSpeedScale(wave);
  const points = 9 + size * 2;
  return {
    x,
    y,
    vx: Math.cos(dir) * v,
    vy: Math.sin(dir) * v,
    size,
    angle: dice.float(0, TAU),
    spin: dice.float(-1.2, 1.2),
    shape: Array.from({ length: points }, () => dice.float(0.72, 1.08)),
  };
}

/** The size of the two pieces a broken rock leaves, or null for the smallest, which leaves none. */
export function splitSize(size: RockSize): RockSize | null {
  return size > 1 ? ((size - 1) as RockSize) : null;
}

/** Moves a rock for one frame. */
export function moveRock(r: Rock, dt: number): void {
  r.x += r.vx * dt;
  r.y += r.vy * dt;
  r.angle += r.spin * dt;
  wrap(r, ROCKS[r.size].radius);
}

// ---------------------------------------------------------------- ship and bullets

/**
 * Flies the ship for one frame (changing `s` in place). `turn` is -1 to 1; thrust pushes along the
 * nose, drag bleeds speed off, and the speed is capped.
 */
export function flyShip(s: Ship, turn: number, thrusting: boolean, dt: number): void {
  s.angle += turn * TURN_SPEED * dt;
  if (thrusting) {
    s.vx += Math.cos(s.angle) * THRUST * dt;
    s.vy += Math.sin(s.angle) * THRUST * dt;
  }
  const drag = Math.pow(DRAG_PER_SECOND, dt);
  s.vx *= drag;
  s.vy *= drag;
  const speed = Math.hypot(s.vx, s.vy);
  if (speed > MAX_SPEED) {
    s.vx *= MAX_SPEED / speed;
    s.vy *= MAX_SPEED / speed;
  }
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  wrap(s, SHIP_RADIUS);
}

/** The shot the ship fires: from its nose, along its heading, carrying the ship's own speed. */
export function shipBullet(s: Ship): Bullet {
  return {
    x: s.x + Math.cos(s.angle) * SHIP_RADIUS,
    y: s.y + Math.sin(s.angle) * SHIP_RADIUS,
    vx: s.vx + Math.cos(s.angle) * BULLET_SPEED,
    vy: s.vy + Math.sin(s.angle) * BULLET_SPEED,
    life: BULLET_LIFE_S,
    hostile: false,
  };
}

/** Moves a bullet for one frame and ages it; it is spent once `life` reaches zero. */
export function moveBullet(b: Bullet, dt: number): void {
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.life -= dt;
  wrap(b, BULLET_RADIUS);
}

/** Where a hyperspace jump lands: across first, then down. */
export function warpSpot(dice: Dice): { x: number; y: number } {
  const x = dice.between(60, WIDTH - 60);
  const y = dice.between(60, HEIGHT - 60);
  return { x, y };
}

// ---------------------------------------------------------------- saucer

/** How long until the next saucer, in milliseconds. */
export function ufoWait(dice: Dice): number {
  return dice.between(...UFO_SPAWN_MS);
}

/** True while the saucer's arrival clock runs: from its first wave on, with rocks still on the field. */
export function ufoMayCome(wave: number, rocks: number, over: boolean, waveClearing: boolean): boolean {
  return wave >= UFO_FIRST_WAVE && !over && !waveClearing && rocks > 0;
}

/** A new saucer: the side it enters from is rolled first, then its height. Later waves make it faster. */
export function spawnUfo(wave: number, dice: Dice): Ufo {
  const fromLeft = dice.chance(0.5);
  return {
    x: fromLeft ? -UFO_RADIUS : WIDTH + UFO_RADIUS,
    y: dice.between(80, HEIGHT - 80),
    vx: (fromLeft ? 1 : -1) * UFO_SPEED * (1 + Math.min(wave, 10) * 0.03),
    vy: 0,
    fireIn: UFO_FIRST_SHOT_MS,
    wobble: 0,
  };
}

/** Moves the saucer for one frame. Returns true once it has crossed the screen and left. */
export function moveUfo(u: Ufo, dt: number): boolean {
  u.wobble += dt;
  u.vy = Math.sin(u.wobble * 1.8) * 70;
  u.x += u.vx * dt;
  u.y += u.vy * dt;
  if (u.y < UFO_RADIUS) u.y += HEIGHT - UFO_RADIUS * 2;
  if (u.y > HEIGHT - UFO_RADIUS) u.y -= HEIGHT - UFO_RADIUS * 2;
  return u.x < -UFO_RADIUS * 2 || u.x > WIDTH + UFO_RADIUS * 2;
}

/** Milliseconds until the saucer has crossed the screen; 0 once it has. The wait for the next one starts then, even if this one is shot. */
export function ufoCrossing(u: Ufo): number {
  const exit = UFO_RADIUS * 2;
  return Math.max(0, ((u.vx > 0 ? WIDTH + exit - u.x : u.x + exit) / Math.abs(u.vx)) * 1000);
}

/** How far off the saucer's aim can be, in radians either way: it tightens in later waves. */
export function ufoSpread(wave: number): number {
  return Math.max(0.5 - wave * 0.04, 0.12);
}

/** The saucer's shot: aimed at the ship, off by a rolled amount within the wave's spread. */
export function ufoBullet(u: Ufo, ship: { x: number; y: number }, wave: number, dice: Dice): Bullet {
  const spread = ufoSpread(wave);
  const a = Math.atan2(ship.y - u.y, ship.x - u.x) + dice.float(-spread, spread);
  return { x: u.x, y: u.y, vx: Math.cos(a) * UFO_BULLET_SPEED, vy: Math.sin(a) * UFO_BULLET_SPEED, life: UFO_BULLET_LIFE_S, hostile: true };
}

// ---------------------------------------------------------------- hits and score

/** A bullet (the ship's or the saucer's) touching a rock. */
export function bulletHitsRock(b: Bullet, r: Rock): boolean {
  return hit(b, BULLET_RADIUS, r, ROCKS[r.size].radius * 0.92);
}

/** One of the ship's bullets touching the saucer. */
export function bulletHitsUfo(b: Bullet, u: Ufo): boolean {
  return !b.hostile && hit(b, BULLET_RADIUS, u, UFO_RADIUS);
}

/** One of the saucer's bullets touching the ship. The ship's hit circle is a little smaller than it looks. */
export function bulletHitsShip(b: Bullet, ship: Body): boolean {
  return b.hostile && hit(b, BULLET_RADIUS, ship, SHIP_RADIUS * 0.8);
}

/** The ship touching a rock; both circles are a little forgiving. */
export function shipHitsRock(ship: Body, r: Rock): boolean {
  return hit(ship, SHIP_RADIUS * 0.8, r, ROCKS[r.size].radius * 0.85);
}

/** The ship touching the saucer. */
export function shipHitsUfo(ship: Body, u: Ufo): boolean {
  return hit(ship, SHIP_RADIUS, u, UFO_RADIUS);
}

/** Points for breaking a rock: the smaller it is, the more it is worth. */
export function rockPoints(size: RockSize): number {
  return ROCKS[size].points;
}

/** True when the score has reached the mark for the next extra life. */
export function earnsExtraLife(score: number, nextExtraLife: number): boolean {
  return score >= nextExtraLife;
}

/** Milliseconds between heartbeat notes: from 900 with a full field down to 250 as the wave thins out. */
export function beatInterval(rocksLeft: number, waveRocks: number): number {
  const ratio = Math.min(rocksLeft / (waveRocks * 3), 1);
  return 250 + ratio * 650;
}
