import { afterEach, describe, expect, it, vi } from 'vitest';
import { bestRecords, bestTimes, formatTime, parseBestTimes, withTime } from './best-times';
import { installMemoryStorage } from './test-utils';

const IDS = ['easy', 'medium', 'hard'] as const;
type Id = (typeof IDS)[number];

afterEach(() => vi.unstubAllGlobals());

describe('parseBestTimes', () => {
  it('keeps whole-second times for known ids and drops the rest', () => {
    expect(parseBestTimes({ easy: 42.9, medium: 'fast', hard: -1, expert: 3 }, IDS)).toEqual({ easy: 42 });
    expect(parseBestTimes({ easy: 0, hard: 310 }, IDS)).toEqual({ easy: 0, hard: 310 });
    expect(parseBestTimes({ hard: Infinity, medium: NaN }, IDS)).toEqual({});
  });

  it('reads anything that is not an object as no times', () => {
    expect(parseBestTimes(null, IDS)).toEqual({});
    expect(parseBestTimes([1, 2], IDS)).toEqual({});
    expect(parseBestTimes('easy', IDS)).toEqual({});
    expect(parseBestTimes(undefined, IDS)).toEqual({});
  });
});

describe('withTime', () => {
  it('sets a first time, and only a faster one replaces it', () => {
    const first = withTime<Id>({}, 'easy', 50);
    expect(first).toEqual({ times: { easy: 50 }, isBest: true });
    expect(withTime(first.times, 'easy', 61).isBest).toBe(false);
    expect(withTime(first.times, 'easy', 50).isBest).toBe(false);
    expect(withTime(first.times, 'easy', 49.5)).toEqual({ times: { easy: 49 }, isBest: true });
  });

  it('keeps each difficulty apart', () => {
    expect(withTime<Id>({ easy: 50 }, 'hard', 300)).toEqual({ times: { easy: 50, hard: 300 }, isBest: true });
  });

  it('counts a time below zero as zero', () => {
    expect(withTime<Id>({}, 'easy', -3)).toEqual({ times: { easy: 0 }, isBest: true });
  });

  it('does not change the times it was given', () => {
    const old = { easy: 50 };
    withTime<Id>(old, 'easy', 10);
    withTime<Id>(old, 'medium', 80);
    expect(old).toEqual({ easy: 50 });
  });

  it('hands back the same times when nothing was beaten', () => {
    const old = { easy: 50 };
    expect(withTime<Id>(old, 'easy', 70).times).toBe(old);
  });
});

describe('formatTime', () => {
  it('shows minutes and two-digit seconds', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(9.9)).toBe('0:09');
    expect(formatTime(83)).toBe('1:23');
    expect(formatTime(600.9)).toBe('10:00');
    expect(formatTime(3600)).toBe('60:00');
    expect(formatTime(-4)).toBe('0:00');
  });
});

