import type { SaveKeyMerge } from '../../shared/backup';
import type { TrophyDef } from '../../shared/trophy-types';
import { CUSTOM_LEVEL_KEY } from './levels';

/**
 * What this game saves for itself, so backups carry it: the level drawn in the editor, as the hits
 * of each brick (see gridToSaved in levels.ts). It is not a best score, so "Reset best scores" keeps
 * it. A drawing is one whole thing, so a merge keeps this device's level and takes the one from the
 * backup only when there is none here.
 */
export const SAVE_KEYS: Record<string, SaveKeyMerge> = { [CUSTOM_LEVEL_KEY]: 'device' };

/**
 * This game's trophies. The arcade collects every games/<slug>/trophies.ts automatically, so adding
 * or changing a trophy never touches shared code. The game unlocks them through the typed helpers
 * from `trophiesFor<typeof TROPHIES>()`, which only accept the ids and counters listed here.
 */
export const TROPHIES = [
  { id: 'breakout.clear', title: 'Brick by Brick', description: 'Clear the first level' },
  { id: 'breakout.combo', title: 'Chain Reaction', description: 'Reach an x8 combo', threshold: 8 },
  { id: 'breakout.multi', title: 'Crowd Control', description: 'Have 5 balls in play at once', threshold: 5 },
  { id: 'breakout.score', title: 'High Roller', description: 'Score 10,000 points', threshold: 10000 },
] as const satisfies readonly TrophyDef[];
