import { describe, expect, it } from 'vitest';
import {
  BLAST_GROW_SECONDS,
  BLAST_HOLD_SECONDS,
  BLAST_RADIUS,
  BLAST_SHRINK_SECONDS,
  CHARGE_BONUS,
  CHARGE_REGEN,
  DOME_BONUS,
  DOME_COUNT,
  FIRE_COOLDOWN,
  GROUND_Y,
  INTERCEPTOR_SPEED,
  MAX_CHAIN,
  MAX_CHARGE,
  MAX_SPEED,
  DART_SPEED_FACTOR,
  REBUILD_EVERY,
  RETICLE_ACCEL_SECONDS,
  RETICLE_BOUNDS,
  RETICLE_SPEED_MAX,
  RETICLE_SPEED_MIN,
  SHOT_COST,
  THREAT_POINTS,
  TOWER_HEAD_Y,
  TOWER_TARGET,
  TOWER_X,
} from './config';
import {
  BLAST_SECONDS,
  blastOver,
  blastRadius,
  chainMultiplier,
  clampAim,
  forkSplitter,
  inBlast,
  killPoints,
  reticleSpeed,
  shotPosition,
  sparesEarned,
  travelTime,
  velocityToward,
  waveBonus,
} from './combat';
import { targetPoint } from './field';

describe('blastRadius', () => {
  it('is nothing before it starts and once it is over', () => {
    expect(blastRadius(0, BLAST_RADIUS)).toBe(0);
    expect(blastRadius(-1, BLAST_RADIUS)).toBe(0);
    expect(blastRadius(BLAST_SECONDS, BLAST_RADIUS)).toBe(0);
    expect(blastRadius(BLAST_SECONDS + 5, BLAST_RADIUS)).toBe(0);
  });

  it('grows to its full size, holds, then shrinks', () => {
    const peak = BLAST_GROW_SECONDS;
    expect(blastRadius(peak, BLAST_RADIUS)).toBeCloseTo(BLAST_RADIUS);
    expect(blastRadius(peak + BLAST_HOLD_SECONDS / 2, BLAST_RADIUS)).toBe(BLAST_RADIUS);
    expect(blastRadius(peak + BLAST_HOLD_SECONDS + BLAST_SHRINK_SECONDS / 2, BLAST_RADIUS)).toBeCloseTo(BLAST_RADIUS / 2);
  });

  it('never shrinks while growing and never grows while shrinking', () => {
    const steps = 200;
    let last = 0;
    for (let i = 1; i <= steps; i++) {
      const age = (BLAST_GROW_SECONDS * i) / steps;
      const r = blastRadius(age, BLAST_RADIUS);
      expect(r).toBeGreaterThanOrEqual(last);
      last = r;
    }
    const shrinkFrom = BLAST_GROW_SECONDS + BLAST_HOLD_SECONDS;
    for (let i = 1; i < steps; i++) {
      const r = blastRadius(shrinkFrom + (BLAST_SHRINK_SECONDS * i) / steps, BLAST_RADIUS);
      expect(r).toBeLessThanOrEqual(last);
      last = r;
    }
  });

  it('swells fast at first: over half its size a third of the way through growing', () => {
    expect(blastRadius(BLAST_GROW_SECONDS / 3, BLAST_RADIUS)).toBeGreaterThan(BLAST_RADIUS / 2);
  });

  it('stays within its full size and scales with it', () => {
    for (let age = 0; age <= BLAST_SECONDS; age += 0.01) {
      const r = blastRadius(age, 30);
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThanOrEqual(30);
      expect(blastRadius(age, 60)).toBeCloseTo(r * 2);
    }
  });
});

describe('blastOver', () => {
  it('is true from the end of the blast on', () => {
    expect(blastOver(0)).toBe(false);
    expect(blastOver(BLAST_SECONDS - 0.001)).toBe(false);
    expect(blastOver(BLAST_SECONDS)).toBe(true);
  });

  it('adds up the three stages', () => {
    expect(BLAST_SECONDS).toBeCloseTo(BLAST_GROW_SECONDS + BLAST_HOLD_SECONDS + BLAST_SHRINK_SECONDS);
  });
});

describe('inBlast', () => {
  it('catches a threat whose edge the blast reaches', () => {
    expect(inBlast(100, 100, 40, 100, 100, 5)).toBe(true);
    expect(inBlast(100, 100, 40, 145, 100, 5)).toBe(true);
    expect(inBlast(100, 100, 40, 146, 100, 5)).toBe(false);
    expect(inBlast(100, 100, 40, 130, 130, 5)).toBe(true);
    expect(inBlast(100, 100, 40, 133, 133, 5)).toBe(false);
  });

  it('hits nothing when the blast has no size', () => {
    expect(inBlast(100, 100, 0, 100, 100, 5)).toBe(false);
    expect(inBlast(100, 100, -3, 100, 100, 5)).toBe(false);
  });

  it('follows the blast as it grows and shrinks', () => {
    const hit = (age: number) => inBlast(0, 0, blastRadius(age, BLAST_RADIUS), BLAST_RADIUS * 0.9, 0, 0);
    expect(hit(0.01)).toBe(false);
    expect(hit(BLAST_GROW_SECONDS)).toBe(true);
    expect(hit(BLAST_SECONDS - 0.05)).toBe(false);
  });
});

