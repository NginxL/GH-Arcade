import { bestRecords } from '../../shared/best-times';

/**
 * Best score per mode. The arcade keeps one best score per game (shown on the hub and the game-over
 * screen); Timed and Moves play so differently that each also keeps its own here. No Phaser here.
 */

export type Mode = 'timed' | 'moves';
export const MODES: readonly Mode[] = ['timed', 'moves'];

export type ModeBests = Record<Mode, number>;

/** Listed in trophies.ts as a BEST_KEY and a SAVE_KEY, so it is reset and backed up with the other bests. */
export const MODE_BEST_KEY = 'match:mode-best';

export const { parse: parseBests, load: loadBests, save: recordModeScore } = bestRecords(MODE_BEST_KEY, MODES, 'higher');
