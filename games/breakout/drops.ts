/**
 * Which bricks hold a power-up. Decided for the whole level when it is built, so in a daily
 * challenge a brick drops the same thing for every player, whatever order the bricks are broken in.
 * No Phaser here.
 */

export type PowerUpKind = 'wide' | 'multi' | 'slow' | 'life';

/** How likely each kind is, relative to the others. */
export const POWERUP_WEIGHTS: Record<PowerUpKind, number> = { wide: 4, multi: 3, slow: 3, life: 1 };

/**
 * What one brick holds: a power-up with probability `chance`, else nothing. It always draws two
 * numbers from `next` (does it drop, and which kind), so every brick uses the same count.
 */
export function rollDrop(next: () => number, chance: number): PowerUpKind | null {
  const drops = next() < chance;
  const kinds = Object.keys(POWERUP_WEIGHTS) as PowerUpKind[];
  const total = kinds.reduce((sum, k) => sum + POWERUP_WEIGHTS[k], 0);
  let roll = next() * total;
  const kind = kinds.find((k) => (roll -= POWERUP_WEIGHTS[k]) < 0) ?? 'wide';
  return drops ? kind : null;
}

/**
 * The drop of every cell of a level layout (see LEVELS in config.ts), row by row: null for an empty
 * cell and for a brick that holds nothing.
 */
export function rollDrops(layout: readonly string[], next: () => number, chance: number): (PowerUpKind | null)[][] {
  return layout.map((row) => [...row].map((cell) => (Number(cell) ? rollDrop(next, chance) : null)));
}
