import { describe, expect, it } from 'vitest';
import { rollDrops } from './drops';
import { LEVELS } from './levels';
import {
  BALL_BASE_SPEED,
  BALL_MAX_SPEED,
  BALL_SPEED_PER_LEVEL,
  ballSpeed,
  breakBrick,
  brickHpAfterHit,
  collectPowerUp,
  comboLabel,
  comboMultiplier,
  launchAngle,
  layoutFor,
  levelBonus,
  loseLife,
  MAX_BOUNCE_ANGLE,
  multiBallAngle,
  MULTI_BALLS,
  normalizeVelocity,
  paddleBounceAngle,
  SLOW_FACTOR,
  velocityAt,
} from './rules';
import { createRng, type Dice, diceFor } from '../../shared/rng';

/** Seeded dice by part, as a Daily run has: the same `seed` gives the same rolls. */
const seededParts = (seed: string): ((part: string) => Dice) =>
  diceFor({ day: seed, past: false, rng: (part) => createRng(`${seed}:${part}`) });

/** POWERUP_CHANCE in config.ts, which this test cannot import (it loads Phaser through the shared UI). */
const POWERUP_CHANCE = 0.14;

/** Phaser.Math.Clamp, as the scene called it before the rules moved out. */
const phaserClamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

// ---------------------------------------------------------------- the old inline code, kept to replay

const OLD = {
  ballSpeed: (level: number, speedFactor: number) =>
    Math.min(BALL_BASE_SPEED + level * BALL_SPEED_PER_LEVEL, BALL_MAX_SPEED) * speedFactor,
  launch(paddleVx: number, speed: number) {
    const offset = phaserClamp((paddleVx / 1600) * 0.6, -0.5, 0.5);
    const angle = offset * MAX_BOUNCE_ANGLE;
    return { vx: speed * Math.sin(angle), vy: -speed * Math.cos(angle) };
  },
  paddleHit(ballX: number, paddleX: number, displayWidth: number, speed: number) {
    const offset = phaserClamp((ballX - paddleX) / (displayWidth / 2), -1, 1);
    const angle = offset * MAX_BOUNCE_ANGLE;
    return { vx: speed * Math.sin(angle), vy: -speed * Math.cos(angle) };
  },
  multi(dice: Dice, speed: number) {
    const angle = dice.float(-MAX_BOUNCE_ANGLE, MAX_BOUNCE_ANGLE);
    return { vx: speed * Math.sin(angle), vy: -speed * Math.cos(angle) };
  },
  /** The scene's normalizeVelocity, with Phaser's Vector2.setLength (normalize, then scale) written out. */
  normalize(vx: number, vy: number, speed: number) {
    const v = { x: vx, y: vy };
    const minVy = speed * 0.3;
    if (Math.abs(v.y) < minVy) v.y = (v.y <= 0 ? -1 : 1) * minVy;
    const x = v.x;
    const y = v.y;
    let len = x * x + y * y;
    if (len > 0) {
      len = 1 / Math.sqrt(len);
      v.x = x * len;
      v.y = y * len;
    }
    v.x *= speed;
    v.y *= speed;
    return { vx: v.x, vy: v.y };
  },
  points: (maxHp: number, comboAfter: number) => 10 * maxHp * Math.min(comboAfter, 8),
  comboText: (combo: number) => (combo > 1 ? `COMBO x${Math.min(combo, 8)}` : ''),
  bonus: (level: number) => 250 * (level + 1),
};

describe('ball speed', () => {
  it('grows by level up to the cap, times the SLOW factor', () => {
    expect(ballSpeed(0, 1)).toBe(380);
    expect(ballSpeed(2, 1)).toBe(450);
    expect(ballSpeed(50, 1)).toBe(720);
    expect(ballSpeed(0, SLOW_FACTOR)).toBeCloseTo(266);
  });

  it('matches the old formula on every level and factor', () => {
    for (let level = 0; level < 20; level++) {
      for (const factor of [1, SLOW_FACTOR]) expect(ballSpeed(level, factor)).toBe(OLD.ballSpeed(level, factor));
    }
  });
});

describe('angles off the paddle', () => {
  it('sends the ball straight up from the middle and wide from the edges', () => {
    expect(paddleBounceAngle(400, 400, 55)).toBe(0);
    expect(paddleBounceAngle(455, 400, 55)).toBe(MAX_BOUNCE_ANGLE);
    expect(paddleBounceAngle(300, 400, 55)).toBe(-MAX_BOUNCE_ANGLE);
    const { vx, vy } = velocityAt(0, 400);
    expect(vx).toBe(0);
    expect(vy).toBe(-400);
  });

  it('tilts a launch by the paddle motion, at most half the widest bounce', () => {
    expect(launchAngle(0)).toBe(0);
    expect(launchAngle(1600)).toBe(0.5 * MAX_BOUNCE_ANGLE);
    expect(launchAngle(-5000)).toBe(-0.5 * MAX_BOUNCE_ANGLE);
  });

  it('gives exactly the old velocities for launches and paddle hits', () => {
    const rng = createRng('paddle');
    for (let i = 0; i < 500; i++) {
      const speed = OLD.ballSpeed(rng.between(0, 12), rng.next() < 0.5 ? 1 : SLOW_FACTOR);
      const paddleVx = (rng.next() * 2 - 1) * 2000;
      expect(velocityAt(launchAngle(paddleVx), speed)).toEqual(OLD.launch(paddleVx, speed));
      const paddleX = 55 + rng.next() * 690;
      const width = rng.next() < 0.5 ? 110 : 165;
      const ballX = paddleX + (rng.next() * 2 - 1) * 120;
      expect(velocityAt(paddleBounceAngle(ballX, paddleX, width / 2), speed)).toEqual(
        OLD.paddleHit(ballX, paddleX, width, speed),
      );
    }
  });
});

