import { describe, expect, it } from 'vitest';
import { BOARDS, PAR_SECONDS_PER_TILE, POINTS_PER_TILE, SECONDS_PER_TILE, SPEED_POINTS, START_SECONDS, TIDY_POINTS_PER_TILE } from './config';
import { boardScore, boardSize, formatClock, isTidy, speedBonus, tidyBonus, timeBonus } from './scoring';
import { TROPHIES } from './trophies';

describe('boardSize', () => {
  it('follows the list and then repeats the last board', () => {
    expect(boardSize(0)).toEqual(BOARDS[0]);
    expect(boardSize(BOARDS.length - 1)).toEqual(BOARDS[BOARDS.length - 1]);
    expect(boardSize(BOARDS.length + 20)).toEqual(BOARDS[BOARDS.length - 1]);
    expect(boardSize(-3)).toEqual(BOARDS[0]);
  });

  it('never gets smaller as the run goes on', () => {
    for (let i = 1; i < BOARDS.length; i++) {
      expect(BOARDS[i].cols * BOARDS[i].rows).toBeGreaterThan(BOARDS[i - 1].cols * BOARDS[i - 1].rows);
    }
  });
});

describe('timeBonus', () => {
  it('grows with the board that comes next', () => {
    expect(timeBonus(36)).toBe(Math.round(36 * SECONDS_PER_TILE));
    expect(timeBonus(64)).toBeGreaterThan(timeBonus(36));
  });

  it('is never negative', () => {
    expect(timeBonus(0)).toBe(0);
    expect(timeBonus(-10)).toBe(0);
  });

  it('starts a run with a workable clock', () => {
    expect(START_SECONDS).toBeGreaterThan(0);
  });
});

describe('speedBonus', () => {
  const tiles = 25;
  const par = Math.floor(tiles * PAR_SECONDS_PER_TILE);

  it('pays for each whole second under par', () => {
    expect(speedBonus(tiles, 0)).toBe(par * SPEED_POINTS);
    expect(speedBonus(tiles, par - 1)).toBe(SPEED_POINTS);
    expect(speedBonus(tiles, par - 0.1)).toBe(SPEED_POINTS);
  });

  it('pays nothing at par or slower', () => {
    expect(speedBonus(tiles, par)).toBe(0);
    expect(speedBonus(tiles, par + 500)).toBe(0);
  });

  it('treats a negative time as no time at all', () => {
    expect(speedBonus(tiles, -5)).toBe(speedBonus(tiles, 0));
  });
});

describe('tidyBonus', () => {
  const tiles = 36;
  const full = tiles * TIDY_POINTS_PER_TILE;

  it('pays in full at par or under', () => {
    expect(tidyBonus(tiles, 20, 20)).toBe(full);
    expect(tidyBonus(tiles, 18, 20)).toBe(full);
  });

  it('pays a share above par, less the more turns were used', () => {
    expect(tidyBonus(tiles, 40, 20)).toBe(full / 2);
    expect(tidyBonus(tiles, 80, 20)).toBe(full / 4);
    expect(tidyBonus(tiles, 21, 20)).toBeLessThan(full);
    expect(tidyBonus(tiles, 10_000, 20)).toBeGreaterThanOrEqual(0);
  });

  it('never divides by zero', () => {
    expect(tidyBonus(tiles, 0, 0)).toBe(full);
    expect(tidyBonus(tiles, 5, 0)).toBe(0);
  });

  it('knows a tidy solve', () => {
    expect(isTidy(20, 20)).toBe(true);
    expect(isTidy(19, 20)).toBe(true);
    expect(isTidy(21, 20)).toBe(false);
  });
});

describe('boardScore', () => {
  it('adds the size, the speed and the tidiness', () => {
    const tiles = 25;
    const result = { tiles, seconds: 10, turns: 30, par: 15 };
    expect(boardScore(result)).toBe(tiles * POINTS_PER_TILE + speedBonus(tiles, 10) + tidyBonus(tiles, 30, 15));
  });

  it('always pays at least the size of the board', () => {
    expect(boardScore({ tiles: 25, seconds: 9999, turns: 9999, par: 1 })).toBeGreaterThanOrEqual(25 * POINTS_PER_TILE);
  });

  it('rewards being faster and using fewer turns', () => {
    const base = { tiles: 49, seconds: 40, turns: 60, par: 30 };
    expect(boardScore({ ...base, seconds: 20 })).toBeGreaterThan(boardScore(base));
    expect(boardScore({ ...base, turns: 40 })).toBeGreaterThan(boardScore(base));
  });

  it('pays more for a perfect bigger board than a perfect smaller one', () => {
    const perfect = (tiles: number) => boardScore({ tiles, seconds: 0, turns: 1, par: 1 });
    for (let i = 1; i < BOARDS.length; i++) {
      expect(perfect(BOARDS[i].cols * BOARDS[i].rows)).toBeGreaterThan(perfect(BOARDS[i - 1].cols * BOARDS[i - 1].rows));
    }
  });

  it('is a whole number', () => {
    expect(Number.isInteger(boardScore({ tiles: 49, seconds: 12.7, turns: 37, par: 31 }))).toBe(true);
  });
});

describe('formatClock', () => {
  it('writes minutes and seconds, rounding up', () => {
    expect(formatClock(83)).toBe('1:23');
    expect(formatClock(59.2)).toBe('1:00');
    expect(formatClock(9.01)).toBe('0:10');
    expect(formatClock(0.4)).toBe('0:01');
  });

  it('stops at zero', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(-3)).toBe('0:00');
  });
});

describe('trophies', () => {
  it('has at most four, with the run trophy within reach of the board list', () => {
    expect(TROPHIES.length).toBeLessThanOrEqual(4);
    const run = TROPHIES.find((t) => t.id === 'circuit.run');
    expect(run?.threshold).toBeGreaterThan(1);
  });
});
