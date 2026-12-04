import { type Board, type Cell, indexOf, landingRow, legalMoves, LINE_DIRS, other, type Player, winsAt } from './board';
import { COLS, CONNECT, CPU_DEPTH, type CpuLevel, EASY_NOTICE, ROWS } from './config';

/**
 * The CPU opponent, with no Phaser. Easy plays at random but usually takes a win or blocks a loss
 * that is one move away. Normal and hard search ahead (negamax with alpha-beta pruning), a few
 * moves for normal and many for hard. `next` is a [0, 1) random source, so a seeded one makes the
 * CPU repeatable in tests.
 */

/** Columns from the middle outwards: the middle is strongest, and trying it first prunes the most. */
export const COLUMN_ORDER: readonly number[] = Array.from({ length: COLS }, (_, i) => i).sort(
  (a, b) => Math.abs(a - (COLS - 1) / 2) - Math.abs(b - (COLS - 1) / 2) || a - b,
);

/** Every run of four cells on the board, as cell indices. */
const WINDOWS: readonly (readonly number[])[] = (() => {
  const out: number[][] = [];
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      for (const [dr, dc] of LINE_DIRS) {
        const endRow = row + dr * (CONNECT - 1);
        const endCol = col + dc * (CONNECT - 1);
        if (endRow < 0 || endRow >= ROWS || endCol < 0 || endCol >= COLS) continue;
        out.push(Array.from({ length: CONNECT }, (_, i) => indexOf(row + dr * i, col + dc * i)));
      }
    }
  }
  return out;
})();

/** A won position is worth this much, plus the search depth left so a quicker win ranks higher. */
const WIN_SCORE = 100000;
/** What a window holding only one side's discs is worth, by how many it holds. */
const WINDOW_SCORE: readonly number[] = [0, 1, 6, 40, 0];
/** Each disc in the middle column. */
const CENTER_SCORE = 4;
const CENTER_COL = (COLS - 1) / 2;

/** How good the board looks for `player` with nobody having won: open windows of four, and discs in the middle. */
export function evaluate(board: Board, player: Player): number {
  const foe = other(player);
  let score = 0;
  for (const window of WINDOWS) {
    let mine = 0;
    let theirs = 0;
    for (const i of window) {
      const cell = board[i];
      if (cell === player) mine++;
      else if (cell === foe) theirs++;
    }
    if (theirs === 0) score += WINDOW_SCORE[mine];
    else if (mine === 0) score -= WINDOW_SCORE[theirs];
  }
  if (Number.isInteger(CENTER_COL)) {
    for (let row = 0; row < ROWS; row++) {
      const cell = board[indexOf(row, CENTER_COL)];
      if (cell === player) score += CENTER_SCORE;
      else if (cell === foe) score -= CENTER_SCORE;
    }
  }
  return score;
}

/** How many positions the search has looked into since the module loaded. */
let visited = 0;

/**
 * The search's work so far, in positions looked into. Unlike a stopwatch it is the same on every
 * machine, so a test can take it before and after a search to check that pruning still holds.
 */
export function nodesVisited(): number {
  return visited;
}

/**
 * The value for `player`, who is about to move, of the best line found within `depth` moves. The
 * board is changed and put back as it goes; `heights` counts the discs in each column.
 */
function negamax(cells: Cell[], heights: number[], player: Player, depth: number, alpha: number, beta: number, filled: number): number {
  visited++;
  // A win on the spot ends the search of this position, so look for one before anything deeper.
  for (const col of COLUMN_ORDER) {
    if (heights[col] >= ROWS) continue;
    const row = ROWS - 1 - heights[col];
    const i = indexOf(row, col);
    cells[i] = player;
    const wins = winsAt(cells, row, col);
    cells[i] = 0;
    if (wins) return WIN_SCORE + depth;
  }
  let best = -Infinity;
  for (const col of COLUMN_ORDER) {
    if (heights[col] >= ROWS) continue;
    const i = indexOf(ROWS - 1 - heights[col], col);
    cells[i] = player;
    heights[col]++;
    let score: number;
    if (filled + 1 >= cells.length) score = 0;
    else if (depth <= 1) score = evaluate(cells, player);
    else score = -negamax(cells, heights, other(player), depth - 1, -beta, -alpha, filled + 1);
    cells[i] = 0;
    heights[col]--;
    if (score > best) best = score;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

/** The legal columns that look best to a search `depth` moves deep, middle first: a win on the spot alone, else several when they tie. */
export function bestMoves(board: Board, player: Player, depth: number): number[] {
  const win = winningMove(board, player);
  if (win >= 0) return [win];
  const cells = [...board];
  const heights = Array.from({ length: COLS }, (_, col) => ROWS - 1 - landingRow(board, col));
  const filled = heights.reduce((sum, h) => sum + h, 0);
  let best = -Infinity;
  let moves: number[] = [];
  for (const col of COLUMN_ORDER) {
    if (heights[col] >= ROWS) continue;
    const i = indexOf(ROWS - 1 - heights[col], col);
    cells[i] = player;
    heights[col]++;
    let score: number;
    if (filled + 1 >= cells.length) score = 0;
    else if (depth <= 1) score = evaluate(cells, player);
    // The window opens one point below the best so far: a move that only ties still gets its true
    // score, and one that is worse is cut off early. Scores are whole numbers, so nothing falls between.
    else score = -negamax(cells, heights, other(player), depth - 1, -Infinity, -(best - 1), filled + 1);
    cells[i] = 0;
    heights[col]--;
    if (score > best) {
      best = score;
      moves = [col];
    } else if (score === best) {
      moves.push(col);
    }
  }
  return moves;
}

/** A column where `player` wins at once, or -1. */
export function winningMove(board: Board, player: Player): number {
  const cells = [...board];
  for (const col of COLUMN_ORDER) {
    const row = landingRow(cells, col);
    if (row < 0) continue;
    const i = indexOf(row, col);
    cells[i] = player;
    const wins = winsAt(cells, row, col);
    cells[i] = 0;
    if (wins) return col;
  }
  return -1;
}

/**
 * The column the CPU plays as `player`, or -1 on a full board.
 * - easy: usually (EASY_NOTICE) takes a win in one, else usually blocks a loss in one, else any column.
 * - normal and hard: the best move of a search CPU_DEPTH moves deep; ties are broken at random, so
 *   it does not play the same game every time.
 */
export function chooseMove(board: Board, player: Player, level: CpuLevel, next: () => number): number {
  const legal = legalMoves(board);
  if (legal.length === 0) return -1;
  const pick = (list: readonly number[]) => list[Math.min(list.length - 1, Math.floor(next() * list.length))];
  if (level === 'easy') {
    const win = winningMove(board, player);
    if (win >= 0 && next() < EASY_NOTICE) return win;
    const block = winningMove(board, other(player));
    if (block >= 0 && next() < EASY_NOTICE) return block;
    return pick(legal);
  }
  return pick(bestMoves(board, player, CPU_DEPTH[level]));
}
