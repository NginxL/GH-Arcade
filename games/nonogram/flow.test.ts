import { describe, expect, it } from 'vitest';
import { BLANK, clueTotal, cluesOf, FILLED, MARKED } from './clues';
import { DIFFICULTIES, SPEED_TROPHY_SECONDS } from './config';
import { filledAfter, keepsProgress, solveOutcome, solveReport, solveSeconds, solvesPuzzle } from './flow';
import { formatTime, winScore } from './scoring';

describe('filledAfter', () => {
  it('counts a cell going in or out of the filled ones', () => {
    expect(filledAfter(4, BLANK, FILLED)).toBe(5);
    expect(filledAfter(4, MARKED, FILLED)).toBe(5);
    expect(filledAfter(4, FILLED, BLANK)).toBe(3);
    expect(filledAfter(4, FILLED, MARKED)).toBe(3);
  });

  it('leaves the count alone between blank and marked', () => {
    expect(filledAfter(4, BLANK, MARKED)).toBe(4);
    expect(filledAfter(4, MARKED, BLANK)).toBe(4);
  });
});

describe('solvesPuzzle', () => {
  // A 3x3 plus sign.
  const picture = [BLANK, FILLED, BLANK, FILLED, FILLED, FILLED, BLANK, FILLED, BLANK];
  const clues = cluesOf(picture, 3);
  const total = clueTotal(clues.rows);

  it('wins when the last filled cell goes in and the clues match', () => {
    expect(solvesPuzzle(BLANK, FILLED, total, total, picture, 3, clues)).toBe(true);
  });

  it('needs the filled count to reach the clues total', () => {
    const short = [...picture];
    short[4] = BLANK;
    expect(solvesPuzzle(FILLED, BLANK, total - 1, total, short, 3, clues)).toBe(false);
  });

  it('does not win on the right count with the wrong cells', () => {
    const wrong = [FILLED, FILLED, BLANK, FILLED, BLANK, FILLED, BLANK, FILLED, BLANK];
    expect(solvesPuzzle(BLANK, FILLED, total, total, wrong, 3, clues)).toBe(false);
  });

  it('is not set off by a change between blank and marked', () => {
    // A solved grid already finished the run when its last cell was filled; an X added later does not win again.
    const marked = [...picture];
    marked[0] = MARKED;
    expect(solvesPuzzle(BLANK, MARKED, total, total, marked, 3, clues)).toBe(false);
  });

  it('wins when taking out a wrong filled cell leaves the picture', () => {
    // Removing a filled cell can solve it too, once one too many was filled.
    expect(solvesPuzzle(FILLED, BLANK, total, total, picture, 3, clues)).toBe(true);
  });
});

describe('keepsProgress', () => {
  it('keeps a started, unfinished puzzle', () => {
    expect(keepsProgress(true, false, false)).toBe(true);
  });

  it('does not keep an untouched, solved or past daily puzzle', () => {
    expect(keepsProgress(false, false, false)).toBe(false);
    expect(keepsProgress(true, true, false)).toBe(false);
    expect(keepsProgress(true, false, true)).toBe(false);
  });
});

describe('solveSeconds', () => {
  it('counts whole seconds only', () => {
    expect(solveSeconds(0)).toBe(0);
    expect(solveSeconds(999)).toBe(0);
    expect(solveSeconds(1000)).toBe(1);
    expect(solveSeconds(180_999)).toBe(180);
  });
});

describe('solveOutcome', () => {
  it('saves a best time for a menu puzzle but never for a daily', () => {
    expect(solveOutcome('easy', 40, false).recordsBest).toBe(true);
    expect(solveOutcome('medium', 40, true).recordsBest).toBe(false);
  });

  it('gives Grand Design for any hard puzzle, daily or not', () => {
    expect(solveOutcome('hard', 5000, false).hard).toBe(true);
    expect(solveOutcome('hard', 10, true).hard).toBe(true);
    expect(solveOutcome('medium', 10, false).hard).toBe(false);
  });

  it('gives Quick Sketch only on medium at or under the speed time', () => {
    expect(solveOutcome('medium', SPEED_TROPHY_SECONDS, false).speed).toBe(true);
    expect(solveOutcome('medium', SPEED_TROPHY_SECONDS + 1, false).speed).toBe(false);
    expect(solveOutcome('easy', 10, false).speed).toBe(false);
    expect(solveOutcome('hard', 10, false).speed).toBe(false);
    // A daily is medium too, and earns it the same way.
    expect(solveOutcome('medium', 60, true).speed).toBe(true);
  });
});

describe('solveReport', () => {
  it('scores the solve and names the time', () => {
    const d = DIFFICULTIES.medium;
    expect(solveReport(d, 200, false)).toEqual({ score: winScore(d, 200), detail: `MEDIUM SOLVED IN ${formatTime(200)}` });
  });

  it('calls out a new best time', () => {
    const d = DIFFICULTIES.easy;
    expect(solveReport(d, 42, true)).toEqual({ score: winScore(d, 42), detail: `NEW BEST TIME ${formatTime(42)} ON EASY` });
  });
});