describe('bestTimes', () => {
  it('loads nothing when nothing is saved or storage is unavailable', () => {
    const best = bestTimes('demo:best-times', IDS);
    expect(best.load()).toEqual({});
    installMemoryStorage();
    expect(best.load()).toEqual({});
  });

  it('loads times saved earlier under the same key, cleaned up', () => {
    installMemoryStorage({ 'gh-arcade:demo:best-times': '{"easy":42,"hard":310.6,"expert":5,"medium":"x"}' });
    expect(bestTimes('demo:best-times', IDS).load()).toEqual({ easy: 42, hard: 310 });
  });

  it('reads broken saved data as no times', () => {
    installMemoryStorage({ 'gh-arcade:demo:best-times': '[1,2' });
    expect(bestTimes('demo:best-times', IDS).load()).toEqual({});
  });

  it('saves a new best as a plain object of seconds and says so', () => {
    const storage = installMemoryStorage({ 'gh-arcade:demo:best-times': '{"easy":42}' });
    const best = bestTimes('demo:best-times', IDS);
    expect(best.save('hard', 300.7)).toBe(true);
    expect(JSON.parse(storage.data.get('gh-arcade:demo:best-times')!)).toEqual({ easy: 42, hard: 300 });
    expect(best.save('easy', 41)).toBe(true);
    expect(best.load()).toEqual({ easy: 41, hard: 300 });
  });

  it('leaves storage alone when the time is no better', () => {
    const storage = installMemoryStorage({ 'gh-arcade:demo:best-times': '{"easy":42}' });
    const best = bestTimes('demo:best-times', IDS);
    expect(best.save('easy', 42)).toBe(false);
    expect(best.save('easy', 99)).toBe(false);
    expect(storage.data.get('gh-arcade:demo:best-times')).toBe('{"easy":42}');
  });

  it('keeps two games apart by key', () => {
    installMemoryStorage();
    const a = bestTimes('a:best-times', IDS);
    const b = bestTimes('b:best-times', IDS);
    a.save('easy', 10);
    expect(b.load()).toEqual({});
    expect(a.parse({ easy: 3.2, nope: 1 })).toEqual({ easy: 3 });
  });
});

describe('bestRecords', () => {
  it('keeps lower whole-second values and leaves missing entries omitted', () => {
    const storage = installMemoryStorage({ 'gh-arcade:demo:best-times': '{"easy":42.9,"medium":-1,"expert":5}' });
    const best = bestRecords('demo:best-times', IDS, 'lower');
    expect(best.load()).toEqual({ easy: 42 });
    expect(best.parse({ easy: 0, medium: Infinity, hard: NaN, expert: 1 })).toEqual({ easy: 0 });
    expect(best.save('easy', 42.5)).toBe(false);
    expect(best.save('easy', 50)).toBe(false);
    expect(storage.data.get('gh-arcade:demo:best-times')).toBe('{"easy":42.9,"medium":-1,"expert":5}');
    expect(best.save('hard', -3)).toBe(true);
    expect(storage.data.get('gh-arcade:demo:best-times')).toBe('{"easy":42,"hard":0}');
  });

  it('keeps higher finite positive values and fills missing entries with zero', () => {
    const storage = installMemoryStorage({ 'gh-arcade:demo:best-scores': '{"easy":12.5,"medium":"x","expert":9}' });
    const best = bestRecords('demo:best-scores', IDS, 'higher');
    expect(best.load()).toEqual({ easy: 12.5, medium: 0, hard: 0 });
    expect(best.parse({ easy: 0, medium: -5, hard: Infinity, extra: 7 })).toEqual({ easy: 0, medium: 0, hard: 0 });
    expect(best.save('medium', 0)).toBe(false);
    expect(best.save('medium', -4)).toBe(false);
    expect(best.save('easy', 12.5)).toBe(false);
    expect(best.save('easy', 10)).toBe(false);
    expect(storage.data.get('gh-arcade:demo:best-scores')).toBe('{"easy":12.5,"medium":"x","expert":9}');
    expect(best.save('easy', 12.75)).toBe(true);
    expect(storage.data.get('gh-arcade:demo:best-scores')).toBe('{"easy":12.75,"medium":0,"hard":0}');
  });

  it('reads malformed saves according to direction', () => {
    installMemoryStorage({
      'gh-arcade:demo:best-times': '[1,2',
      'gh-arcade:demo:best-scores': '[1,2',
    });
    const times = bestRecords('demo:best-times', IDS, 'lower');
    const scores = bestRecords('demo:best-scores', IDS, 'higher');
    expect(times.load()).toEqual({});
    expect(scores.load()).toEqual({ easy: 0, medium: 0, hard: 0 });
    for (const bad of [null, undefined, 7, 'x', []]) {
      expect(times.parse(bad)).toEqual({});
      expect(scores.parse(bad)).toEqual({ easy: 0, medium: 0, hard: 0 });
    }
  });
});
