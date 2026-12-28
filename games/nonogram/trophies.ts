import type { SaveKeyMerge } from '../../shared/backup';
import type { TrophyDef } from '../../shared/trophy-types';
import { BEST_TIMES_KEY, BOARD_KEY } from './config';

/** The best time per difficulty, cleared with the arcade's best scores. */
export const BEST_KEYS = [BEST_TIMES_KEY];

/**
 * What this game saves for itself, so backups carry it: the fastest solve per difficulty, and the
 * unfinished puzzle. A puzzle is a whole-state snapshot rather than a high score, so a merge keeps
 * this device's puzzle intact instead of combining fields from two different puzzles.
 */
export const SAVE_KEYS: Record<string, SaveKeyMerge> = { [BEST_TIMES_KEY]: 'lower', [BOARD_KEY]: 'device' };

/** The unfinished puzzle, which the hub card points out. */
export const UNFINISHED_KEY = BOARD_KEY;

/**
 * This game's trophies. The arcade collects every games/<slug>/trophies.ts automatically. The game
 * unlocks them through the typed helpers from `trophiesFor<typeof TROPHIES>()`, which only accept
 * the ids listed here.
 */
export const TROPHIES = [
  { id: 'nonogram.solve', title: 'Picture Perfect', description: 'Solve a puzzle' },
  { id: 'nonogram.hard', title: 'Grand Design', description: 'Solve a hard puzzle' },
  // A time is better the lower it is, so this one is unlocked by the game rather than by a threshold.
  { id: 'nonogram.speed', title: 'Quick Sketch', description: 'Solve a medium puzzle in 3 minutes or less' },
  { id: 'nonogram.gallery', title: 'Gallery Wall', description: 'Solve 25 puzzles in total', counter: 'nonogram.solved', target: 25 },
] as const satisfies readonly TrophyDef[];
