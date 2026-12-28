import { dailyRng, type DailyRun, dailyRunFrom, dailySeed, dayNumber, fnv1a } from './rng';
import { isRecord, loadJSON, removeJSON, saveJSON } from './storage';

/**
 * An unfinished board, kept so a closed tab or a reclaimed page does not lose it: the part of the
 * save every grid game shares, and how a menu and a game scene pick it up again. Reading trusts
 * nothing. No Phaser here.
 *
 * The saved shape is an object of whole numbers, because that is all the arcade's backups carry for
 * a game's own key (see SAVE_KEYS in a game's trophies.ts). Beside the game's own fields it has:
 *
 *   v    the version of this shape
 *   d    the difficulty, as its place in the game's difficulty order
 *   day  0 for a board picked on the menu, or the day of a daily board as yyyymmdd
 *   t    the time played so far, in whole milliseconds
 *   sum  a checksum of every other field
 *
 * Merging two backups combines a game's records field by field, which would splice two different
 * boards into one. The checksum is there for that: a spliced board does not add up, so it is
 * dropped instead of played.
 */

const VERSION = 1;
/** The longest time a saved board may carry: 100 hours. */
const MAX_ELAPSED_MS = 360_000_000;
/** The fields that are not the game's own: v, d, day, t and sum. */
const ENVELOPE_FIELDS = 5;

export const whole = (value: unknown, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max;

/** FNV-1a over every field but `sum`, in key order. */
export function checksum(fields: Record<string, unknown>): number {
  return fnv1a(Object.keys(fields).sort().filter((key) => key !== 'sum').map((key) => `${key}=${String(fields[key])};`).join(''));
}

/** Reads and verifies the shared header (v, d, day, t, sum); returns null on any mismatch or non-today daily. */
export function readEnvelope<D extends string>(
  raw: unknown,
  opts: { difficulties: readonly D[]; dailyDifficulty: D; fieldsFor: (difficulty: D) => number; today?: string },
): { raw: Record<string, unknown>; difficulty: D; day: string | null; elapsedMs: number } | null {
  const { difficulties, dailyDifficulty, fieldsFor, today = dailySeed() } = opts;
  if (!isRecord(raw) || raw.v !== VERSION || !whole(raw.d, difficulties.length - 1)) return null;
  const difficulty = difficulties[raw.d];
  if (Object.keys(raw).length !== ENVELOPE_FIELDS + fieldsFor(difficulty)) return null;
  if (!whole(raw.day, 99_991_231) || !whole(raw.t, MAX_ELAPSED_MS) || raw.sum !== checksum(raw)) return null;
  // A daily board is only that day's puzzle: yesterday's is not offered again.
  if (raw.day !== 0 && (raw.day !== dayNumber(today) || difficulty !== dailyDifficulty)) return null;
  return { raw, difficulty, day: raw.day === 0 ? null : today, elapsedMs: raw.t };
}

/** Wraps game-specific whole-number fields in the saved-run envelope with its checksum. */
export function writeEnvelope<D extends string>(
  run: { difficulty: D; day: string | null; elapsedMs: number },
  difficulties: readonly D[],
  fields: Record<string, number>,
): Record<string, number> {
  const saved: Record<string, number> = {
    v: VERSION,
    d: difficulties.indexOf(run.difficulty),
    day: run.day === null ? 0 : dayNumber(run.day),
    t: Math.max(0, Math.min(MAX_ELAPSED_MS, Math.floor(run.elapsedMs))),
    ...fields,
  };
  saved.sum = checksum(saved);
  return saved;
}

/** Storage helpers for one unfinished run; an unreadable save is removed on load. */
export function savedSlot<T>(
  key: string,
  decode: (raw: unknown, today?: string) => T | null,
  encode: (value: T) => Record<string, number>,
  canSave: (value: T) => boolean = () => true,
) {
  return {
    save: (value: T): boolean => canSave(value) && saveJSON(key, encode(value)),
    load: (today: string = dailySeed()): T | null => {
      const raw = loadJSON<unknown>(key, null);
      if (raw === null) return null;
      const value = decode(raw, today);
      if (!value) removeJSON(key);
      return value;
    },
    clear: (): void => removeJSON(key),
  };
}

/** Whether an unfinished run is kept: started, not finished, and not a replay of a past daily. */
export function keepsProgress(started: boolean, finished: boolean, pastDaily: boolean): boolean {
  return started && !finished && !pastDaily;
}

/**
 * What a menu does with the data it was started with: the data to start the game scene with, or the
 * saved run to offer. Phaser keeps a scene's data for a later start that passes none (MAIN MENU on
 * the pause screen), so a choice is cleared here and used once.
 */
export function takeResumeChoice<S>(
  data: { resume?: boolean; fresh?: boolean; daily?: boolean },
  load: () => S | null,
): { start: { resume?: boolean; daily?: boolean } | null; saved: S | null } {
  const { resume, fresh, daily } = data;
  data.resume = data.fresh = data.daily = false;
  if (resume || daily) return { start: resume ? { resume } : { daily }, saved: null };
  return { start: null, saved: fresh ? null : load() };
}

/** Picks the run a game scene starts: a resumed save (a saved daily is always today's), else a fresh daily or menu run. */
export function resolveRun<D extends string, S extends { difficulty: D; day: string | null }>(
  gameId: string,
  data: { difficulty?: D; daily?: boolean; resume?: boolean },
  opts: { load: () => S | null; dailyDifficulty: D; difficulties: Record<D, unknown>; fallback: D },
): { resumed: S | null; daily: DailyRun | null; difficulty: D } {
  const resumed = data.resume ? opts.load() : null;
  if (resumed) {
    const { day, difficulty } = resumed;
    return { resumed, daily: day === null ? null : { day, past: false, rng: (part) => dailyRng(gameId, day, part) }, difficulty };
  }
  const daily = dailyRunFrom(data, gameId);
  const difficulty = daily ? opts.dailyDifficulty : data.difficulty && data.difficulty in opts.difficulties ? data.difficulty : opts.fallback;
  return { resumed: null, daily, difficulty };
}
