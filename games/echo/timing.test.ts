import { describe, expect, it } from 'vitest';
import { LEAD_IN_MS, LIT_FRACTION, MODES, PAD_FADE_MS, PERFECT_BASE_MS, PERFECT_STEP_MS } from './config';
import { isPerfect, litMs, perfectBudgetMs, playbackAt, playbackMs, stepMs } from './timing';
import { MAX_FRAME_MS } from '../../shared/frame';

describe('stepMs', () => {
  it('starts at the mode speed', () => {
    expect(stepMs(MODES.classic, 1)).toBe(MODES.classic.stepMs);
    expect(stepMs(MODES.blitz, 1)).toBe(MODES.blitz.stepMs);
  });

  it('never gets slower from one round to the next, and does get faster', () => {
    for (const rules of Object.values(MODES)) {
      for (let round = 1; round < 80; round++) expect(stepMs(rules, round + 1)).toBeLessThanOrEqual(stepMs(rules, round));
      expect(stepMs(rules, 2)).toBeLessThan(stepMs(rules, 1));
    }
  });

  it('stops at the floor', () => {
    for (const rules of Object.values(MODES)) {
      expect(stepMs(rules, 500)).toBe(rules.stepFloorMs);
      for (let round = 1; round < 80; round++) expect(stepMs(rules, round)).toBeGreaterThanOrEqual(rules.stepFloorMs);
    }
  });

  it('plays Blitz faster than Classic in every round', () => {
    for (let round = 1; round < 40; round++) expect(stepMs(MODES.blitz, round)).toBeLessThan(stepMs(MODES.classic, round));
  });

  it('treats a bad round number as the first', () => {
    expect(stepMs(MODES.classic, 0)).toBe(MODES.classic.stepMs);
    expect(stepMs(MODES.classic, -3)).toBe(MODES.classic.stepMs);
  });
});

describe('litMs', () => {
  it('is the lit share of a step', () => {
    expect(litMs(600)).toBe(Math.round(600 * LIT_FRACTION));
  });

  it('leaves a dark gap a repeated pad can be seen in, even at the fastest speed', () => {
    for (const rules of Object.values(MODES)) {
      const gap = rules.stepFloorMs - litMs(rules.stepFloorMs);
      // The pad has to fade out fully and stay dark for at least a frame before it lights again.
      expect(gap).toBeGreaterThanOrEqual(PAD_FADE_MS);
    }
  });

  it('keeps every step longer than the longest frame, so none can be skipped', () => {
    for (const rules of Object.values(MODES)) expect(rules.stepFloorMs).toBeGreaterThan(MAX_FRAME_MS * 2);
  });
});

describe('playbackAt', () => {
  const step = 400;
  const lit = litMs(step);

  it('waits through the lead-in', () => {
    expect(playbackAt(0, step, 3)).toEqual({ index: -1, lit: false, done: false });
    expect(playbackAt(LEAD_IN_MS - 1, step, 3)).toEqual({ index: -1, lit: false, done: false });
    expect(playbackAt(-500, step, 3)).toEqual({ index: -1, lit: false, done: false });
  });

  it('lights each step in turn, with a gap after it', () => {
    expect(playbackAt(LEAD_IN_MS, step, 3)).toEqual({ index: 0, lit: true, done: false });
    expect(playbackAt(LEAD_IN_MS + lit - 1, step, 3)).toEqual({ index: 0, lit: true, done: false });
    expect(playbackAt(LEAD_IN_MS + lit, step, 3)).toEqual({ index: 0, lit: false, done: false });
    expect(playbackAt(LEAD_IN_MS + step, step, 3)).toEqual({ index: 1, lit: true, done: false });
    expect(playbackAt(LEAD_IN_MS + step * 2 + lit + 5, step, 3)).toEqual({ index: 2, lit: false, done: false });
  });

  it('is done after the last step', () => {
    expect(playbackAt(LEAD_IN_MS + step * 3 - 1, step, 3).done).toBe(false);
    expect(playbackAt(LEAD_IN_MS + step * 3, step, 3)).toEqual({ index: 3, lit: false, done: true });
    expect(playbackAt(LEAD_IN_MS + step * 30, step, 3)).toEqual({ index: 3, lit: false, done: true });
    expect(playbackAt(playbackMs(step, 3), step, 3).done).toBe(true);
  });

  it('never goes backwards as time adds up', () => {
    let last = -1;
    for (let t = 0; t <= playbackMs(step, 5) + 100; t += 16) {
      const { index } = playbackAt(t, step, 5);
      expect(index).toBeGreaterThanOrEqual(last);
      expect(index - last).toBeLessThanOrEqual(1);
      last = index;
    }
    expect(last).toBe(5);
  });

  it('takes another lead-in', () => {
    expect(playbackAt(50, step, 2, 100)).toEqual({ index: -1, lit: false, done: false });
    expect(playbackAt(100, step, 2, 100)).toEqual({ index: 0, lit: true, done: false });
  });

  it('is done as soon as the lead-in ends when there is nothing to play', () => {
    expect(playbackAt(LEAD_IN_MS - 1, step, 0).done).toBe(false);
    expect(playbackAt(LEAD_IN_MS, step, 0)).toEqual({ index: 0, lit: false, done: true });
  });
});

describe('playbackMs', () => {
  it('is the lead-in plus every step', () => {
    expect(playbackMs(400, 5)).toBe(LEAD_IN_MS + 2000);
    expect(playbackMs(400, 0)).toBe(LEAD_IN_MS);
    expect(playbackMs(400, 5, 0)).toBe(2000);
  });
});

describe('perfect rounds', () => {
  it('allows a base plus a share for every step', () => {
    expect(perfectBudgetMs(0)).toBe(PERFECT_BASE_MS);
    expect(perfectBudgetMs(4)).toBe(PERFECT_BASE_MS + 4 * PERFECT_STEP_MS);
  });

  it('needs a clean round inside the budget', () => {
    const budget = perfectBudgetMs(6);
    expect(isPerfect(true, budget, 6)).toBe(true);
    expect(isPerfect(true, budget - 900, 6)).toBe(true);
    expect(isPerfect(true, budget + 1, 6)).toBe(false);
    expect(isPerfect(false, 10, 6)).toBe(false);
  });

  it('asks for less time than waiting out a step allows', () => {
    for (const rules of Object.values(MODES)) expect(PERFECT_STEP_MS).toBeLessThan(rules.inputMs);
  });
});
