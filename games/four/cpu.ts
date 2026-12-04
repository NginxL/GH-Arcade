import { type Board, indexOf, landingRow, legalMoves, LINE_DIRS, other, type Player, winsAt } from './board';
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

/**
 * The search keeps its own running tally of the board instead of calling `evaluate` and `winsAt` at
 * every position, which were nearly all of its cost: for each window, how many discs each side has
 * in it, and the `evaluate` score they add up to. Placing a disc touches only the windows through
 * its cell (13 at most), so a position costs a few dozen steps, not a walk over the whole board.
 */

/** The windows through cell `i` are WINDOWS_AT[WINDOWS_FROM[i]] up to, not including, WINDOWS_AT[WINDOWS_FROM[i + 1]]. */
const WINDOWS_FROM = new Int16Array(ROWS * COLS + 1);
const WINDOWS_AT: Int16Array = (() => {
  const at: number[] = [];
  for (let i = 0; i < ROWS * COLS; i++) {
    WINDOWS_FROM[i] = at.length;
    WINDOWS.forEach((window, w) => {
      if (window.includes(i)) at.push(w);
    });
  }
  WINDOWS_FROM[ROWS * COLS] = at.length;
  return Int16Array.from(at);
})();

/** How many discs player 1 (first) and player 2 (second) have in each window of the position being searched. */
const HELD: readonly [Int8Array, Int8Array] = [new Int8Array(WINDOWS.length), new Int8Array(WINDOWS.length)];
/** `evaluate` for player 1 of the position being searched. Player 2's score is the same with the sign turned. */
let lead = 0;

/** What a window adds to a side's score when it holds `own` of that side's discs and `foe` of the other's, as in `evaluate`. */
function windowWorth(own: number, foe: number): number {
  if (foe === 0) return WINDOW_SCORE[own];
  return own === 0 ? -WINDOW_SCORE[foe] : 0;
}

/** How much a disc of `player` on the empty cell `i` of column `col` would add to that player's own score. Changes nothing. */
function gainAt(i: number, col: number, player: Player): number {
  const own = HELD[player - 1];
  const foe = HELD[2 - player];
  let gain = col === CENTER_COL ? CENTER_SCORE : 0;
  for (let k = WINDOWS_FROM[i]; k < WINDOWS_FROM[i + 1]; k++) {
    const w = WINDOWS_AT[k];
    gain += windowWorth(own[w] + 1, foe[w]) - windowWorth(own[w], foe[w]);
  }
  return gain;
}

/** Puts a disc of `player` on cell `i` of column `col` in the tally (`by` 1), or takes it off again (`by` -1). */
function tally(i: number, col: number, player: Player, by: 1 | -1): void {
  const own = HELD[player - 1];
  const foe = HELD[2 - player];
  let gain = col === CENTER_COL ? CENTER_SCORE * by : 0;
  for (let k = WINDOWS_FROM[i]; k < WINDOWS_FROM[i + 1]; k++) {
    const w = WINDOWS_AT[k];
    const before = own[w];
    own[w] = before + by;
    gain += windowWorth(before + by, foe[w]) - windowWorth(before, foe[w]);
  }
  lead += player === 1 ? gain : -gain;
}

