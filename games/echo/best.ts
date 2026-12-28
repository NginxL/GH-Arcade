import { bestRecords } from '../../shared/best-times';
import type { ModeName } from './config';

/**
 * Best score per mode. The arcade keeps one best score per game (shown on the hub, the menu and the
 * game-over screen); Blitz pays double for everything, so each mode also keeps its own here and the
 * in-game BEST is always one the mode being played can reach. No Phaser here.
 */

export type ModeBests = Record<ModeName, number>;

/** Listed in trophies.ts as a BEST_KEY and a SAVE_KEY, so it is reset and backed up with the other bests. */
export const MODE_BEST_KEY = 'echo:mode-best';
const best = bestRecords(MODE_BEST_KEY, ['classic', 'blitz'] as const, 'higher');

/** Reads a saved value, keeping only well-formed scores, so stale or hand-edited data cannot throw. */
export const { parse: parseBests, load: loadBests } = best;

/** The best to show for a mode: its own, or the arcade's until it has one. */
export function shownBest(bests: ModeBests, mode: ModeName, arcadeBest: number): number {
  return bests[mode] || arcadeBest;
}

/**
 * Saves the run's score if it beats the mode's best, and returns whether to call that a new best.
 * Bests per mode came later than the arcade's best score (`arcadeBest`, from before this run), so
 * the first one kept for a mode is only called new when it beats that as well.
 */
export function recordModeScore(mode: ModeName, score: number, arcadeBest: number): boolean {
  const had = loadBests()[mode];
  return best.save(mode, score) && (had > 0 || score > arcadeBest);
}

/** The end screen's detail line: the mode (flagged when the run set its best), the round reached and any perfect rounds. */
export function runDetail(label: string, newBest: boolean, round: number, perfects: number): string {
  return `${newBest ? `NEW ${label} BEST` : label}   ROUND ${round}${perfects > 0 ? `   ${perfects} PERFECT` : ''}`;
}
