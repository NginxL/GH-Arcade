import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, DIFFICULTY_ORDER, SPEED_TROPHY_SECONDS } from './config';
import { formatTime, parseBestTimes, winScore, withTime } from './scoring';
import { TROPHIES } from './trophies';

describe('scores', () => {
  it('rewards speed down to the par time, then only the base', () => {
    const d = DIFFICULTIES.easy;
    expect(winScore(d, 0)).toBe(d.base + d.par * d.perSecond);
    expect(winScore(d, d.par - 9.3)).toBe(d.base + 10 * d.perSecond);
    expect(winScore(d, d.par + 500)).toBe(d.base);
  });

  it('scores any solve on a larger puzzle above every solve on a smaller one', () => {
    for (let i = 1; i < DIFFICULTY_ORDER.length; i++) {
      expect(winScore(DIFFICULTIES[DIFFICULTY_ORDER[i]], 99999)).toBeGreaterThan(winScore(DIFFICULTIES[DIFFICULTY_ORDER[i - 1]], 0));
    }
  });

  it('always scores something', () => {
    for (const id of DIFFICULTY_ORDER) expect(winScore(DIFFICULTIES[id], 99999)).toBeGreaterThan(0);
  });
});

describe('best times', () => {
  it('keeps the first time and any faster one', () => {
    const first = withTime({}, 'easy', 42.9);
    expect(first).toEqual({ times: { easy: 42 }, isBest: true });
    expect(withTime(first.times, 'easy', 50).isBest).toBe(false);
    expect(withTime(first.times, 'easy', 42).isBest).toBe(false);
    expect(withTime(first.times, 'easy', 30)).toEqual({ times: { easy: 30 }, isBest: true });
  });

  it('keeps the difficulties apart', () => {
    expect(withTime({ easy: 20 }, 'hard', 900)).toEqual({ times: { easy: 20, hard: 900 }, isBest: true });
  });

  it('drops saved values that are not times', () => {
    expect(parseBestTimes({ easy: 31.7, medium: 'fast', hard: -4, other: 9 })).toEqual({ easy: 31 });
    expect(parseBestTimes(null)).toEqual({});
    expect(parseBestTimes([1, 2])).toEqual({});
  });

  it('writes times as minutes and seconds', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(83)).toBe('1:23');
    expect(formatTime(600.9)).toBe('10:00');
    expect(formatTime(-5)).toBe('0:00');
  });
});

describe('the trophies', () => {
  it('describe the speed goal with the number the game uses', () => {
    const speed = TROPHIES.find((t) => t.id === 'nonogram.speed');
    expect(speed?.description).toContain(`${SPEED_TROPHY_SECONDS / 60} minutes`);
  });
});
