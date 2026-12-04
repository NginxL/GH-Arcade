import type { TrophyDef } from '../../shared/trophy-types';

/**
 * This game's trophies. The arcade collects every games/<slug>/trophies.ts automatically. The game
 * unlocks them through the typed helpers from `trophiesFor<typeof TROPHIES>()`.
 */
export const TROPHIES = [
  { id: 'guard.wave5', title: 'Night Watch', description: 'Reach wave 5', threshold: 5 },
  { id: 'guard.chain', title: 'Chain Reaction', description: 'Destroy a threat with a x4 chain', threshold: 4 },
  { id: 'guard.flawless', title: 'Not a Scratch', description: 'Clear wave 4 without losing a dome all run' },
  { id: 'guard.kills', title: 'Sky Sweeper', description: 'Destroy 1,000 threats in total', counter: 'guard.kills', target: 1000 },
] as const satisfies readonly TrophyDef[];
