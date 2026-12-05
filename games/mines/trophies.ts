import type { SaveKeyMerge } from '../../shared/backup';
import type { TrophyDef } from '../../shared/trophy-types';
import { BEST_TIMES_KEY, BOARD_KEY } from './config';

/** The best time per difficulty, cleared with the arcade's best scores. */
export const BEST_KEYS = [BEST_TIMES_KEY];

/**
 * What this game saves for itself, so backups carry it: the fastest clear per difficulty, and the
 * unfinished board. A board is not a record, so its merge rule is only a formality: two different
 * boards merged field by field fail the board's checksum and are dropped (see saved.ts).
 */
export const SAVE_KEYS: Record<string, SaveKeyMerge> = { [BEST_TIMES_KEY]: 'lower', [BOARD_KEY]: 'higher' };

/**
 * This game's trophies. The arcade collects every games/<slug>/trophies.ts automatically, so adding
 * or changing a trophy never touches shared code. The game unlocks them through the typed helpers
 * from `trophiesFor<typeof TROPHIES>()`, which only accept the ids listed here.
 */
export const TROPHIES = [
  { id: 'mines.clear', title: 'All Clear', description: 'Clear a board' },
  { id: 'mines.hard', title: 'Bomb Squad', description: 'Clear a hard board' },
  // A time is better the lower it is, so this one is unlocked by the game rather than by a threshold.
  { id: 'mines.speed', title: 'Quick Sweep', description: 'Clear an easy board in 30 seconds or less' },
  { id: 'mines.noflags', title: 'Bare Hands', description: 'Clear a medium or hard board without placing a flag' },
] as const satisfies readonly TrophyDef[];
