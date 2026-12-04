import { BLANK, type Clues, FILLED, MARKED } from './clues';

/**
 * A nonogram solver that uses line logic only, the way a careful player does: look at one row or
 * column, work out what every arrangement of its runs that fits the known cells has in common, write
 * that down, and repeat. It never guesses, so a puzzle it finishes has exactly one answer and can be
 * solved without trial and error. No Phaser here.
 *
 * Cells use the values from clues.ts: BLANK is "not known yet", FILLED, and MARKED is "known empty".
 */

/**
 * `fits[j][i]`: the first `i` cells of the line can hold exactly the first `j` runs, agreeing with
 * every cell already known.
 */
function prefixFits(clues: readonly number[], line: readonly number[]): boolean[][] {
  const n = line.length;
  const k = clues.length;
  // markedBefore[i]: how many of the first i cells are known empty, to test a stretch for a run in one step.
  const markedBefore = new Array<number>(n + 1).fill(0);
  for (let i = 0; i < n; i++) markedBefore[i + 1] = markedBefore[i] + (line[i] === MARKED ? 1 : 0);

  const fits: boolean[][] = [];
  for (let j = 0; j <= k; j++) fits.push(new Array<boolean>(n + 1).fill(false));
  fits[0][0] = true;
  for (let i = 1; i <= n; i++) fits[0][i] = fits[0][i - 1] && line[i - 1] !== FILLED;
  for (let j = 1; j <= k; j++) {
    const len = clues[j - 1];
    for (let i = 1; i <= n; i++) {
      // Either cell i-1 is empty, or run j ends on it.
      let ok = line[i - 1] !== FILLED && fits[j][i - 1];
      if (!ok && i >= len && markedBefore[i] === markedBefore[i - len]) {
        const start = i - len;
        ok = start === 0 ? j === 1 : line[start - 1] !== FILLED && fits[j - 1][start - 1];
      }
      fits[j][i] = ok;
    }
  }
  return fits;
}

/**
 * Everything one line's clues say about it, given what is known: each cell that is filled in every
 * arrangement becomes FILLED, each that is empty in every arrangement becomes MARKED, the rest stay
 * as they were. Returns null when no arrangement fits the known cells.
 */
export function solveLine(clueList: readonly number[], line: readonly number[]): number[] | null {
  const clues = clueList.filter((c) => c > 0);
  const n = line.length;
  const k = clues.length;
  const pre = prefixFits(clues, line);
  // The same table read from the far end: suf[j][i] is "the last i cells can hold the last j runs".
  const suf = prefixFits([...clues].reverse(), [...line].reverse());
  if (!pre[k][n]) return null;

  const markedBefore = new Array<number>(n + 1).fill(0);
  for (let i = 0; i < n; i++) markedBefore[i + 1] = markedBefore[i] + (line[i] === MARKED ? 1 : 0);

  // fillDiff is a difference array: +1 where a possible run starts, -1 just past its end.
  const fillDiff = new Array<number>(n + 1).fill(0);
  for (let j = 0; j < k; j++) {
    const len = clues[j];
    for (let start = 0; start + len <= n; start++) {
      const end = start + len;
      if (markedBefore[end] !== markedBefore[start]) continue;
      const leftOk = start === 0 ? j === 0 : line[start - 1] !== FILLED && pre[j][start - 1];
      if (!leftOk) continue;
      const rightOk = end === n ? j === k - 1 : line[end] !== FILLED && suf[k - 1 - j][n - end - 1];
      if (!rightOk) continue;
      fillDiff[start]++;
      fillDiff[end]--;
    }
  }

  const out: number[] = [];
  let covering = 0;
  for (let c = 0; c < n; c++) {
    covering += fillDiff[c];
    const canFill = covering > 0;
    let canEmpty = false;
    if (line[c] !== FILLED) {
      for (let j = 0; j <= k && !canEmpty; j++) canEmpty = pre[j][c] && suf[k - j][n - c - 1];
    }
    if (canFill && canEmpty) out.push(line[c]);
    else if (canFill) out.push(FILLED);
    else if (canEmpty) out.push(MARKED);
    else return null;
  }
  return out;
}

export interface SolveResult {
  /** The board as far as line logic gets: FILLED, MARKED (empty), or BLANK where it could not tell. */
  cells: number[];
  /** Every cell was decided. */
  solved: boolean;
  /** The clues contradict each other (or the cells given to start from). */
  contradiction: boolean;
  /** How many cells are still BLANK. */
  unknown: number;
  /** How many sweeps over the rows and columns it took, a rough measure of difficulty. */
  passes: number;
}

/**
 * Solves as much of a square puzzle as line logic can, sweeping the rows and columns until a sweep
 * changes nothing. `start` is a board to continue from; leave it out for an empty one.
 */
export function solvePuzzle(clues: Clues, start?: readonly number[]): SolveResult {
  const size = clues.rows.length;
  const cells = start ? [...start] : new Array<number>(size * size).fill(BLANK);
  let passes = 0;
  let changed = true;
  const fail = (): SolveResult => ({ cells, solved: false, contradiction: true, unknown: cells.filter((c) => c === BLANK).length, passes });
  while (changed) {
    changed = false;
    passes++;
    for (let r = 0; r < size; r++) {
      const line = cells.slice(r * size, r * size + size);
      const next = solveLine(clues.rows[r], line);
      if (!next) return fail();
      for (let c = 0; c < size; c++) {
        if (next[c] !== line[c]) {
          cells[r * size + c] = next[c];
          changed = true;
        }
      }
    }
    for (let c = 0; c < size; c++) {
      const line: number[] = [];
      for (let r = 0; r < size; r++) line.push(cells[r * size + c]);
      const next = solveLine(clues.cols[c], line);
      if (!next) return fail();
      for (let r = 0; r < size; r++) {
        if (next[r] !== line[r]) {
          cells[r * size + c] = next[r];
          changed = true;
        }
      }
    }
  }
  const unknown = cells.filter((c) => c === BLANK).length;
  return { cells, solved: unknown === 0, contradiction: false, unknown, passes };
}
