import type { GameWorld } from './world';
import { considerDraft } from './draft';
import { driftSystem } from './systems/drift';
import { asteroidDriftSystem, miningSystem, asteroidBreakSystem, oreSystem } from './systems/asteroids';
import { firingSystem, projectileSystem, collisionSystem } from './systems/combat';
import { spawnSystem, enemySystem } from './systems/enemies';

/**
 * One fixed simulation step. Systems read what the player wants from the shared
 * `input` object. Nothing moves while an upgrade draft is open or once the run is over.
 */
export function stepWorld(ctx: GameWorld, dt: number): void {
  if (ctx.run.over) return;
  if (ctx.run.draft) return;
  if (considerDraft(ctx)) return;
  ctx.run.elapsed += dt;
  driftSystem(ctx, dt);
  asteroidDriftSystem(ctx, dt);
  firingSystem(ctx, dt);
  projectileSystem(ctx, dt);
  spawnSystem(ctx, dt);
  enemySystem(ctx, dt);
  collisionSystem(ctx, dt);
  miningSystem(ctx, dt);
  asteroidBreakSystem(ctx);
  oreSystem(ctx, dt);
}
