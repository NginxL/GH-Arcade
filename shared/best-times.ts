import { isRecord, loadJSON, saveJSON } from './storage';

/**
 * A game's best time for each of its difficulties, saved as one object under one key, e.g.
 * `{ "easy": 42, "hard": 310 }`. Times are whole seconds and lower is better. One copy of the
 * rules, so a fix to how a time is checked or shown reaches every game that keeps them.
 *
 *   const best = bestTimes('mygame:best-times', DIFFICULTY_ORDER);
 *   const isBest = best.save('easy', seconds);
 *   const times = best.load();
 *
 * The game still lists the key in its trophies.ts (BEST_KEYS and SAVE_KEYS, merged 'lower').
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

export interface BestTimesStore<K extends string> {
  /** Best times from saved data of any shape. */
  parse(raw: unknown): BestTimes<K>;
  /** The saved best times. */
  load(): BestTimes<K>;
  /** Records a time and returns true if it is a new best for that difficulty. */
  save(id: K, seconds: number): boolean;
}

/** The best times a game keeps under storage key `key`, one for each of `ids`. */
export function bestTimes<K extends string>(key: string, ids: readonly K[]): BestTimesStore<K> {
  const parse = (raw: unknown) => parseBestTimes(raw, ids);
  const load = () => parse(loadJSON<unknown>(key, {}));
  return {
    parse,
    load,
    save(id, seconds) {
      const { times, isBest } = withTime(load(), id, seconds);
      if (isBest) saveJSON(key, times);
      return isBest;
    },
  };
}