/** True when a disc of `player` on the empty cell `i` would finish a line: some window through it holds only that side's discs, one short of full. */
function completes(i: number, player: Player): boolean {
  const own = HELD[player - 1];
  const foe = HELD[2 - player];
  for (let k = WINDOWS_FROM[i]; k < WINDOWS_FROM[i + 1]; k++) {
    const w = WINDOWS_AT[k];
    if (own[w] === CONNECT - 1 && foe[w] === 0) return true;
  }
  return false;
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
 * tally is changed and put back as it goes; `heights` counts the discs in each column, `filled`
 * the discs on the board.
 */
function negamax(heights: number[], player: Player, depth: number, alpha: number, beta: number, filled: number): number {
  visited++;
  // A win on the spot ends the search of this position, so look for one before anything deeper.
  for (let k = 0; k < COLS; k++) {
    const col = COLUMN_ORDER[k];
    if (heights[col] < ROWS && completes(indexOf(ROWS - 1 - heights[col], col), player)) return WIN_SCORE + depth;
  }
  let best = -Infinity;
  for (let k = 0; k < COLS; k++) {
    const col = COLUMN_ORDER[k];
    if (heights[col] >= ROWS) continue;
    const i = indexOf(ROWS - 1 - heights[col], col);
    let score: number;
    if (filled + 1 >= ROWS * COLS) score = 0;
    // At the last move looked at, the score after the disc is worked out without placing it.
    else if (depth <= 1) score = (player === 1 ? lead : -lead) + gainAt(i, col, player);
    else {
      tally(i, col, player, 1);
      heights[col]++;
      score = -negamax(heights, other(player), depth - 1, -beta, -alpha, filled + 1);
      tally(i, col, player, -1);
      heights[col]--;
    }
    if (score > best) best = score;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

/**
 * A search for the best columns, done one first move at a time so that it can be spread over
 * several frames. `step` searches the next column and is true once none is left; `moves` is then
 * the answer. Each step sets the tally up afresh, so other searches may run in between.
 */
function startSearch(board: Board, player: Player, depth: number): { step(): boolean; moves(): number[] } {
  const win = winningMove(board, player);
  let moves: number[] = win >= 0 ? [win] : [];
  let at = win >= 0 ? COLS : 0;
  let best = -Infinity;
  const heights = Array.from({ length: COLS }, (_, col) => ROWS - 1 - landingRow(board, col));
  const filled = heights.reduce((sum, h) => sum + h, 0);
  const step = (): boolean => {
    while (at < COLS && heights[COLUMN_ORDER[at]] >= ROWS) at++;
    if (at >= COLS) return true;
    const col = COLUMN_ORDER[at++];
    HELD[0].fill(0);
    HELD[1].fill(0);
    lead = 0;
    for (let row = 0; row < ROWS; row++) {
      for (let c = 0; c < COLS; c++) {
        const cell = board[indexOf(row, c)];
        if (cell !== 0) tally(indexOf(row, c), c, cell, 1);
      }
    }
    const i = indexOf(ROWS - 1 - heights[col], col);
    tally(i, col, player, 1);
    heights[col]++;
    let score: number;
    if (filled + 1 >= ROWS * COLS) score = 0;
    else if (depth <= 1) score = player === 1 ? lead : -lead;
    // The window opens one point below the best so far: a move that only ties still gets its true
    // score, and one that is worse is cut off early. Scores are whole numbers, so nothing falls between.
    else score = -negamax(heights, other(player), depth - 1, -Infinity, -(best - 1), filled + 1);
    heights[col]--;
    if (score > best) {
      best = score;
      moves = [col];
    } else if (score === best) {
      moves.push(col);
    }
    return at >= COLS;
  };
  return { step, moves: () => moves };
}

/** The legal columns that look best to a search `depth` moves deep, middle first: a win on the spot alone, else several when they tie. */
export function bestMoves(board: Board, player: Player, depth: number): number[] {
  const search = startSearch(board, player, depth);
  while (!search.step());
  return search.moves();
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

/** A CPU move being worked out. The board it was planned for must not change before `move` is called. */
export interface MovePlan {
  /** Does the next piece of the thinking, short enough for one frame. True once none is left. Uses no random numbers. */
  step(): boolean;
  /** The column to play, or -1 on a full board. Finishes any thinking that is left first. */
  move(): number;
}

/**
 * The CPU's move as `player`, worked out a piece at a time: the hard search takes long enough on
 * a slow phone that the game does one piece a frame while the CPU "thinks", instead of all of it
 * at once.
 * - easy: usually (EASY_NOTICE) takes a win in one, else usually blocks a loss in one, else any column.
 * - normal and hard: the best move of a search CPU_DEPTH moves deep; ties are broken at random, so
 *   it does not play the same game every time.
 */
export function planMove(board: Board, player: Player, level: CpuLevel, next: () => number): MovePlan {
  const legal = legalMoves(board);
  const pick = (list: readonly number[]) => list[Math.min(list.length - 1, Math.floor(next() * list.length))];
  const search = level === 'easy' || legal.length === 0 ? null : startSearch(board, player, CPU_DEPTH[level]);
  let chosen: number | null = null;
  const choose = (): number => {
    if (legal.length === 0) return -1;
    if (search) {
      while (!search.step());
      return pick(search.moves());
    }
    const win = winningMove(board, player);
    if (win >= 0 && next() < EASY_NOTICE) return win;
    const block = winningMove(board, other(player));
    if (block >= 0 && next() < EASY_NOTICE) return block;
    return pick(legal);
  };
  return {
    step: () => (search ? search.step() : true),
    move: () => (chosen ??= choose()),
  };
}

/** The column the CPU plays as `player`, or -1 on a full board: `planMove` done in one go. */
export function chooseMove(board: Board, player: Player, level: CpuLevel, next: () => number): number {
  return planMove(board, player, level, next).move();
}
