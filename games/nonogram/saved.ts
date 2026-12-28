import { BLANK, cluesOf, FILLED, isSolved, MARKED } from './clues';
import { BOARD_KEY, DAILY_DIFFICULTY, DIFFICULTIES, DIFFICULTY_ORDER, type DifficultyId } from './config';
import type { Puzzle } from './generator';
import { solvePuzzle } from './solver';
import { readEnvelope, savedSlot, whole, writeEnvelope } from '../../shared/saved-run';

/**
 * The unfinished puzzle, kept so a closed tab or a reclaimed page does not lose it: how it is
 * written down, and how it is read back, which trusts nothing. No Phaser here.
 *
 * The saved shape wraps these whole-number fields in shared/saved-run.ts's envelope (v, d, day, t, sum):
 *
 *   p<r>, f<r>, x<r>   one number per row: the picture the clues come from, the cells the player
 *                      has filled and the cells marked with an X, a bit per column
 */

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
  const fields: Record<string, number> = {};
  for (let r = 0; r < size; r++) {
    fields[`p${r}`] = rowBits(game.picture, size, r, FILLED);
    fields[`f${r}`] = rowBits(game.cells, size, r, FILLED);
    fields[`x${r}`] = rowBits(game.cells, size, r, MARKED);
  }
  return writeEnvelope(game, DIFFICULTY_ORDER, fields);
}

/**
 * The puzzle in whatever was saved or restored from a backup, or null when it cannot be played: any
 * field missing, extra, out of range or not adding up to the checksum, a picture with nothing in
 * it, a cell both filled and marked, a board that already answers its clues, or a daily puzzle from
 * a day other than `today`.
 */
export function gameFromSaved(raw: unknown, today?: string): SavedGame | null {
  const env = readEnvelope(raw, {
    difficulties: DIFFICULTY_ORDER,
    dailyDifficulty: DAILY_DIFFICULTY,
    fieldsFor: (id) => 3 * DIFFICULTIES[id].size,
    today,
  });
  if (!env) return null;
  const { difficulty, day, elapsedMs } = env;
  const { size } = DIFFICULTIES[difficulty];

  const picture: number[] = [];
  const cells: number[] = [];
  const max = 2 ** size - 1;
  for (let r = 0; r < size; r++) {
    const p = env.raw[`p${r}`];
    const f = env.raw[`f${r}`];
    const x = env.raw[`x${r}`];
    if (!whole(p, max) || !whole(f, max) || !whole(x, max) || (f & x) !== 0) return null;
    for (let c = 0; c < size; c++) {
      const bit = 1 << c;
      picture.push((p & bit) !== 0 ? FILLED : BLANK);
      cells.push((f & bit) !== 0 ? FILLED : (x & bit) !== 0 ? MARKED : BLANK);
    }
  }
  if (!picture.includes(FILLED) || isSolved(cells, size, cluesOf(picture, size))) return null;
  return { difficulty, day, elapsedMs, picture, cells };
}

const slot = savedSlot(BOARD_KEY, gameFromSaved, gameToSaved);
/** Saves a puzzle in progress. False when the browser refuses. */
export const saveGame = slot.save;
/** The unfinished puzzle on this device, or null. A save that cannot be played is forgotten. */
export const loadSavedGame = slot.load;
/** Forgets the saved puzzle: it was solved, or given up for a new one. */
export const clearSavedGame = slot.clear;