describe('chain scoring', () => {
  it('counts the cannon\'s own blast as x1 and each link one more', () => {
    expect(chainMultiplier(1)).toBe(1);
    expect(chainMultiplier(2)).toBe(2);
    expect(chainMultiplier(5)).toBe(5);
  });

  it('never rises past the cap or falls below one', () => {
    expect(chainMultiplier(MAX_CHAIN)).toBe(MAX_CHAIN);
    expect(chainMultiplier(MAX_CHAIN + 10)).toBe(MAX_CHAIN);
    expect(chainMultiplier(0)).toBe(1);
    expect(chainMultiplier(-4)).toBe(1);
  });

  it('never falls as the chain goes on', () => {
    for (let level = 1; level < MAX_CHAIN + 5; level++) expect(chainMultiplier(level + 1)).toBeGreaterThanOrEqual(chainMultiplier(level));
  });

  it('multiplies a kind\'s points by the chain', () => {
    expect(killPoints('meteor', 1)).toBe(THREAT_POINTS.meteor);
    expect(killPoints('dart', 3)).toBe(THREAT_POINTS.dart * 3);
    expect(killPoints('carrier', MAX_CHAIN + 3)).toBe(THREAT_POINTS.carrier * MAX_CHAIN);
  });

  it('values the harder threats more', () => {
    expect(THREAT_POINTS.splitter).toBeGreaterThan(THREAT_POINTS.meteor);
    expect(THREAT_POINTS.dart).toBeGreaterThan(THREAT_POINTS.splitter);
    expect(THREAT_POINTS.carrier).toBeGreaterThan(THREAT_POINTS.dart);
  });
});

describe('waveBonus', () => {
  it('pays for each standing dome and each point of charge left', () => {
    expect(waveBonus(5, 100)).toEqual({ domes: 5 * DOME_BONUS, charge: 100 * CHARGE_BONUS, total: 5 * DOME_BONUS + 100 * CHARGE_BONUS });
    expect(waveBonus(2, 0)).toEqual({ domes: 2 * DOME_BONUS, charge: 0, total: 2 * DOME_BONUS });
  });

  it('counts whole points of charge only, and never goes negative', () => {
    expect(waveBonus(1, 37.9).charge).toBe(37 * CHARGE_BONUS);
    expect(waveBonus(0, -5)).toEqual({ domes: 0, charge: 0, total: 0 });
  });
});

describe('sparesEarned', () => {
  it('earns one each time the score passes a milestone', () => {
    expect(sparesEarned(0, REBUILD_EVERY - 1)).toBe(0);
    expect(sparesEarned(REBUILD_EVERY - 1, REBUILD_EVERY)).toBe(1);
    expect(sparesEarned(REBUILD_EVERY, REBUILD_EVERY + 10)).toBe(0);
    expect(sparesEarned(REBUILD_EVERY - 1, REBUILD_EVERY * 3 + 1)).toBe(3);
  });

  it('adds up the same however the points arrive', () => {
    let score = 0;
    let spares = 0;
    for (const points of [25, 3000, 990, 40, 9000, 60]) {
      spares += sparesEarned(score, score + points);
      score += points;
    }
    expect(spares).toBe(Math.floor(score / REBUILD_EVERY));
  });

  it('never takes one back', () => {
    expect(sparesEarned(REBUILD_EVERY * 2, REBUILD_EVERY)).toBe(0);
  });
});

