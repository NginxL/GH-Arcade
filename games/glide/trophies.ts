import type { TrophyDef } from '../../shared/trophy-types';

/**
 * This game's trophies. The arcade collects every games/<slug>/trophies.ts automatically. The game
 * unlocks them through the typed helpers from `trophiesFor<typeof TROPHIES>()`, which only accept
 * the ids and counters listed here.
 */
export const TROPHIES = [
  { id: 'glide.1k', title: 'Spelunker', description: 'Fly 1,000m in one run', threshold: 1000 },
  { id: 'glide.3k', title: 'Deep Diver', description: 'Fly 3,000m in one run', threshold: 3000 },
  { id: 'glide.x5', title: 'Charged Up', description: 'Build a x5 orb multiplier', threshold: 5 },
  { id: 'glide.orbs', title: 'Orb Hoarder', description: 'Collect 500 orbs in total', counter: 'glide.orbs', target: 500 },
] as const satisfies readonly TrophyDef[];
