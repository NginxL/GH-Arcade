/**
 * Nonogram clues: what a line of cells says about itself, and whether a board answers its clues.
 * No Phaser here.
 *
 * A board is a flat list of cells, row by row. A line with no filled cell has the empty clue list
 * `[]` everywhere in this game; the screen writes it as a single 0.
 */

/** A cell nobody has decided yet. */
export const BLANK = 0;
export const FILLED = 1;
/** A cell marked with an X: known to be empty. */
export const MARKED = 2;
export type Cell = typeof BLANK | typeof FILLED | typeof MARKED;

export interface Clues {
  /** One list per row, top to bottom: the lengths of its runs of filled cells, left to right. */
  rows: number[][];
  /** One list per column, left to right: the lengths of its runs, top to bottom. */
  cols: number[][];
}

/** The lengths of the runs of filled cells in a line, in order. Marked and blank cells both end a run. */
export function lineClues(line: readonly number[]): number[] {
  const runs: number[] = [];
  let run = 0;
  for (const cell of line) {
    if (cell === FILLED) run++;
    else if (run > 0) {
      runs.push(run);
      run = 0;
    }
  }
  if (run > 0) runs.push(run);
  return runs;
}

export function rowOf(cells: readonly number[], size: number, row: number): number[] {
  return cells.slice(row * size, row * size + size);
}

export function colOf(cells: readonly number[], size: number, col: number): number[] {
  const out: number[] = [];
  for (let r = 0; r < size; r++) out.push(cells[r * size + col]);
  return out;
}

/** The clues of a finished picture. */
export function cluesOf(cells: readonly number[], size: number): Clues {
  const rows: number[][] = [];
  const cols: number[][] = [];
  for (let i = 0; i < size; i++) {
    rows.push(lineClues(rowOf(cells, size, i)));
    cols.push(lineClues(colOf(cells, size, i)));
  }
  return { rows, cols };
}

export function sameClues(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((n, i) => n === b[i]);
}

/**
 * True when the filled cells answer every row and column clue. It looks only at the clues, so any
 * filling that fits them counts, whatever picture the puzzle was made from. X marks do not matter.
 */
export function isSolved(cells: readonly number[], size: number, clues: Clues): boolean {
  for (let i = 0; i < size; i++) {
    if (!sameClues(lineClues(rowOf(cells, size, i)), clues.rows[i])) return false;
    if (!sameClues(lineClues(colOf(cells, size, i)), clues.cols[i])) return false;
  }
  return true;
}

/** How many cells a set of line clues fills in total. */
export function clueTotal(lines: readonly (readonly number[])[]): number {
  return lines.reduce((sum, line) => sum + line.reduce((a, b) => a + b, 0), 0);
}

export interface ClueStatus {
  /** The line's runs of filled cells are exactly its clues. */
  complete: boolean;
  /** For each clue, whether the player has visibly finished it. All true when the line is complete. */
  done: boolean[];
}

/**
 * Feedback for one line that never gives the answer away, because it reads only what the player
 * has put down. The line is complete when its runs match its clues. Short of that, a clue counts
 * as done when its run is closed off and everything between it and the nearer edge is decided:
 * walking in from each end over X marks and finished runs, each run that matches the next clue
 * ticks it off, and the walk stops at the first blank cell, open run or mismatch.
 */
export function clueStatus(line: readonly number[], clues: readonly number[]): ClueStatus {
  const k = clues.length;
  if (sameClues(lineClues(line), clues)) return { complete: true, done: new Array<boolean>(k).fill(true) };
  const done = new Array<boolean>(k).fill(false);
  const n = line.length;

  let fromLeft = 0;
  // Where the walk from the left got to, so the walk from the right never counts the same run again.
  let reached = 0;
  for (let i = 0; i < n && fromLeft < k; ) {
    if (line[i] === MARKED) {
      i++;
      continue;
    }
    if (line[i] !== FILLED) break;
    let end = i;
    while (end < n && line[end] === FILLED) end++;
    const closed = end === n || line[end] === MARKED;
    if (!closed || end - i !== clues[fromLeft]) break;
    done[fromLeft++] = true;
    i = end;
    reached = end;
  }

  let fromRight = k - 1;
  for (let i = n - 1; i >= reached && fromRight >= fromLeft; ) {
    if (line[i] === MARKED) {
      i--;
      continue;
    }
    if (line[i] !== FILLED) break;
    let start = i;
    while (start >= reached && line[start] === FILLED) start--;
    const closed = start < reached || line[start] === MARKED;
    if (!closed || i - start !== clues[fromRight]) break;
    done[fromRight--] = true;
    i = start;
  }
  return { complete: false, done };
}
