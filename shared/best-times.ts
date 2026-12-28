import { countsAsRecord } from './frame';
import { isRecord, loadJSON, savedNumber, saveJSON } from './storage';

/**
 * A game's best time or score for each of its modes or difficulties, saved as one object under one
 * key, e.g. `{ "easy": 42, "hard": 310 }`. Times are whole seconds (lower is better); scores keep
 * positive finite numbers with missing modes as 0 (higher is better).
 *
 *   const best = bestTimes('mygame:best-times', DIFFICULTY_ORDER);
 *   const isBest = best.save('easy', seconds);
 *   const times = best.load();
 *
 * The game still lists the key in its trophies.ts (BEST_KEYS, and SAVE_KEYS as 'lower' or 'higher').
 */

/** The best time for each difficulty id, in whole seconds. */
export type BestTimes<K extends string = string> = Partial<Record<K, number>>;

/** Best times from saved data, dropping anything that is not a time for one of `ids`. */
export function parseBestTimes<K extends string>(raw: unknown, ids: readonly K[]): BestTimes<K> {
  const out: BestTimes<K> = {};
  if (!isRecord(raw)) return out;
  for (const id of ids) {
    const t = raw[id];
    if (typeof t === 'number' && Number.isFinite(t) && t >= 0) out[id] = Math.floor(t);
  }
  return out;
}

/** Best scores from saved data: 0 for each of `ids` without a well-formed one. */
function parseBestScores<K extends string>(raw: unknown, ids: readonly K[]): Record<K, number> {
  const data = isRecord(raw) ? raw : {};
  return Object.fromEntries(ids.map((id) => [id, savedNumber(data[id])])) as Record<K, number>;
}

/** The times with a new one added: `isBest` when it beat (or set) the difficulty's best. */
export function withTime<K extends string>(times: BestTimes<K>, id: K, seconds: number): { times: BestTimes<K>; isBest: boolean } {
  const s = Math.max(0, Math.floor(seconds));
  const old = times[id];
  if (old !== undefined && old <= s) return { times, isBest: false };
  return { times: { ...times, [id]: s }, isBest: true };
}

/** Seconds as m:ss, e.g. 83 is "1:23". */
export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export interface BestTimesStore<K extends string, T = BestTimes<K>> {
  /** Best records from saved data of any shape. */
  parse(raw: unknown): T;
  /** The saved best records. */
  load(): T;
  /** Records a value and returns true if it is a new best for that entry. A run that may set no record (countsAsRecord) changes nothing. */
  save(id: K, value: number): boolean;
}

/** The best times or scores a game keeps under storage key `key`, one for each of `ids`. */
export function bestRecords<K extends string>(key: string, ids: readonly K[], better: 'lower'): BestTimesStore<K>;
export function bestRecords<K extends string>(key: string, ids: readonly K[], better: 'higher'): BestTimesStore<K, Record<K, number>>;
export function bestRecords<K extends string>(key: string, ids: readonly K[], better: 'lower' | 'higher'): BestTimesStore<K, BestTimes<K>> {
  const lower = better === 'lower';
  const parse = (raw: unknown): BestTimes<K> => (lower ? parseBestTimes(raw, ids) : parseBestScores(raw, ids));
  const load = () => parse(loadJSON<unknown>(key, {}));
  return {
    parse,
    load,
    save(id, value) {
      if (!countsAsRecord()) return false;
      const old = load();
      const bests = lower ? withTime(old, id, value).times : value > (old[id] ?? 0) ? { ...old, [id]: value } : old;
      if (bests === old) return false;
      saveJSON(key, bests);
      return true;
    },
  };
}

/** The best times a game keeps under storage key `key`, one for each of `ids`. */
export function bestTimes<K extends string>(key: string, ids: readonly K[]): BestTimesStore<K> {
  return bestRecords(key, ids, 'lower');
}
