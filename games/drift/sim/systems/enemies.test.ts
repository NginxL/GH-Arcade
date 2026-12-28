import { query } from 'bitecs';
import { describe, expect, it } from 'vitest';
import { ARENA_RADIUS } from '../../tuning';
import { createRun, EnemyTag, Position, type GameWorld } from '../world';
import { SPAWN_CLEARANCE, spawnSystem } from './enemies';

/** Where `count` enemies appear while the rig sits at (x, z). */
function spawns(x: number, z: number, count: number, seed = 7): { x: number; z: number }[] {
  const ctx: GameWorld = createRun(seed);
  Position.x[ctx.player] = x;
  Position.z[ctx.player] = z;
  for (let i = 0; i < count; i++) {
    ctx.run.spawnTimer = 0;
    spawnSystem(ctx, 1 / 60);
  }
  return [...query(ctx.world, [EnemyTag, Position])].map((eid) => ({ x: Position.x[eid], z: Position.z[eid] }));
}

describe('spawnSystem', () => {
  it.each([0, 60, 100, 140, 165, 190, 218])('keeps new enemies out of view with the rig %i units from the center', (distance) => {
    for (const angle of [0, 1.1, 2.5, 4]) {
      const [x, z] = [Math.cos(angle) * distance, Math.sin(angle) * distance];
      const spots = spawns(x, z, 190);
      expect(spots).toHaveLength(190);
      for (const spot of spots) {
        expect(Math.hypot(spot.x - x, spot.z - z)).toBeGreaterThanOrEqual(SPAWN_CLEARANCE);
        expect(Math.hypot(spot.x, spot.z)).toBeLessThan(ARENA_RADIUS);
      }
    }
  });

  it('puts them in the same places for the same seed', () => {
    expect(spawns(150, 20, 60)).toEqual(spawns(150, 20, 60));
  });
});
