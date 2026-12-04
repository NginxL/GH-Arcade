import type { SaveKeyMerge } from '../../shared/backup';
import type { TrophyDef } from '../../shared/trophy-types';
import { BEST_TIMES_KEY } from './config';

/** The best time per difficulty, cleared with the arcade's best scores. */
export const BEST_KEYS = [BEST_TIMES_KEY];

/** What this game saves for itself, so backups carry it: the fastest solve per difficulty. */
export const SAVE_KEYS: Record<string, SaveKeyMerge> = { [BEST_TIMES_KEY]: 'lower' };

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
