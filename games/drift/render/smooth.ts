import { MAX_ENTITIES } from '../tuning';
import { Position } from '../sim/world';

/**
 * The simulation moves in whole steps of 1/60 s, which rarely line up with the screen's frames: a
 * 144 Hz screen, or the speed assist, draws frames with no step in them. So what is drawn is a
 * point between the last two steps. Nothing here is read by the simulation.
 */
const lastX = new Float32Array(MAX_ENTITIES);
const lastZ = new Float32Array(MAX_ENTITIES);

/** Further than anything moves in one step: a new thing that took over the id of an old one. */
const JUMP = 3;

/** Notes where everything is. Call it right before each simulation step, and at the start of a run. */
export function rememberPositions(): void {
  for (let eid = 0; eid < MAX_ENTITIES; eid++) {
    lastX[eid] = Position.x[eid];
    lastZ[eid] = Position.z[eid];
  }
}

/** Where to draw an entity, `blend` (0 to 1) of the way from the step before to the last one. */
export function smoothPosition(eid: number, blend: number, out: { x: number; z: number }): void {
  const x = Position.x[eid];
  const z = Position.z[eid];
  const dx = lastX[eid] - x;
  const dz = lastZ[eid] - z;
  const back = Math.abs(dx) > JUMP || Math.abs(dz) > JUMP ? 0 : 1 - blend;
  out.x = x + dx * back;
  out.z = z + dz * back;
}
