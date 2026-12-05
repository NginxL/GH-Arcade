import { BLANK, cluesOf, FILLED, isSolved, MARKED } from './clues';
import { BOARD_KEY, DAILY_DIFFICULTY, DIFFICULTIES, DIFFICULTY_ORDER, type DifficultyId } from './config';
import type { Puzzle } from './generator';
import { solvePuzzle } from './solver';
import { dailySeed } from '../../shared/rng';
import { isRecord, loadJSON, removeJSON, saveJSON } from '../../shared/storage';

/**
 * The unfinished puzzle, kept so a closed tab or a reclaimed page does not lose it: how it is
 * written down, and how it is read back, which trusts nothing. No Phaser here.
 *
 * The saved shape is an object of whole numbers, because that is all the arcade's backups carry for
 * a game's own key (see SAVE_KEYS in trophies.ts):
 *
 *   v    the version of this shape
 *   d    the difficulty, as its place in DIFFICULTY_ORDER
 *   day  0 for a puzzle picked on the menu, or the day of a daily puzzle as yyyymmdd
 *   t    the time played so far, in whole milliseconds
 *   p<r>, f<r>, x<r>   one number per row: the picture the clues come from, the cells the player
 *                      has filled and the cells marked with an X, a bit per column
 *   sum  a checksum of every other field
 *
 * Merging two backups combines a game's records field by field, which would splice two different
 * puzzles into one. The checksum is there for that: a spliced puzzle does not add up, so it is
 * dropped instead of played.
 */

const VERSION = 1;
/** The longest time a saved puzzle may carry: 100 hours. */
const MAX_ELAPSED_MS = 360_000_000;
/** The fields that are not rows: v, d, day, t and sum. */
const FIXED_FIELDS = 5;

export interface SavedGame {
  difficulty: DifficultyId;
  /** The day of a daily puzzle (yyyy-mm-dd), or null for a puzzle picked on the menu. */
  day: string | null;
  elapsedMs: number;
  /** The picture the clues were taken from: FILLED or BLANK per cell, row by row. */
  picture: number[];
  /** What the player has put down: BLANK, FILLED or MARKED per cell, row by row. */
  cells: number[];
}

/** A daily puzzle's day as a number: "2026-12-04" is 20261204. */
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

/** One row of a board as a number, with a bit for every column holding `state`. */
function rowBits(cells: readonly number[], size: number, row: number, state: number): number {
  let bits = 0;
  for (let c = 0; c < size; c++) if (cells[row * size + c] === state) bits += 2 ** c;
  return bits;
}

/** The puzzle a picture makes: its clues, and whether line logic alone solves it. */
export function puzzleFromPicture(picture: readonly number[], size: number): Puzzle {
  const clues = cluesOf(picture, size);
  return { size, picture: [...picture], clues, lineSolvable: solvePuzzle(clues).solved, attempts: 0 };
}

/** The saved shape of a puzzle in progress (see the top of this file). */
export function gameToSaved(game: SavedGame): Record<string, number> {
  const { size } = DIFFICULTIES[game.difficulty];
  const saved: Record<string, number> = {
    v: VERSION,
    d: DIFFICULTY_ORDER.indexOf(game.difficulty),
    day: game.day === null ? 0 : dayNumber(game.day),
    t: Math.max(0, Math.min(MAX_ELAPSED_MS, Math.floor(game.elapsedMs))),
  };
  for (let r = 0; r < size; r++) {
    saved[`p${r}`] = rowBits(game.picture, size, r, FILLED);
    saved[`f${r}`] = rowBits(game.cells, size, r, FILLED);
    saved[`x${r}`] = rowBits(game.cells, size, r, MARKED);
  }
  saved.sum = checksum(saved);
  return saved;
}

const whole = (value: unknown, max: number): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max;

/**
 * The puzzle in whatever was saved or restored from a backup, or null when it cannot be played: any
 * field missing, extra, out of range or not adding up to the checksum, a picture with nothing in
 * it, a cell both filled and marked, a board that already answers its clues, or a daily puzzle from
 * a day other than `today`.
 */
export function gameFromSaved(raw: unknown, today: string = dailySeed()): SavedGame | null {
  if (!isRecord(raw) || raw.v !== VERSION || !whole(raw.d, DIFFICULTY_ORDER.length - 1)) return null;
  const difficulty = DIFFICULTY_ORDER[raw.d];
  const { size } = DIFFICULTIES[difficulty];
  if (Object.keys(raw).length !== FIXED_FIELDS + 3 * size) return null;
  if (!whole(raw.day, 99_991_231) || !whole(raw.t, MAX_ELAPSED_MS) || raw.sum !== checksum(raw)) return null;
  // A daily puzzle is only that day's puzzle: yesterday's is not offered again.
  if (raw.day !== 0 && (raw.day !== dayNumber(today) || difficulty !== DAILY_DIFFICULTY)) return null;

  const picture: number[] = [];
  const cells: number[] = [];
  const max = 2 ** size - 1;
  for (let r = 0; r < size; r++) {
    const p = raw[`p${r}`];
    const f = raw[`f${r}`];
    const x = raw[`x${r}`];
    if (!whole(p, max) || !whole(f, max) || !whole(x, max) || (f & x) !== 0) return null;
    for (let c = 0; c < size; c++) {
      const bit = 1 << c;
      picture.push((p & bit) !== 0 ? FILLED : BLANK);
      cells.push((f & bit) !== 0 ? FILLED : (x & bit) !== 0 ? MARKED : BLANK);
    }
  }
  if (!picture.includes(FILLED) || isSolved(cells, size, cluesOf(picture, size))) return null;
  return { difficulty, day: raw.day === 0 ? null : today, elapsedMs: raw.t, picture, cells };
}

/** Saves a puzzle in progress. False when the browser refuses. */
export function saveGame(game: SavedGame): boolean {
  return saveJSON(BOARD_KEY, gameToSaved(game));
}

/** The unfinished puzzle on this device, or null. A save that cannot be played is forgotten. */
export function loadSavedGame(today: string = dailySeed()): SavedGame | null {
  const raw = loadJSON<unknown>(BOARD_KEY, null);
  if (raw === null) return null;
  const game = gameFromSaved(raw, today);
  if (!game) removeJSON(BOARD_KEY);
  return game;
}

/** Forgets the saved puzzle: it was solved, or given up for a new one. */
export function clearSavedGame(): void {
  removeJSON(BOARD_KEY);
}
