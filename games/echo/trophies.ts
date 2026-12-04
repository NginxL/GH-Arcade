import type { SaveKeyMerge } from '../../shared/backup';
import type { TrophyDef } from '../../shared/trophy-types';
import { MODE_BEST_KEY } from './best';

/** The best per mode, cleared with the arcade's best scores. */
export const BEST_KEYS = [MODE_BEST_KEY];

/** What this game saves for itself, so backups carry it: the highest score per mode. */
export const SAVE_KEYS: Record<string, SaveKeyMerge> = { [MODE_BEST_KEY]: 'higher' };

/**
 * This game's trophies. The arcade collects every games/<slug>/trophies.ts automatically, so adding
 * or changing a trophy never touches shared code. The game unlocks them through the typed helpers
 * from `trophiesFor<typeof TROPHIES>()`, which only accept the ids and counters listed here.
 */
export const TROPHIES = [
  { id: 'echo.round', title: 'Good Listener', description: 'Reach round 10', threshold: 10 },
  { id: 'echo.perfect', title: 'Pitch Perfect', description: 'Play 5 perfect rounds in one run', threshold: 5 },
  { id: 'echo.blitz', title: 'Quick Study', description: 'Clear 6 rounds of Blitz in one run', threshold: 6 },
  { id: 'echo.steps', title: 'Echo Chamber', description: 'Repeat 500 steps in total', counter: 'echo.steps', target: 500 },
] as const satisfies readonly TrophyDef[];
