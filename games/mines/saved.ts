import { type Board, createBoard, neighbors } from './board';
import { BOARD_KEY, DAILY_DIFFICULTY, DIFFICULTIES, DIFFICULTY_ORDER, type DifficultyId } from './config';
import { dailySeed } from '../../shared/rng';
import { isRecord, loadJSON, removeJSON, saveJSON } from '../../shared/storage';

/**
 * The unfinished board, kept so a closed tab or a reclaimed page does not lose it: how it is written
 * down, and how it is read back, which trusts nothing. No Phaser here.
 *
 * The saved shape is an object of whole numbers, because that is all the arcade's backups carry for
 * a game's own key (see SAVE_KEYS in trophies.ts):
 *
 *   v    the version of this shape
 *   d    the difficulty, as its place in DIFFICULTY_ORDER
 *   day  0 for a board picked on the menu, or the day of a daily board as yyyymmdd
 *   t    the time played so far, in whole milliseconds
 *   pf   1 once a flag has been placed (the Bare Hands trophy asks)
 *   m<r>, o<r>, f<r>   one number per row: its mines, its opened cells and its flags, a bit per column
 *   sum  a checksum of every other field
 *
 * Merging two backups combines a game's records field by field, which would splice two different
 * boards into one. The checksum is there for that: a spliced board does not add up, so it is
 * dropped instead of played.
 */

const VERSION = 1;
/** The longest time a saved board may carry: 100 hours. */
const MAX_ELAPSED_MS = 360_000_000;
/** The fields that are not rows: v, d, day, t, pf and sum. */
const FIXED_FIELDS = 6;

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

/** A daily board's day as a number: "2026-12-04" is 20261204. */
function dayNumber(day: string): number {
  return Number(day.replaceAll('-', ''));
}

/** FNV-1a over every field but `sum`, in key order. */
function checksum(fields: Record<string, unknown>): number {
  let hash = 0x811c9dc5;
  for (const key of Object.keys(fields).sort()) {
    if (key === 'sum') continue;
    const text = `${key}=${String(fields[key])};`;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  }
  return hash >>> 0;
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
  const saved: Record<string, number> = {
    v: VERSION,
    d: DIFFICULTY_ORDER.indexOf(game.difficulty),
    day: game.day === null ? 0 : dayNumber(game.day),
    t: Math.max(0, Math.min(MAX_ELAPSED_MS, Math.floor(game.elapsedMs))),
    pf: game.placedFlag ? 1 : 0,
  };
  for (let r = 0; r < board.rows; r++) {
    saved[`m${r}`] = rowBits(board.mines, board.cols, r);
    saved[`o${r}`] = rowBits(board.revealed, board.cols, r);
    saved[`f${r}`] = rowBits(board.flagged, board.cols, r);
  }
  saved.sum = checksum(saved);
  return saved;
}

const whole = (value: unknown, max: number): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max;

/**
 * The game in whatever was saved or restored from a backup, or null when it cannot be played: any
 * field missing, extra, out of range or not adding up to the checksum, a board that does not fit its
 * difficulty (size, mine count), an opened mine, a flag on an opened cell, a board with nothing
 * opened or nothing left to open, or a daily board from a day other than `today`.
 */
export function gameFromSaved(raw: unknown, today: string = dailySeed()): SavedGame | null {
  if (!isRecord(raw) || raw.v !== VERSION || !whole(raw.d, DIFFICULTY_ORDER.length - 1)) return null;
  const difficulty = DIFFICULTY_ORDER[raw.d];
  const size = DIFFICULTIES[difficulty];
  const { cols, rows } = size;
  if (Object.keys(raw).length !== FIXED_FIELDS + 3 * rows) return null;
  if (!whole(raw.day, 99_991_231) || !whole(raw.t, MAX_ELAPSED_MS) || !whole(raw.pf, 1) || raw.sum !== checksum(raw)) return null;
  // A daily board is only that day's puzzle: yesterday's is not offered again.
  if (raw.day !== 0 && (raw.day !== dayNumber(today) || difficulty !== DAILY_DIFFICULTY)) return null;

  const board = createBoard(size);
  let mines = 0;
  let opened = 0;
  for (let r = 0; r < rows; r++) {
    const m = raw[`m${r}`];
    const o = raw[`o${r}`];
    const f = raw[`f${r}`];
    const max = 2 ** cols - 1;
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
  if (board.flags > 0 && raw.pf !== 1) return null;
  for (let i = 0; i < cols * rows; i++) board.counts[i] = neighbors(board, i).filter((n) => board.mines[n]).length;
  board.placed = true;
  board.status = 'playing';
  board.safeLeft = safe - opened;
  return { difficulty, day: raw.day === 0 ? null : today, elapsedMs: raw.t, placedFlag: raw.pf === 1, board };
}

/** Saves a game in progress. False when there is nothing to save yet or the browser refuses. */
export function saveGame(game: SavedGame): boolean {
  return canSave(game) && saveJSON(BOARD_KEY, gameToSaved(game));
}

/** The unfinished game on this device, or null. A save that cannot be played is forgotten. */
export function loadSavedGame(today: string = dailySeed()): SavedGame | null {
  const raw = loadJSON<unknown>(BOARD_KEY, null);
  if (raw === null) return null;
  const game = gameFromSaved(raw, today);
  if (!game) removeJSON(BOARD_KEY);
  return game;
}

/** Forgets the saved game: it was won, lost, or given up for a new board. */
export function clearSavedGame(): void {
  removeJSON(BOARD_KEY);
}