describe('keeping the ball moving', () => {
  it('holds the speed and lifts a flat bounce', () => {
    const { vx, vy } = normalizeVelocity(500, 0, 400);
    expect(Math.hypot(vx, vy)).toBeCloseTo(400);
    expect(vy).toBeLessThan(0);
    expect(normalizeVelocity(500, 1, 400).vy).toBeGreaterThan(0);
  });

  it('gives exactly the old velocities', () => {
    const rng = createRng('normalize');
    for (let i = 0; i < 1000; i++) {
      const speed = OLD.ballSpeed(rng.between(0, 12), rng.next() < 0.5 ? 1 : SLOW_FACTOR);
      const vx = (rng.next() * 2 - 1) * 900;
      const vy = rng.next() < 0.1 ? 0 : (rng.next() * 2 - 1) * 900;
      expect(normalizeVelocity(vx, vy, speed)).toEqual(OLD.normalize(vx, vy, speed));
    }
  });
});

describe('bricks and score', () => {
  it('takes one hit point a hit', () => {
    expect(brickHpAfterHit(3)).toBe(2);
    expect(brickHpAfterHit(1)).toBe(0);
  });

  it('grows the combo and scores by hit points and combo, up to x8', () => {
    expect(breakBrick(0, 1)).toEqual({ combo: 1, points: 10 });
    expect(breakBrick(2, 3)).toEqual({ combo: 3, points: 90 });
    expect(breakBrick(20, 2)).toEqual({ combo: 21, points: 160 });
    expect(comboMultiplier(12)).toBe(8);
    for (let combo = 0; combo < 30; combo++) {
      for (const maxHp of [1, 2, 3]) expect(breakBrick(combo, maxHp).points).toBe(OLD.points(maxHp, combo + 1));
    }
  });

  it('shows the combo from two bricks on', () => {
    for (let combo = 0; combo < 30; combo++) expect(comboLabel(combo)).toBe(OLD.comboText(combo));
    expect(comboLabel(1)).toBe('');
    expect(comboLabel(9)).toBe('COMBO x8');
  });

  it('pays a bonus per level cleared and comes round to the first layout again', () => {
    for (let level = 0; level < 20; level++) expect(levelBonus(level)).toBe(OLD.bonus(level));
    expect(levelBonus(0)).toBe(250);
    expect(layoutFor(0)).toBe(LEVELS[0]);
    expect(layoutFor(LEVELS.length + 1)).toBe(LEVELS[1]);
  });
});

describe('lives and power-ups', () => {
  const state = { lives: 3, speedFactor: 1, ballInPlay: true };

  it('loses a life and ends the run at none', () => {
    expect(loseLife(3)).toEqual({ lives: 2, gameOver: false });
    expect(loseLife(1)).toEqual({ lives: 0, gameOver: true });
  });

  it('applies each power-up', () => {
    expect(collectPowerUp('wide', state)).toEqual({ lives: 3, speedFactor: 1, extraBalls: 0 });
    expect(collectPowerUp('multi', state)).toEqual({ lives: 3, speedFactor: 1, extraBalls: MULTI_BALLS });
    expect(collectPowerUp('multi', { ...state, ballInPlay: false }).extraBalls).toBe(0);
    expect(collectPowerUp('slow', state).speedFactor).toBe(SLOW_FACTOR);
    expect(collectPowerUp('life', state).lives).toBe(4);
  });
});

describe('daily draw order', () => {
  /**
   * A run as the scene plays it: each level rolls its drops from its `powerups` part, then some
   * MULTI pickups each add two balls rolled from the level's `multi` part. `multiBalls` says how
   * many balls each level adds.
   */
  function replay(seed: string, useRules: boolean, multiBalls: number[]) {
    const dice = seededParts(seed);
    return multiBalls.map((count, level) => {
      const layout = LEVELS[level % LEVELS.length];
      const drops = rollDrops(layout, dice(`powerups:${level}`).next, POWERUP_CHANCE);
      const speed = OLD.ballSpeed(level, 1);
      const balls = Array.from({ length: count }, () =>
        useRules ? velocityAt(multiBallAngle(dice(`multi:${level}`)), speed) : OLD.multi(dice(`multi:${level}`), speed),
      );
      return { layout: useRules ? layoutFor(level) : layout, drops, balls };
    });
  }

  it('rolls the same drops and multi-ball angles as the old inline code', () => {
    for (const seed of ['2026-12-04', '2026-01-01', 'breakout']) {
      const counts = [4, 2, 0, 6, 2, 8, 2];
      expect(replay(seed, true, counts)).toEqual(replay(seed, false, counts));
    }
  });

  it('draws one number per multi-ball', () => {
    const a = seededParts('one')('multi:0');
    const b = seededParts('one')('multi:0');
    multiBallAngle(a);
    b.next();
    expect(a.next()).toBe(b.next());
  });
});
