import type { RunMods } from '../sim/mods';

/**
 * Content is data: adding an enemy, a rock or an upgrade means adding one object to one array, and
 * nothing else changes. The types below catch a wrong shape; content.test.ts checks the values.
 */
export interface EnemyType {
  id: string;
  label: string;
  hp: number;
  radius: number;
  speedMul: number;
  /** Seconds into the run before this type enters the pool. */
  unlockAt: number;
  /** Instanced primitive used to draw it, which also sets its color (render/colors.ts). No skinning: the horde is rigid. */
  mesh: 'shard' | 'pod' | 'hauler';
}

export interface AsteroidTier {
  id: string;
  label: string;
  hp: number;
  radius: number;
  mesh: 'boulder' | 'slab' | 'chunk';
  color: number;
  fragmentsInto: string | null;
  fragmentCount: readonly [number, number];
  oreDrop: readonly [number, number];
  spawnWeight: number;
}

export interface UpgradeDef {
  id: string;
  label: string;
  description: string;
  maxStacks: number;
  weight: number;
  apply: (mods: RunMods) => void;
}
