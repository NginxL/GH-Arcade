import type { TrophyDef } from '../../shared/trophy-types';

/**
 * This game's trophies. The arcade collects every games/<slug>/trophies.ts automatically. The game
 * unlocks them through the typed helpers from `trophiesFor<typeof TROPHIES>()`, which only accept
 * the ids and counters listed here.
 */
export const TROPHIES = [
  { id: 'drift.ore', title: 'Paydirt', description: 'Collect 300 ore in one run', threshold: 300 },
  { id: 'drift.time', title: 'Long Haul', description: 'Survive 4 minutes in one run', threshold: 4 },
  { id: 'drift.fitted', title: 'Fully Fitted', description: 'Fit 10 upgrades in one run', threshold: 10 },
  { id: 'drift.total', title: 'Belt Baron', description: 'Collect 3,000 ore in total', counter: 'drift.total', target: 3000 },
] as const satisfies readonly TrophyDef[];
