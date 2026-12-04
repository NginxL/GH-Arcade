import { describe, expect, it } from 'vitest';
import { DOME_COUNT, DOME_HIT_RADIUS, DOME_XS, GROUND_Y, TOWER_HEAD_Y, TOWER_HIT_RADIUS, TOWER_TARGET, TOWER_X } from './config';
import { domeAt, hitsTower, isTarget, rebuildIndex, retarget, standing, targetPoint } from './field';

const ALL = [true, true, true, true, true];
const NONE = [false, false, false, false, false];

describe('layout', () => {
  it('has five domes in a row, evenly spaced, with the spire over the middle one', () => {
    expect(DOME_COUNT).toBe(5);
    const gaps = DOME_XS.slice(1).map((x, i) => x - DOME_XS[i]);
    expect(new Set(gaps).size).toBe(1);
    expect(DOME_XS[2]).toBe(TOWER_X);
    expect(TOWER_HEAD_Y).toBeLessThan(GROUND_Y);
  });

  it('keeps neighbouring domes from sharing a hit', () => {
    expect(DOME_XS[1] - DOME_XS[0]).toBeGreaterThan(DOME_HIT_RADIUS * 2);
  });
});

describe('isTarget', () => {
  it('accepts every dome and the spire, and nothing else', () => {
    for (let t = 0; t <= TOWER_TARGET; t++) expect(isTarget(t)).toBe(true);
    expect(isTarget(-1)).toBe(false);
    expect(isTarget(TOWER_TARGET + 1)).toBe(false);
    expect(isTarget(1.5)).toBe(false);
  });
});

describe('targetPoint', () => {
  it('is the base of a dome on the ground', () => {
    DOME_XS.forEach((x, i) => expect(targetPoint(i)).toEqual({ x, y: GROUND_Y }));
  });

  it('is the emitter for the spire', () => {
    expect(targetPoint(TOWER_TARGET)).toEqual({ x: TOWER_X, y: TOWER_HEAD_Y });
  });
});

describe('retarget', () => {
  it('leaves a standing dome and the spire alone', () => {
    for (let t = 0; t < DOME_COUNT; t++) expect(retarget(t, ALL)).toBe(t);
    expect(retarget(TOWER_TARGET, NONE)).toBe(TOWER_TARGET);
  });

  it('turns on the nearest standing dome when its own is lost', () => {
    expect(retarget(0, [false, false, true, true, true])).toBe(2);
    expect(retarget(4, [true, false, false, true, false])).toBe(3);
    expect(retarget(1, [true, false, false, false, true])).toBe(0);
  });

  it('takes the left one when two are as near', () => {
    expect(retarget(2, [true, true, false, true, true])).toBe(1);
  });

  it('always gives a standing dome while one stands', () => {
    for (let mask = 1; mask < 1 << DOME_COUNT; mask++) {
      const alive = Array.from({ length: DOME_COUNT }, (_, i) => (mask & (1 << i)) !== 0);
      for (let t = 0; t < DOME_COUNT; t++) expect(alive[retarget(t, alive)]).toBe(true);
    }
  });

  it('gives the target back when nothing stands', () => {
    expect(retarget(3, NONE)).toBe(3);
  });
});

describe('domeAt', () => {
  it('finds the dome a landing destroys', () => {
    expect(domeAt(DOME_XS[1], ALL)).toBe(1);
    expect(domeAt(DOME_XS[3] + DOME_HIT_RADIUS, ALL)).toBe(3);
    expect(domeAt(DOME_XS[3] - DOME_HIT_RADIUS, ALL)).toBe(3);
  });

  it('misses between domes and off the ends', () => {
    expect(domeAt((DOME_XS[0] + DOME_XS[1]) / 2, ALL)).toBe(-1);
    expect(domeAt(DOME_XS[0] - DOME_HIT_RADIUS - 1, ALL)).toBe(-1);
  });

  it('ignores rubble', () => {
    expect(domeAt(DOME_XS[2], [true, true, false, true, true])).toBe(-1);
  });
});

describe('hitsTower', () => {
  it('is a circle around the emitter, widened by the threat', () => {
    expect(hitsTower(TOWER_X, TOWER_HEAD_Y, 0)).toBe(true);
    expect(hitsTower(TOWER_X + TOWER_HIT_RADIUS, TOWER_HEAD_Y, 0)).toBe(true);
    expect(hitsTower(TOWER_X + TOWER_HIT_RADIUS + 1, TOWER_HEAD_Y, 0)).toBe(false);
    expect(hitsTower(TOWER_X + TOWER_HIT_RADIUS + 5, TOWER_HEAD_Y, 6)).toBe(true);
    expect(hitsTower(TOWER_X, TOWER_HEAD_Y - TOWER_HIT_RADIUS - 7, 6)).toBe(false);
  });

  it('is reached by a threat flying at the spire before the ground', () => {
    const p = targetPoint(TOWER_TARGET);
    expect(hitsTower(p.x, p.y, 1)).toBe(true);
  });
});

describe('rebuildIndex', () => {
  it('is -1 when every dome stands', () => {
    expect(rebuildIndex(ALL)).toBe(-1);
  });

  it('picks the lost dome nearest the middle', () => {
    expect(rebuildIndex(NONE)).toBe(2);
    expect(rebuildIndex([false, true, true, true, false])).toBe(0);
    expect(rebuildIndex([false, false, true, true, true])).toBe(1);
    expect(rebuildIndex([true, true, true, false, false])).toBe(3);
  });

  it('takes the left one when two are as near', () => {
    expect(rebuildIndex([true, false, true, false, true])).toBe(1);
  });
});

describe('standing', () => {
  it('counts the domes left', () => {
    expect(standing(ALL)).toBe(5);
    expect(standing([true, false, true, false, false])).toBe(2);
    expect(standing(NONE)).toBe(0);
  });
});
