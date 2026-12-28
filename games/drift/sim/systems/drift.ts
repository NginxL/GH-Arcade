import { Position, Velocity, Facing, type GameWorld } from '../world';
import { integrateVelocity, type Vec2 } from '../flight';
import { input } from '../input';
import { TUNING, ARENA_RADIUS } from '../../tuning';
import { scaled } from '../mods';

const v: Vec2 = { x: 0, z: 0 };

/**
 * The rig's movement, plus the arena boundary and hull facing.
 * The velocity integration itself lives in `../flight` so it can be measured
 * without a browser.
 */
export function driftSystem(ctx: GameWorld, dt: number): void {
  const eid = ctx.player;
  const { run } = ctx;

  // Brake burn: a short window of heavy damping on a cooldown. It exists so a
  // player who has over-committed always has one way out that is not waiting.
  run.brakeTimer = Math.max(0, run.brakeTimer - dt);
  run.brakeCooldown = Math.max(0, run.brakeCooldown - dt);
  if (input.braking && run.brakeTimer === 0 && run.brakeCooldown === 0) {
    run.brakeTimer = TUNING.brakeDuration;
    run.brakeCooldown = TUNING.brakeCooldown + TUNING.brakeDuration;
  }
  const damping = run.brakeTimer > 0
    ? TUNING.brakeDamping
    : scaled(TUNING.linearDamping, run.mods.linearDampingMul, run.mods.linearDampingAdd);

  v.x = Velocity.x[eid];
  v.z = Velocity.z[eid];
  integrateVelocity(v, input.thrustX, input.thrustZ, damping, dt, TUNING);
  Velocity.x[eid] = v.x;
  Velocity.z[eid] = v.z;

  let px = Position.x[eid] + v.x * dt;
  let pz = Position.z[eid] + v.z * dt;

  // Arena wall: elastic, not a stop. The boundary is a tool, not a fence.
  const dist = Math.hypot(px, pz);
  if (dist > ARENA_RADIUS) {
    const nx = px / dist;
    const nz = pz / dist;
    px = nx * ARENA_RADIUS;
    pz = nz * ARENA_RADIUS;
    const into = Velocity.x[eid] * nx + Velocity.z[eid] * nz;
    if (into > 0) {
      Velocity.x[eid] -= (1 + TUNING.bounceRestitution) * into * nx;
      Velocity.z[eid] -= (1 + TUNING.bounceRestitution) * into * nz;
    }
  }

  Position.x[eid] = px;
  Position.z[eid] = pz;

  // The hull points at the cursor, independent of travel direction. Decoupling
  // facing from movement is what makes drift readable instead of disorienting.
  Facing.angle[eid] = Math.atan2(input.aimX - px, input.aimZ - pz);
}

/** Instantaneous velocity change. Used by recoil and impacts. */
export function applyImpulse(eid: number, ix: number, iz: number): void {
  Velocity.x[eid] += ix;
  Velocity.z[eid] += iz;
}
