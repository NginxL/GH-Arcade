import { BEST_TIMES_KEY, type Difficulty, type DifficultyId, DIFFICULTY_ORDER } from './config';
import { bestTimes, type BestTimes as SharedBestTimes, withTime as sharedWithTime } from '../../shared/best-times';

/**
 * Neon Mines scores and best times. The arcade keeps one best score per game (higher is better), so
 * a cleared board scores its difficulty's base plus a bonus for speed; the best time for each
 * difficulty is kept beside it (the rules for those are in shared/best-times.ts). No Phaser here.
 */

export { formatTime } from '../../shared/best-times';

/** Score for a cleared board after `seconds`. */
export function winScore(d: Difficulty, seconds: number): number {
  return d.base + Math.max(0, d.par - Math.floor(seconds)) * d.perSecond;
}

/** Score for a lost board with `cleared` safe cells uncovered. */
export function lossScore(d: Difficulty, cleared: number): number {
  return Math.max(0, cleared) * d.perCell;
}

/** The best clear time for each difficulty, in whole seconds. */
export type BestTimes = SharedBestTimes<DifficultyId>;

const BEST = bestTimes(BEST_TIMES_KEY, DIFFICULTY_ORDER);

/** Best times from saved data, dropping anything that is not a time for a known difficulty. */
export function parseBestTimes(raw: unknown): BestTimes {
  return BEST.parse(raw);
}

/** The times with a new clear added: `isBest` when it beat (or set) the difficulty's best. */
export function withTime(times: BestTimes, id: DifficultyId, seconds: number): { times: BestTimes; isBest: boolean } {
  return sharedWithTime(times, id, seconds);
}

export function loadBestTimes(): BestTimes {
  return BEST.load();
}

/** Records a clear and returns true if it is a new best time for that difficulty. */
export function saveClearTime(id: DifficultyId, seconds: number): boolean {
  return BEST.save(id, seconds);
}
