import { describe, expect, it } from 'vitest';
import { boardFrom, type Cell, createBoard, discCount, drop, findWin, indexOf, isDraw, isFull, landingRow, legalMoves, other, outcome, type Player, winsAt } from './board';
import { COLS, ROWS } from './config';

/** Plays the columns in order, players taking turns from player 1. */
function play(cols: readonly number[]): Cell[] {
  let board = createBoard();
  let player: Player = 1;
  for (const col of cols) {
    const next = drop(board, col, player);
    if (!next) throw new Error(`Column ${col} is full`);
    board = next.board;
    player = other(player);
  }
  return board;
}

const key = (cells: readonly { row: number; col: number }[]) => cells.map((c) => `${c.row},${c.col}`).sort();

/** A full board with no line of four anywhere. */
const DRAWN = ['112211', '221122', '112211', '221122', '112211', '221122'].map((row, r) => row + (r % 2 === 0 ? '2' : '1'));

describe('board', () => {
  it('starts empty with every column open', () => {
    const board = createBoard();
    expect(board).toHaveLength(COLS * ROWS);
    expect(discCount(board)).toBe(0);
    expect(legalMoves(board)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(findWin(board)).toBeNull();
    expect(isFull(board)).toBe(false);
    expect(outcome(board).kind).toBe('open');
  });

  it('drops a disc to the lowest free cell and stacks the next on top', () => {
    const first = drop(createBoard(), 3, 1)!;
    expect(first.row).toBe(ROWS - 1);
    expect(first.board[indexOf(ROWS - 1, 3)]).toBe(1);
    const second = drop(first.board, 3, 2)!;
    expect(second.row).toBe(ROWS - 2);
    expect(second.board[indexOf(ROWS - 2, 3)]).toBe(2);
    expect(landingRow(second.board, 3)).toBe(ROWS - 3);
    expect(landingRow(second.board, 0)).toBe(ROWS - 1);
  });

  it('leaves the board it was given alone', () => {
    const board = createBoard();
    drop(board, 0, 1);
    expect(discCount(board)).toBe(0);
  });

  it('rejects a full column and columns off the board', () => {
    const board = play([2, 2, 2, 2, 2, 2]);
    expect(landingRow(board, 2)).toBe(-1);
    expect(drop(board, 2, 1)).toBeNull();
    expect(legalMoves(board)).toEqual([0, 1, 3, 4, 5, 6]);
    expect(drop(board, -1, 1)).toBeNull();
    expect(drop(board, COLS, 1)).toBeNull();
    expect(drop(board, 1.5, 1)).toBeNull();
  });

  it('reads a board from text', () => {
    const board = boardFrom(['.......', '.......', '.......', '.......', '...2...', '..11...']);
    expect(board[indexOf(5, 2)]).toBe(1);
    expect(board[indexOf(4, 3)]).toBe(2);
    expect(discCount(board)).toBe(3);
    expect(() => boardFrom(['...'])).toThrow();
  });
});

describe('win detection', () => {
  it('finds a horizontal four', () => {
    const board = play([0, 0, 1, 1, 2, 2, 3]);
    const win = findWin(board)!;
    expect(win.player).toBe(1);
    expect(key(win.cells)).toEqual(['5,0', '5,1', '5,2', '5,3']);
    expect(win.lines).toHaveLength(1);
    expect(winsAt(board, 5, 3)).toBe(true);
    expect(winsAt(board, 4, 0)).toBe(false);
  });

  it('finds a vertical four', () => {
    const board = play([4, 5, 4, 5, 4, 5, 4]);
    const win = findWin(board)!;
    expect(win.player).toBe(1);
    expect(key(win.cells)).toEqual(['2,4', '3,4', '4,4', '5,4']);
    expect(winsAt(board, 2, 4)).toBe(true);
  });

  it('finds a diagonal rising to the right', () => {
    const board = boardFrom(['.......', '.......', '...1...', '..12...', '.122...', '1222...']);
    const win = findWin(board)!;
    expect(win.player).toBe(1);
    expect(key(win.cells)).toEqual(['2,3', '3,2', '4,1', '5,0']);
    expect(winsAt(board, 3, 2)).toBe(true);
  });

  it('finds a diagonal falling to the right', () => {
    const board = boardFrom(['.......', '.......', '...2...', '...12..', '...112.', '...1112']);
    const win = findWin(board)!;
    expect(win.player).toBe(2);
    expect(key(win.cells)).toEqual(['2,3', '3,4', '4,5', '5,6']);
    expect(winsAt(board, 5, 6)).toBe(true);
  });

  it('finds lines that touch the edges and corners', () => {
    expect(findWin(boardFrom(['...2222', '...1112', '...2221', '...1112', '...2221', '...1112']))!.player).toBe(2);
    const right = findWin(boardFrom(['.......', '.......', '......1', '......1', '......1', '......1']))!;
    expect(key(right.cells)).toEqual(['2,6', '3,6', '4,6', '5,6']);
    const top = findWin(boardFrom(['1......', '1......', '1......', '1......', '2......', '2......']))!;
    expect(key(top.cells)).toEqual(['0,0', '1,0', '2,0', '3,0']);
    const corner = findWin(boardFrom(['......1', '.....12', '....122', '...1222', '...1211', '...1222']))!;
    expect(key(corner.cells)).toEqual(['0,6', '1,5', '2,4', '3,3']);
  });

  it('does not wrap a line around the sides of the board', () => {
    // Three at the end of one row and one at the start of the next are neighbours in the array only.
    const board = boardFrom(['.......', '.......', '.......', '.......', '1......', '2...111']);
    expect(findWin(board)).toBeNull();
    expect(winsAt(board, 4, 0)).toBe(false);
  });

  it('does not count three in a row, or a broken four', () => {
    expect(findWin(boardFrom(['.......', '.......', '.......', '.......', '.......', '111.1..']))).toBeNull();
    expect(findWin(boardFrom(['.......', '.......', '.......', '.......', '.......', '1121...']))).toBeNull();
  });

  it('reports five in a row as one line', () => {
    const win = findWin(boardFrom(['.......', '.......', '.......', '.......', '.......', '11111..']))!;
    expect(win.lines).toHaveLength(1);
    expect(win.lines[0]).toHaveLength(5);
    expect(win.cells).toHaveLength(5);
  });

  it('reports every line one disc completes, with shared cells listed once', () => {
    const win = findWin(boardFrom(['.......', '.......', '1......', '1......', '1......', '1111...']))!;
    expect(win.lines).toHaveLength(2);
    expect(win.cells).toHaveLength(7);
  });

  it('orders each line from one end to the other', () => {
    const win = findWin(play([0, 0, 1, 1, 2, 2, 3]))!;
    expect(win.lines[0].map((c) => c.col)).toEqual([0, 1, 2, 3]);
  });
});

describe('draws', () => {
  it('calls a full board with no line a draw', () => {
    const board = boardFrom(DRAWN);
    expect(isFull(board)).toBe(true);
    expect(findWin(board)).toBeNull();
    expect(isDraw(board)).toBe(true);
    expect(legalMoves(board)).toEqual([]);
    expect(outcome(board).kind).toBe('draw');
  });

  it('does not call a full board with a line a draw', () => {
    const rows = [...DRAWN];
    rows[0] = '1111' + rows[0].slice(4);
    const board = boardFrom(rows);
    expect(isFull(board)).toBe(true);
    expect(isDraw(board)).toBe(false);
    expect(outcome(board).kind).toBe('win');
  });

  it('does not call an unfinished board a draw', () => {
    expect(isDraw(play([3, 3, 4]))).toBe(false);
  });
});
