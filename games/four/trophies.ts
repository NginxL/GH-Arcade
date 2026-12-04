import type { SaveKeyMerge } from '../../shared/backup';
import type { TrophyDef } from '../../shared/trophy-types';
import { STREAK_KEY } from './config';

/** The best vs-CPU run, cleared with the arcade's best scores. */
export const BEST_KEYS = [STREAK_KEY];

/** What this game saves for itself, so backups carry it: the best vs-CPU run, in games won. */
export const SAVE_KEYS: Record<string, SaveKeyMerge> = { [STREAK_KEY]: 'higher' };

/**
 * This game's trophies. The arcade collects every games/<slug>/trophies.ts automatically, and the
 * game unlocks them through the typed helpers from `trophiesFor<typeof TROPHIES>()`.
 */
export const TROPHIES = [
  { id: 'four.win', title: 'Four in a Row', description: 'Win a game against the CPU (not on easy)' },
  { id: 'four.hard', title: 'Grid Master', description: 'Beat the hard CPU' },
  { id: 'four.streak', title: 'On a Roll', description: 'Win 3 games in one run against the CPU (not on easy)', threshold: 3 },
  { id: 'four.wins', title: 'Disc Jockey', description: 'Win 25 games against the CPU in total (not on easy)', counter: 'four.wins', target: 25 },
] as const satisfies readonly TrophyDef[];
