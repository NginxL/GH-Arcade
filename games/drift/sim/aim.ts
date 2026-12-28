import { query } from 'bitecs';
import { EnemyTag, Position, type GameWorld } from './world';

/** How far away a target may be for the rig to aim at it by itself. */
export const AUTO_AIM_RANGE = 45;

/**
 * The nearest enemy in range, for players firing from the keyboard: without a mouse or a stick there
 * is nothing to point with. Returns null when nothing is close enough to be worth shooting at.
 */
export function nearestEnemy(ctx: GameWorld, range = AUTO_AIM_RANGE): { x: number; z: number } | null {
  const px = Position.x[ctx.player];
  const pz = Position.z[ctx.player];
  let best = range;
  let target: { x: number; z: number } | null = null;
  for (const eid of query(ctx.world, [EnemyTag, Position])) {
    const d = Math.hypot(Position.x[eid] - px, Position.z[eid] - pz);
    if (d < best) {
      best = d;
      target = { x: Position.x[eid], z: Position.z[eid] };
    }
  }
  return target;
}
