import type { Clues } from './clues';
import { BOARD_BOTTOM, BOARD_SIDE, BOARD_TOP, CLUE_FONT, CLUE_PAD, CLUE_SLOT, MAX_CELL, MIN_CELL, WIDTH } from './config';

/**
 * Where a puzzle sits on the screen: the largest cell at which the grid, the row clues to its left
 * and the column clues above it all fit under the HUD. No Phaser here.
 */

export interface Layout {
  /** Cell size in pixels. */
  cell: number;
  /** The room one clue number takes: its height above the grid, its width beside it. */
  slot: number;
  /** Digit height of the clue numbers. In the pixel font a digit is as wide as it is tall. */
  font: number;
  /** Width of the row clues and height of the column clues, including the gap to the grid. */
  leftW: number;
  topH: number;
  /** Top-left corner of the whole block, clues included. */
  x: number;
  y: number;
  /** Top-left corner of the grid. */
  ox: number;
  oy: number;
}

/** A line's clues as the screen shows them: an empty line shows a single 0. */
export function shownClues(clues: readonly number[]): readonly number[] {
  return clues.length ? clues : [0];
}

/** The width a clue number takes beside the grid: two digits need one more digit of room. */
export function clueWidth(n: number, slot: number, font: number): number {
  return slot + (n >= 10 ? font : 0);
}

function sizesAt(cell: number, clues: Clues): Pick<Layout, 'cell' | 'slot' | 'font' | 'leftW' | 'topH'> {
  const slot = Math.max(12, Math.round(cell * CLUE_SLOT));
  // Two digits side by side must fit inside one column.
  const font = Math.max(8, Math.min(Math.round(slot * CLUE_FONT), Math.floor((cell - 2) / 2)));
  const widest = Math.max(...clues.rows.map((line) => shownClues(line).reduce((w, n) => w + clueWidth(n, slot, font), 0)));
  const tallest = Math.max(...clues.cols.map((line) => shownClues(line).length));
  return { cell, slot, font, leftW: widest + CLUE_PAD, topH: tallest * slot + CLUE_PAD };
}

export function layoutFor(size: number, clues: Clues): Layout {
  const availW = WIDTH - 2 * BOARD_SIDE;
  const availH = BOARD_BOTTOM - BOARD_TOP;
  let s = sizesAt(MAX_CELL, clues);
  for (let cell = MAX_CELL; cell >= MIN_CELL; cell--) {
    s = sizesAt(cell, clues);
    if (s.leftW + size * cell <= availW && s.topH + size * cell <= availH) break;
  }
  const x = Math.floor((WIDTH - (s.leftW + size * s.cell)) / 2);
  const y = BOARD_TOP + Math.floor((availH - (s.topH + size * s.cell)) / 2);
  return { ...s, x, y, ox: x + s.leftW, oy: y + s.topH };
}