describe('interceptor flight', () => {
  const head = { x: TOWER_X, y: TOWER_HEAD_Y };

  it('takes distance over speed', () => {
    expect(travelTime(head, { x: TOWER_X + 300, y: TOWER_HEAD_Y - 400 }, 500)).toBeCloseTo(1);
    expect(travelTime(head, head, INTERCEPTOR_SPEED)).toBe(0);
  });

  it('takes longer to reach further', () => {
    expect(travelTime(head, { x: 40, y: 80 }, INTERCEPTOR_SPEED)).toBeGreaterThan(travelTime(head, { x: 380, y: 400 }, INTERCEPTOR_SPEED));
  });

  it('reaches any corner of the sky in about a second', () => {
    for (const x of [RETICLE_BOUNDS.left, RETICLE_BOUNDS.right]) {
      expect(travelTime(head, { x, y: RETICLE_BOUNDS.top }, INTERCEPTOR_SPEED)).toBeLessThan(1);
    }
  });

  it('outruns the fastest threat', () => {
    expect(INTERCEPTOR_SPEED).toBeGreaterThan(MAX_SPEED * DART_SPEED_FACTOR * 1.2);
  });

  it('flies in a straight line and stops at its mark', () => {
    const to = { x: 100, y: 62 };
    const duration = travelTime(head, to, INTERCEPTOR_SPEED);
    expect(shotPosition(head, to, 0, duration)).toEqual(head);
    const mid = shotPosition(head, to, duration / 2, duration);
    expect(mid.x).toBeCloseTo((head.x + to.x) / 2);
    expect(mid.y).toBeCloseTo((head.y + to.y) / 2);
    expect(shotPosition(head, to, duration, duration)).toEqual(to);
    expect(shotPosition(head, to, duration * 3, duration)).toEqual(to);
    expect(shotPosition(head, head, 0, 0)).toEqual(head);
  });
});

describe('velocityToward', () => {
  it('has the asked speed and points at the target', () => {
    const v = velocityToward({ x: 0, y: 0 }, { x: 30, y: 40 }, 100);
    expect(v.x).toBeCloseTo(60);
    expect(v.y).toBeCloseTo(80);
    expect(Math.hypot(v.x, v.y)).toBeCloseTo(100);
  });

  it('falls straight down when already there', () => {
    expect(velocityToward({ x: 5, y: 5 }, { x: 5, y: 5 }, 70)).toEqual({ x: 0, y: 70 });
  });
});

describe('forkSplitter', () => {
  const at = { x: 300, y: 200 };

  it('makes one fragment per target, each flying straight for it at the given speed', () => {
    const targets = [0, 3, TOWER_TARGET];
    const fragments = forkSplitter(at, targets, 90);
    expect(fragments.map((f) => f.target)).toEqual(targets);
    for (const f of fragments) {
      expect(Math.hypot(f.vx, f.vy)).toBeCloseTo(90);
      const goal = targetPoint(f.target);
      // Flying along its velocity for the right time lands it on the target.
      const seconds = Math.hypot(goal.x - at.x, goal.y - at.y) / 90;
      expect(at.x + f.vx * seconds).toBeCloseTo(goal.x);
      expect(at.y + f.vy * seconds).toBeCloseTo(goal.y);
    }
  });

  it('sends every fragment downward from above the field', () => {
    const all = Array.from({ length: DOME_COUNT + 1 }, (_, t) => t);
    for (const f of forkSplitter(at, all, 60)) expect(f.vy).toBeGreaterThan(0);
  });

  it('spreads fragments with different targets apart', () => {
    const [a, b] = forkSplitter(at, [0, 4], 60);
    expect(a.vx).toBeLessThan(0);
    expect(b.vx).toBeGreaterThan(0);
  });

  it('makes nothing from no targets', () => {
    expect(forkSplitter(at, [], 60)).toEqual([]);
  });
});

describe('clampAim', () => {
  it('leaves a point inside the box alone', () => {
    expect(clampAim(400, 300)).toEqual({ x: 400, y: 300 });
  });

  it('pulls a point outside back to the edge', () => {
    expect(clampAim(-50, -50)).toEqual({ x: RETICLE_BOUNDS.left, y: RETICLE_BOUNDS.top });
    expect(clampAim(5000, 5000)).toEqual({ x: RETICLE_BOUNDS.right, y: RETICLE_BOUNDS.bottom });
  });

  it('keeps blasts off the ground', () => {
    expect(RETICLE_BOUNDS.bottom + BLAST_RADIUS).toBeLessThan(GROUND_Y);
  });
});

describe('reticleSpeed', () => {
  it('starts slow and builds to full speed while held', () => {
    expect(reticleSpeed(0)).toBe(RETICLE_SPEED_MIN);
    expect(reticleSpeed(RETICLE_ACCEL_SECONDS / 2)).toBeCloseTo((RETICLE_SPEED_MIN + RETICLE_SPEED_MAX) / 2);
    expect(reticleSpeed(RETICLE_ACCEL_SECONDS)).toBe(RETICLE_SPEED_MAX);
    expect(reticleSpeed(10)).toBe(RETICLE_SPEED_MAX);
    expect(reticleSpeed(-1)).toBe(RETICLE_SPEED_MIN);
  });
});

describe('charge tuning', () => {
  it('holds a whole number of shots', () => {
    expect(MAX_CHARGE % SHOT_COST).toBe(0);
    expect(MAX_CHARGE / SHOT_COST).toBeGreaterThanOrEqual(3);
  });

  it('runs dry under a held trigger', () => {
    expect(SHOT_COST / FIRE_COOLDOWN).toBeGreaterThan(CHARGE_REGEN);
  });
});
