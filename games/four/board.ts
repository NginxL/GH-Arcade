import { COLS, CONNECT, ROWS } from './config';

/**
 * The rules of four in a row, with no Phaser: a 7 by 6 upright grid, discs fall to the lowest free
 * cell of a column, four in a line (across, down or diagonal) win and a full board is a draw.
 */

/** The two sides. Player 1 is the human in a vs-CPU game. */
export type Player = 1 | 2;
/** 0 is an empty cell. */
export type Cell = 0 | Player;
/** Cells by row then column: index = row * COLS + col, with row 0 at the top. */
export type Board = readonly Cell[];

export interface Pos {
  row: number;
  col: number;
}

export interface Win {
  player: Player;
  /** Every line of four or more, each from one end to the other. Usually one; a single disc can complete several. */
  lines: Pos[][];
  /** Every cell on a winning line, each listed once. */
  cells: Pos[];
}

/** The four directions a line can run in: across, down, and the two diagonals. */
export const LINE_DIRS: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

export function indexOf(row: number, col: number): number {
  return row * COLS + col;
}

export function other(player: Player): Player {
  return player === 1 ? 2 : 1;
}

export function createBoard(): Cell[] {
  return new Array<Cell>(COLS * ROWS).fill(0);
}

/** Builds a board from rows of text, top row first: `.` empty, `1` and `2` discs. For tests and examples. */
export function boardFrom(rows: readonly string[]): Cell[] {
  if (rows.length !== ROWS || rows.some((r) => r.length !== COLS)) throw new Error(`A board is ${ROWS} rows of ${COLS} characters`);
  return rows.flatMap((r) => [...r].map((ch): Cell => (ch === '1' ? 1 : ch === '2' ? 2 : 0)));
}

/** The row a disc dropped into `col` would land in, or -1 if the column is full or not on the board. */
export function landingRow(board: Board, col: number): number {
  if (!Number.isInteger(col) || col < 0 || col >= COLS) return -1;
  for (let row = ROWS - 1; row >= 0; row--) if (board[indexOf(row, col)] === 0) return row;
  return -1;
}

/** The columns that still have room, left to right. */
export function legalMoves(board: Board): number[] {
  const moves: number[] = [];
  for (let col = 0; col < COLS; col++) if (board[col] === 0) moves.push(col);
  return moves;
}

/** Drops a disc: the new board and the row it landed in, or null if the column is full. The board passed in is left alone. */
export function drop(board: Board, col: number, player: Player): { board: Cell[]; row: number } | null {
  const row = landingRow(board, col);
  if (row < 0) return null;
  const next = [...board];
  next[indexOf(row, col)] = player;
  return { board: next, row };
}

export function discCount(board: Board): number {
  let n = 0;
  for (const cell of board) if (cell !== 0) n++;
  return n;
}

export function isFull(board: Board): boolean {
  return board.every((cell) => cell !== 0);
}

/** The winning lines on the board, or null. Looks at the whole board, so it needs no "last move". */
export function findWin(board: Board): Win | null {
  const lines: Pos[][] = [];
  let player: Player | null = null;
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const cell = board[indexOf(row, col)];
      if (cell === 0) continue;
      for (const [dr, dc] of LINE_DIRS) {
        // Only start from the first disc of a run, so a line of five is one line, not two.
        const pr = row - dr;
        const pc = col - dc;
        if (pr >= 0 && pr < ROWS && pc >= 0 && pc < COLS && board[indexOf(pr, pc)] === cell) continue;
        const line: Pos[] = [];
        let r = row;
        let c = col;
        while (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[indexOf(r, c)] === cell) {
          line.push({ row: r, col: c });
          r += dr;
          c += dc;
        }
        if (line.length >= CONNECT) {
          lines.push(line);
          player = cell;
        }
      }
    }
  }
  if (player === null) return null;
  const seen = new Set<number>();
  const cells: Pos[] = [];
  for (const line of lines) {
    for (const pos of line) {
      const i = indexOf(pos.row, pos.col);
      if (!seen.has(i)) {
        seen.add(i);
        cells.push(pos);
      }
    }
  }
  return { player, lines, cells };
}

/** True when the disc at (row, col) is part of a line of four. Cheap enough for the CPU to ask after every move it tries. */
export function winsAt(board: Board, row: number, col: number): boolean {
  const cell = board[indexOf(row, col)];
  if (cell === 0) return false;
  for (const [dr, dc] of LINE_DIRS) {
    let run = 1;
    for (const sign of [1, -1]) {
      let r = row + dr * sign;
      let c = col + dc * sign;
      while (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[indexOf(r, c)] === cell) {
        run++;
        r += dr * sign;
        c += dc * sign;
      }
    }
    if (run >= CONNECT) return true;
  }
  return false;
}

/** A full board with no line of four. */
export function isDraw(board: Board): boolean {
  return isFull(board) && findWin(board) === null;
}

/** How a board stands: someone has won, it is drawn, or the game goes on. */
export function outcome(board: Board): { kind: 'win'; win: Win } | { kind: 'draw' } | { kind: 'open' } {
  const win = findWin(board);
  if (win) return { kind: 'win', win };
  return isFull(board) ? { kind: 'draw' } : { kind: 'open' };
}
