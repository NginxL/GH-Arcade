import { describe, expect, it } from 'vitest';
import { BOARDS, START_SECONDS } from './config';
import { clockRuns, nextBoardDue, runDetail, solveOutcome, tickClock } from './flow';
import { boardScore, timeBonus } from './scoring';

describe('clockRuns', () => {
  it('does not run before the first turn', () => {
    expect(clockRuns('play', false)).toBe(false);
  });

  it('runs once started and while a board is in play', () => {
    expect(clockRuns('play', true)).toBe(true);
  });

  it('stops during the solved sweep and after the run is over', () => {
    expect(clockRuns('sweep', true)).toBe(false);
    expect(clockRuns('over', true)).toBe(false);
  });
});

describe('tickClock', () => {
  it('counts the seconds down and the board time up', () => {
    const t = tickClock({ timeLeft: START_SECONDS, boardMs: 0 }, 250);
    expect(t.timeLeft).toBeCloseTo(START_SECONDS - 0.25);
    expect(t.boardMs).toBe(250);
    expect(t.up).toBe(false);
  });

  it('does the same sums as the scene did inline, so the clock reads the same', () => {
    let clock = { timeLeft: 7.3, boardMs: 12.5 };
    let timeLeft = 7.3;
    let boardMs = 12.5;
    for (const dt of [16.6, 16.7, 33.4, 8.1, 50]) {
      clock = tickClock(clock, dt);
      boardMs += dt;
      timeLeft -= dt / 1000;
      expect(clock.timeLeft).toBe(timeLeft);
      expect(clock.boardMs).toBe(boardMs);
    }
  });

  it('ends the run when it reaches zero', () => {
    expect(tickClock({ timeLeft: 0.1, boardMs: 0 }, 100).up).toBe(true);
    expect(tickClock({ timeLeft: 0.05, boardMs: 0 }, 100).up).toBe(true);
    expect(tickClock({ timeLeft: 0.2, boardMs: 0 }, 100).up).toBe(false);
  });
});

describe('solveOutcome', () => {
  it('pays the board score for the time spent on it', () => {
    const board = { boardNo: 0, tiles: 16, boardMs: 9400, turns: 12, par: 9 };
    expect(solveOutcome(board).gained).toBe(boardScore({ tiles: 16, seconds: 9.4, turns: 12, par: 9 }));
  });

  it('adds the time bonus of the next board, not the one just solved', () => {
    const next = BOARDS[1];
    expect(solveOutcome({ boardNo: 0, tiles: 16, boardMs: 0, turns: 5, par: 5 }).seconds).toBe(timeBonus(next.cols * next.rows));
    // Past the list the last size repeats, and so does its bonus.
    const last = BOARDS[BOARDS.length - 1];
    expect(solveOutcome({ boardNo: BOARDS.length + 3, tiles: 16, boardMs: 0, turns: 5, par: 5 }).seconds).toBe(timeBonus(last.cols * last.rows));
  });

  it('is tidy only at or under par', () => {
    const at = (turns: number) => solveOutcome({ boardNo: 2, tiles: 30, boardMs: 5000, turns, par: 10 }).tidy;
    expect(at(9)).toBe(true);
    expect(at(10)).toBe(true);
    expect(at(11)).toBe(false);
  });
});

describe('nextBoardDue', () => {
  it('brings the next board up only from the sweep', () => {
    expect(nextBoardDue('sweep')).toBe(true);
    expect(nextBoardDue('play')).toBe(false);
    expect(nextBoardDue('over')).toBe(false);
  });
});

describe('runDetail', () => {
  it('counts the boards solved, singular for one', () => {
    expect(runDetail(0)).toBe('0 BOARDS SOLVED');
    expect(runDetail(1)).toBe('1 BOARD SOLVED');
    expect(runDetail(7)).toBe('7 BOARDS SOLVED');
  });
});
