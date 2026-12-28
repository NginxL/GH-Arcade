import type { EnemyType } from './schema';

export const ENEMY_TYPES: readonly EnemyType[] = [
  {
    id: 'scrap-shard',
    label: 'Scrap shard',
    hp: 14,
    radius: 0.9,
    speedMul: 1,
    unlockAt: 0,
    mesh: 'shard',
  },
  {
    id: 'seeker-pod',
    label: 'Seeker pod',
    hp: 34,
    radius: 1.3,
    speedMul: 1.35,
    unlockAt: 45,
    mesh: 'pod',
  },
  {
    id: 'hauler',
    label: 'Derelict hauler',
    hp: 130,
    radius: 2.6,
    speedMul: 0.55,
    unlockAt: 120,
    mesh: 'hauler',
  },
];
