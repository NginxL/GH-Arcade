import { describe, expect, it } from 'vitest';
import { BLANK, clueStatus, cluesOf, clueTotal, colOf, FILLED, isSolved, lineClues, MARKED, rowOf, sameClues } from './clues';

/** A line or board from a drawing: # filled, x marked, anything else blank. */
const cells = (text: string): number[] => [...text.replace(/\s/g, '')].map((ch) => (ch === '#' ? FILLED : ch === 'x' ? MARKED : BLANK));

describe('lineClues', () => {
  it('lists the runs of filled cells in order', () => {
    expect(lineClues(cells('##.#.###'))).toEqual([2, 1, 3]);
    expect(lineClues(cells('#####'))).toEqual([5]);
    expect(lineClues(cells('#.#.#'))).toEqual([1, 1, 1]);
  });

  it('gives an empty list for a line with nothing filled', () => {
    expect(lineClues(cells('.....'))).toEqual([]);
    expect(lineClues(cells('x.x.x'))).toEqual([]);
    expect(lineClues([])).toEqual([]);
  });

  it('ends a run at an X as well as at a blank', () => {
    expect(lineClues(cells('##x##'))).toEqual([2, 2]);
  });
});

describe('cluesOf', () => {
  const picture = cells(`
    .#.
    ###
    ...
  `);

  it('reads rows left to right and columns top to bottom', () => {
    expect(rowOf(picture, 3, 1)).toEqual([FILLED, FILLED, FILLED]);
    expect(colOf(picture, 3, 1)).toEqual([FILLED, FILLED, BLANK]);
    expect(cluesOf(picture, 3)).toEqual({ rows: [[1], [3], []], cols: [[1], [2], [1]] });
  });

  it('fills as many cells by row as by column', () => {
    const clues = cluesOf(picture, 3);
    expect(clueTotal(clues.rows)).toBe(4);
    expect(clueTotal(clues.cols)).toBe(4);
  });
});

describe('isSolved', () => {
  it('accepts the picture the clues came from, with or without X marks', () => {
    const picture = cells('#.. .#. ..#');
    const clues = cluesOf(picture, 3);
    expect(isSolved(picture, 3, clues)).toBe(true);
    expect(isSolved(cells('#xx x#x xx#'), 3, clues)).toBe(true);
  });

  it('accepts any other filling that fits the clues', () => {
    // Every row and column of a diagonal has the clue 1, and so does the other diagonal.
    const clues = cluesOf(cells('#.. .#. ..#'), 3);
    expect(isSolved(cells('..# .#. #..'), 3, clues)).toBe(true);
    expect(isSolved(cells('.#. #.. ..#'), 3, clues)).toBe(true);
  });

  it('rejects a board that is unfinished or breaks a clue', () => {
    const clues = cluesOf(cells('##. ##. ...'), 3);
    expect(isSolved(cells('... ... ...'), 3, clues)).toBe(false);
    expect(isSolved(cells('##. #.. ...'), 3, clues)).toBe(false);
    expect(isSolved(cells('##. ##. #..'), 3, clues)).toBe(false);
    // The rows are right here but the columns are not.
    expect(isSolved(cells('##. .## ...'), 3, clues)).toBe(false);
  });

  it('wants empty lines left empty', () => {
    const clues = { rows: [[], []], cols: [[], []] };
    expect(isSolved(cells('.. ..'), 2, clues)).toBe(true);
    expect(isSolved(cells('xx xx'), 2, clues)).toBe(true);
    expect(isSolved(cells('#. ..'), 2, clues)).toBe(false);
  });
});

describe('sameClues', () => {
  it('compares length and order', () => {
    expect(sameClues([1, 2], [1, 2])).toBe(true);
    expect(sameClues([1, 2], [2, 1])).toBe(false);
    expect(sameClues([1], [1, 1])).toBe(false);
    expect(sameClues([], [])).toBe(true);
  });
});

describe('clueStatus', () => {
  it('is complete when the runs match the clues exactly', () => {
    expect(clueStatus(cells('##.#.'), [2, 1])).toEqual({ complete: true, done: [true, true] });
    // No X marks are needed for that.
    expect(clueStatus(cells('.##.#'), [2, 1]).complete).toBe(true);
  });

  it('treats an empty line as complete while nothing is filled', () => {
    expect(clueStatus(cells('.....'), [])).toEqual({ complete: true, done: [] });
    expect(clueStatus(cells('..#..'), [])).toEqual({ complete: false, done: [] });
  });

  it('has nothing done on a blank line', () => {
    expect(clueStatus(cells('.....'), [2, 1])).toEqual({ complete: false, done: [false, false] });
  });

  it('ticks off a run closed against the left edge', () => {
    expect(clueStatus(cells('##x.....'), [2, 3]).done).toEqual([true, false]);
    expect(clueStatus(cells('xx##x...'), [2, 3]).done).toEqual([true, false]);
  });

  it('ticks off a run closed against the right edge', () => {
    expect(clueStatus(cells('....x###'), [2, 3]).done).toEqual([false, true]);
    expect(clueStatus(cells('...x###x'), [2, 3]).done).toEqual([false, true]);
  });

  it('does not tick a run that could still grow', () => {
    expect(clueStatus(cells('##......'), [2, 3]).done).toEqual([false, false]);
    expect(clueStatus(cells('......##'), [3, 2]).done).toEqual([false, false]);
  });

  it('does not tick a run it cannot place, floating in the middle', () => {
    expect(clueStatus(cells('..x##x..'), [2, 2]).done).toEqual([false, false]);
  });

  it('stops at a run of the wrong length', () => {
    expect(clueStatus(cells('#x##x...'), [2, 2, 1]).done).toEqual([false, false, false]);
    expect(clueStatus(cells('##x#x...'), [2, 2, 1]).done).toEqual([true, false, false]);
  });

  it('works in from both ends without ticking a clue twice', () => {
    expect(clueStatus(cells('#x....x#'), [1, 2, 1]).done).toEqual([true, false, true]);
    // One closed run and one clue left over: it is the first clue from the left, and the right has nothing to claim.
    expect(clueStatus(cells('#xxxxxxx'), [1, 1]).done).toEqual([true, false]);
  });

  it('is not complete when there are more runs than clues', () => {
    const status = clueStatus(cells('#x#x#'), [1, 1]);
    expect(status.complete).toBe(false);
    expect(status.done).toEqual([true, true]);
  });
});
