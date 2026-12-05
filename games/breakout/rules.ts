import type { PowerUpKind } from './drops';
import { LEVELS } from './levels';
import type { Dice } from '../../shared/rng';

/**
 * Neon Breakout's rules, free of Phaser so they can be unit tested: how fast the ball goes, the
 * angle it leaves the paddle at, what a brick hit does and scores, how the combo and the level
 * bonus add up, which layout a level plays, and what each power-up changes. The layouts are in
 * levels.ts and which brick holds a power-up is rolled in drops.ts.
 *
 * The one rule that rolls (a multi-ball's angle) takes the `Dice` to roll with, so a Daily run
 * stays the same for everyone.
 */

export interface Velocity {
  vx: number;
  vy: number;
}

// ---------------------------------------------------------------- ball speed

export const BALL_BASE_SPEED = 380;
export const BALL_SPEED_PER_LEVEL = 35;
export const BALL_MAX_SPEED = 720;
/** Largest bounce angle away from vertical when the ball hits the paddle edge. */
export const MAX_BOUNCE_ANGLE = (62 * Math.PI) / 180;
/** The slowest a ball goes up or down, as a share of its speed, so it never loops near-horizontally. */
export const MIN_VERTICAL_SHARE = 0.3;

/** The SLOW power-up's speed factor and how long it lasts. */
export const SLOW_FACTOR = 0.7;
export const SLOW_DURATION_MS = 8000;

/** The paddle's top speed, which also scales how much its motion tilts a launch. */
export const PADDLE_MAX_VX = 1600;

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

/** The ball's speed on a level (counted from 0), times the SLOW factor while it lasts (1 otherwise). */
export function ballSpeed(level: number, speedFactor: number): number {
  return Math.min(BALL_BASE_SPEED + level * BALL_SPEED_PER_LEVEL, BALL_MAX_SPEED) * speedFactor;
}

/** The velocity of a ball sent upward at `angle` radians away from vertical (positive is to the right). */
export function velocityAt(angle: number, speed: number): Velocity {
  return { vx: speed * Math.sin(angle), vy: -speed * Math.cos(angle) };
}

/** The angle a launch leaves the paddle at: a moving paddle tilts it, by up to half the widest bounce. */
export function launchAngle(paddleVx: number): number {
  const offset = clamp((paddleVx / PADDLE_MAX_VX) * 0.6, -0.5, 0.5);
  return offset * MAX_BOUNCE_ANGLE;
}

/** The angle a ball leaves the paddle at, by where it hit: the middle sends it straight up, the edges wide. */
export function paddleBounceAngle(ballX: number, paddleX: number, paddleHalfWidth: number): number {
  const offset = clamp((ballX - paddleX) / paddleHalfWidth, -1, 1);
  return offset * MAX_BOUNCE_ANGLE;
}

/** The angle of a ball a MULTI power-up adds: one draw from the level's `multi` dice. */
export function multiBallAngle(dice: Dice): number {
  return dice.float(-MAX_BOUNCE_ANGLE, MAX_BOUNCE_ANGLE);
}

/**
 * A ball's velocity held to `speed`, after first lifting its vertical part to at least
 * MIN_VERTICAL_SHARE of it (upward when it is 0). The arithmetic matches Phaser's Vector2.setLength.
 */
export function normalizeVelocity(vx: number, vy: number, speed: number): Velocity {
  const minVy = speed * MIN_VERTICAL_SHARE;
  let y = vy;
  if (Math.abs(y) < minVy) y = (y <= 0 ? -1 : 1) * minVy;
  let x = vx;
  const lengthSq = x * x + y * y;
  if (lengthSq > 0) {
    const inverse = 1 / Math.sqrt(lengthSq);
    x = x * inverse;
    y = y * inverse;
  }
  return { vx: x * speed, vy: y * speed };
}

// ---------------------------------------------------------------- bricks and score

/** The combo multiplier stops growing here. */
export const MAX_COMBO_MULTIPLIER = 8;
/** Points for clearing a level, per level number (counted from 1). */
export const LEVEL_BONUS = 250;

/** The hit points a brick has left after one hit: at 0 it breaks. */
export function brickHpAfterHit(hp: number): number {
  return hp - 1;
}

/** The multiplier a combo of broken bricks gives. */
export function comboMultiplier(combo: number): number {
  return Math.min(combo, MAX_COMBO_MULTIPLIER);
}

/** Breaking a brick of `maxHp` grows the combo by one, then scores 10 per hit point times the multiplier. */
export function breakBrick(combo: number, maxHp: number): { combo: number; points: number } {
  const next = combo + 1;
  return { combo: next, points: 10 * maxHp * comboMultiplier(next) };
}

/** The HUD's combo text: shown from a combo of 2. */
export function comboLabel(combo: number): string {
  return combo > 1 ? `COMBO x${comboMultiplier(combo)}` : '';
}

/** The bonus for clearing a level (counted from 0). */
export function levelBonus(level: number): number {
  return LEVEL_BONUS * (level + 1);
}

/** The layout a level (counted from 0) plays: past the last one, the levels come round again. */
export function layoutFor(level: number): readonly string[] {
  return LEVELS[level % LEVELS.length];
}

// ---------------------------------------------------------------- lives and power-ups

/** How many balls a MULTI power-up adds, when a ball is in play. */
export const MULTI_BALLS = 2;

/** What a power-up changes in the run; the scene also runs the timers and the tweens. */
export interface PowerUpEffect {
  lives: number;
  speedFactor: number;
  /** Balls to add beside the first one in play. */
  extraBalls: number;
}

/**
 * What collecting `kind` does: WIDE only widens the paddle (no number here changes), MULTI adds
 * balls unless the ball still sits on the paddle, SLOW sets the speed factor, and the life adds one.
 */
export function collectPowerUp(
  kind: PowerUpKind,
  state: { lives: number; speedFactor: number; ballInPlay: boolean },
): PowerUpEffect {
  const effect: PowerUpEffect = { lives: state.lives, speedFactor: state.speedFactor, extraBalls: 0 };
  if (kind === 'multi' && state.ballInPlay) effect.extraBalls = MULTI_BALLS;
  if (kind === 'slow') effect.speedFactor = SLOW_FACTOR;
  if (kind === 'life') effect.lives = state.lives + 1;
  return effect;
}

/** Losing the last ball costs a life; the run is over when none is left. */
export function loseLife(lives: number): { lives: number; gameOver: boolean } {
  const left = lives - 1;
  return { lives: left, gameOver: left <= 0 };
}
