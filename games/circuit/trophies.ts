import type { TrophyDef } from '../../shared/trophy-types';

/**
 * This game's trophies. The arcade collects every games/<slug>/trophies.ts automatically. The game
 * unlocks them through the typed helpers from `trophiesFor<typeof TROPHIES>()`, which only accept
 * the ids listed here.
 */
export const TROPHIES = [
  { id: 'circuit.first', title: 'Power On', description: 'Solve a board' },
  { id: 'circuit.run', title: 'Grid Engineer', description: 'Solve 5 boards in one run', threshold: 5 },
  // Earned by comparing turns against the board's par, so the game unlocks it rather than a threshold.
  { id: 'circuit.tidy', title: 'Clean Wiring', description: 'Solve a board without a single wasted turn' },
  { id: 'circuit.tiles', title: 'Electrician', description: 'Power 1,000 tiles in total', counter: 'circuit.tiles', target: 1000 },
] as const satisfies readonly TrophyDef[];
