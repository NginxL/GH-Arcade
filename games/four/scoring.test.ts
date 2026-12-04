import { describe, expect, it } from 'vitest';
import { DRAW_POINTS, LEVEL_MULT, MATCH_WINS, QUICK_BONUS, WIN_POINTS } from './config';
import { DISCS_EACH, drawPoints, earnsTrophies, firstMover, matchWinner, readBestRun, runDetail, winPoints } from './scoring';

describe('scoring', () => {
  it('gives each side half the board', () => {
    expect(DISCS_EACH).toBe(21);
  });

  it('pays more for a win in fewer moves', () => {
    expect(winPoints('easy', 4)).toBe(WIN_POINTS + 17 * QUICK_BONUS);
    expect(winPoints('easy', 4)).toBeGreaterThan(winPoints('easy', 5));
    expect(winPoints('easy', 12)).toBeGreaterThan(winPoints('easy', 20));
  });

  it('pays the base alone for a win with the last disc, and never less', () => {
    expect(winPoints('easy', 21)).toBe(WIN_POINTS);
    expect(winPoints('easy', 30)).toBe(WIN_POINTS);
  });

  it('pays more against a stronger CPU', () => {
    expect(winPoints('normal', 8)).toBe(winPoints('easy', 8) * LEVEL_MULT.normal);
    expect(winPoints('hard', 8)).toBe(winPoints('easy', 8) * LEVEL_MULT.hard);
    expect(winPoints('hard', 8)).toBeGreaterThan(winPoints('normal', 8));
    expect(winPoints('normal', 8)).toBeGreaterThan(winPoints('easy', 8));
  });

  it('pays a little for a draw, less than any win on the same level', () => {
    expect(drawPoints('easy')).toBe(DRAW_POINTS);
    for (const level of ['easy', 'normal', 'hard'] as const) {
      expect(drawPoints(level)).toBeGreaterThan(0);
      expect(drawPoints(level)).toBeLessThan(winPoints(level, 21));
    }
  });
});

describe('run bookkeeping', () => {
  it('counts wins towards trophies at normal strength and harder, not on easy', () => {
    expect(earnsTrophies('easy')).toBe(false);
    expect(earnsTrophies('normal')).toBe(true);
    expect(earnsTrophies('hard')).toBe(true);
  });

  it('alternates who moves first', () => {
    expect([0, 1, 2, 3].map((g) => firstMover(g))).toEqual([1, 2, 1, 2]);
    expect([0, 1, 2].map((g) => firstMover(g, 2))).toEqual([2, 1, 2]);
  });

  it('ends a two-player match at the winning tally', () => {
    expect(matchWinner([0, 0])).toBeNull();
    expect(matchWinner([MATCH_WINS - 1, MATCH_WINS - 1])).toBeNull();
    expect(matchWinner([MATCH_WINS, 1])).toBe(1);
    expect(matchWinner([0, MATCH_WINS])).toBe(2);
  });

  it('reads a saved best run, and treats anything else as none', () => {
    expect(readBestRun({ best: 4 })).toBe(4);
    expect(readBestRun({ best: 2.9 })).toBe(2);
    for (const bad of [null, undefined, 7, 'x', {}, { best: -1 }, { best: 'many' }, { best: NaN }]) expect(readBestRun(bad)).toBe(0);
  });

  it('words the end screen line', () => {
    expect(runDetail(0, 'CPU')).toBe('0 WINS VS THE CPU');
    expect(runDetail(1, 'HARD CPU')).toBe('1 WIN VS THE HARD CPU');
  });
});
