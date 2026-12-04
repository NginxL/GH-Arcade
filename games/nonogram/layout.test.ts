import { describe, expect, it } from 'vitest';
import { BOARD_BOTTOM, BOARD_SIDE, BOARD_TOP, DIFFICULTIES, DIFFICULTY_ORDER, MAX_CELL, WIDTH } from './config';
import { generatePuzzle } from './generator';
import { clueWidth, layoutFor, shownClues } from './layout';
import { createRng } from '../../shared/rng';

describe('shownClues', () => {
  it('shows an empty line as a single 0', () => {
    expect(shownClues([])).toEqual([0]);
    expect(shownClues([2, 1])).toEqual([2, 1]);
  });
});

describe('clueWidth', () => {
  it('gives a two-digit clue one more digit of room', () => {
    expect(clueWidth(9, 16, 10)).toBe(16);
    expect(clueWidth(10, 16, 10)).toBe(26);
  });
});

describe('layoutFor', () => {
  it('fits the clues and the grid between the HUD and the edges, at every size', () => {
    for (const id of DIFFICULTY_ORDER) {
      const d = DIFFICULTIES[id];
      for (let seed = 0; seed < 25; seed++) {
        const { clues } = generatePuzzle(d, createRng(`layout:${id}:${seed}`).next);
        const l = layoutFor(d.size, clues);
        expect(l.x).toBeGreaterThanOrEqual(BOARD_SIDE);
        expect(l.y).toBeGreaterThanOrEqual(BOARD_TOP);
        expect(l.ox + d.size * l.cell).toBeLessThanOrEqual(WIDTH - BOARD_SIDE);
        expect(l.oy + d.size * l.cell).toBeLessThanOrEqual(BOARD_BOTTOM);
        expect(l.ox).toBe(l.x + l.leftW);
        expect(l.oy).toBe(l.y + l.topH);
        // Cells stay big enough to hit, and two digits fit in a column.
        expect(l.cell).toBeGreaterThanOrEqual(22);
        expect(l.cell).toBeLessThanOrEqual(MAX_CELL);
        expect(l.font * 2).toBeLessThanOrEqual(l.cell);
        expect(l.font).toBeGreaterThanOrEqual(8);
      }
    }
  });

  it('fits the worst case: a 15x15 with eight clues on a line', () => {
    const line = [1, 1, 1, 1, 1, 1, 1, 1];
    const clues = { rows: Array.from({ length: 15 }, () => line), cols: Array.from({ length: 15 }, () => line) };
    const l = layoutFor(15, clues);
    expect(l.oy + 15 * l.cell).toBeLessThanOrEqual(BOARD_BOTTOM);
    expect(l.y).toBeGreaterThanOrEqual(BOARD_TOP);
    expect(l.cell).toBeGreaterThanOrEqual(20);
  });
});
