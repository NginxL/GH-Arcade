import { type Board, createBoard, neighbors } from './board';
import { BOARD_KEY, DAILY_DIFFICULTY, DIFFICULTIES, DIFFICULTY_ORDER, type DifficultyId } from './config';
import { readEnvelope, savedSlot, whole, writeEnvelope } from '../../shared/saved-run';

/**
 * The unfinished board, kept so a closed tab or a reclaimed page does not lose it: how it is written
 * down, and how it is read back, which trusts nothing. No Phaser here.
 *
 * The saved shape wraps these whole-number fields in shared/saved-run.ts's envelope (v, d, day, t, sum):
 *
 *   pf                 1 once a flag has been placed (the Bare Hands trophy asks)
 *   m<r>, o<r>, f<r>   one number per row: its mines, its opened cells and its flags, a bit per column
 */

export interface SavedGame {
  difficulty: DifficultyId;
  /** The day of a daily board (yyyy-mm-dd), or null for a board picked on the menu. */
  day: string | null;
  elapsedMs: number;
  /** True once the player has placed a flag on this board. */
  placedFlag: boolean;
  /** The board, with its mines placed and still being played. */
  board: Board;
}

/** One row of a per-cell list as a number, a bit per column. */
function rowBits(cells: readonly boolean[], cols: number, row: number): number {
  let bits = 0;
  for (let c = 0; c < cols; c++) if (cells[row * cols + c]) bits += 2 ** c;
  return bits;
}

/** True when a game is worth saving and can be read back: its mines are down and it is not over. */
export function canSave(game: SavedGame): boolean {
  return game.board.placed && game.board.status === 'playing';
}

/** The saved shape of a game in progress (see the top of this file). */
export function gameToSaved(game: SavedGame): Record<string, number> {
  const { board } = game;
  const fields: Record<string, number> = { pf: game.placedFlag ? 1 : 0 };
  for (let r = 0; r < board.rows; r++) {
    fields[`m${r}`] = rowBits(board.mines, board.cols, r);
    fields[`o${r}`] = rowBits(board.revealed, board.cols, r);
    fields[`f${r}`] = rowBits(board.flagged, board.cols, r);
  }
  return writeEnvelope(game, DIFFICULTY_ORDER, fields);
}

/**
 * The game in whatever was saved or restored from a backup, or null when it cannot be played: any
 * field missing, extra, out of range or not adding up to the checksum, a board that does not fit its
 * difficulty (size, mine count), an opened mine, a flag on an opened cell, a board with nothing
 * opened or nothing left to open, or a daily board from a day other than `today`.
 */
export function gameFromSaved(raw: unknown, today?: string): SavedGame | null {
  const env = readEnvelope(raw, {
    difficulties: DIFFICULTY_ORDER,
    dailyDifficulty: DAILY_DIFFICULTY,
    fieldsFor: (id) => 1 + 3 * DIFFICULTIES[id].rows,
    today,
  });
  if (!env) return null;
  const pf = env.raw.pf;
  if (!whole(pf, 1)) return null;
  const { difficulty, day, elapsedMs } = env;
  const size = DIFFICULTIES[difficulty];
  const { cols, rows } = size;

  const board = createBoard(size);
  let mines = 0;
  let opened = 0;
  const max = 2 ** cols - 1;
  for (let r = 0; r < rows; r++) {
    const m = env.raw[`m${r}`];
    const o = env.raw[`o${r}`];
    const f = env.raw[`f${r}`];
    if (!whole(m, max) || !whole(o, max) || !whole(f, max)) return null;
    // An opened cell is neither a mine nor flagged.
    if ((o & m) !== 0 || (o & f) !== 0) return null;
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const bit = 1 << c;
      board.mines[i] = (m & bit) !== 0;
      board.revealed[i] = (o & bit) !== 0;
      board.flagged[i] = (f & bit) !== 0;
      if (board.mines[i]) mines++;
      if (board.revealed[i]) opened++;
      if (board.flagged[i]) board.flags++;
    }
  }
  const safe = cols * rows - board.mineCount;
  if (mines !== board.mineCount || opened < 1 || opened >= safe) return null;
  if (board.flags > 0 && pf !== 1) return null;
  for (let i = 0; i < cols * rows; i++) board.counts[i] = neighbors(board, i).filter((n) => board.mines[n]).length;
  board.placed = true;
  board.status = 'playing';
  board.safeLeft = safe - opened;
  return { difficulty, day, elapsedMs, placedFlag: pf === 1, board };
}

const slot = savedSlot(BOARD_KEY, gameFromSaved, gameToSaved, canSave);
/** Saves a game in progress. False when there is nothing to save yet or the browser refuses. */
export const saveGame = slot.save;
/** The unfinished game on this device, or null. A save that cannot be played is forgotten. */
export const loadSavedGame = slot.load;
/** Forgets the saved game: it was won, lost, or given up for a new board. */
export const clearSavedGame = slot.clear;
