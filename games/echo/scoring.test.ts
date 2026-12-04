import { describe, expect, it } from 'vitest';
import { MODES, STEP_ROUND_SCALE } from './config';
import { clearBonus, perfectBonus, roundTotal, stepPoints } from './scoring';

const { classic, blitz } = MODES;

describe('stepPoints', () => {
  it('is the mode value in round 1', () => {
    expect(stepPoints(classic, 1)).toBe(classic.stepPoints);
    expect(stepPoints(blitz, 1)).toBe(blitz.stepPoints);
  });

  it('grows with the round', () => {
    expect(stepPoints(classic, 5)).toBe(Math.round(classic.stepPoints * (1 + 4 * STEP_ROUND_SCALE)));
    for (let round = 1; round < 60; round++) expect(stepPoints(classic, round + 1)).toBeGreaterThan(stepPoints(classic, round));
  });

  it('is always a whole number', () => {
    for (let round = 1; round < 60; round++) {
      expect(Number.isInteger(stepPoints(classic, round))).toBe(true);
      expect(Number.isInteger(stepPoints(blitz, round))).toBe(true);
    }
  });

  it('pays more in Blitz', () => {
    for (let round = 1; round < 30; round++) expect(stepPoints(blitz, round)).toBeGreaterThan(stepPoints(classic, round));
  });

  it('treats a bad round number as the first', () => {
    expect(stepPoints(classic, 0)).toBe(classic.stepPoints);
    expect(stepPoints(classic, -2)).toBe(classic.stepPoints);
  });
});

describe('clearBonus', () => {
  it('is the mode bonus times the round', () => {
    expect(clearBonus(classic, 1)).toBe(classic.clearBonus);
    expect(clearBonus(classic, 7)).toBe(classic.clearBonus * 7);
    expect(clearBonus(blitz, 3)).toBe(blitz.clearBonus * 3);
    expect(clearBonus(classic, 0)).toBe(classic.clearBonus);
  });
});

describe('perfectBonus', () => {
  it('is paid per step of the sequence', () => {
    expect(perfectBonus(classic, 4)).toBe(classic.perfectPerStep * 4);
    expect(perfectBonus(blitz, 10)).toBe(blitz.perfectPerStep * 10);
    expect(perfectBonus(classic, 0)).toBe(0);
    expect(perfectBonus(classic, -1)).toBe(0);
  });
});

describe('roundTotal', () => {
  it('adds the steps, the clear bonus and the perfect bonus', () => {
    expect(roundTotal(classic, 1, 2, false)).toBe(classic.stepPoints * 2 + classic.clearBonus);
    expect(roundTotal(classic, 1, 2, true)).toBe(classic.stepPoints * 2 + classic.clearBonus + classic.perfectPerStep * 2);
  });

  it('makes a perfect round worth more, and later rounds worth more', () => {
    for (let round = 1; round < 20; round++) {
      const length = classic.startLength + round - 1;
      expect(roundTotal(classic, round, length, true)).toBeGreaterThan(roundTotal(classic, round, length, false));
      expect(roundTotal(classic, round + 1, length + 1, false)).toBeGreaterThan(roundTotal(classic, round, length, false));
    }
  });
});
