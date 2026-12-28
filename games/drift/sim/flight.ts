import type { Tuning } from '../tuning';

export interface Vec2 {
  x: number;
  z: number;
}

/**
 * The flight model, isolated from the ECS and from three so it can be measured
 * headlessly. `flight.test.ts` imports this directly and asserts the resulting
 * handling characteristics, which turns "does drift feel right" from a matter
 * of opinion into a number the tests can defend.
 *
 * Tuning is passed in rather than imported so this module has no runtime
 * imports at all.
 *
 * `out` carries current velocity in and receives the integrated velocity.
 * No allocation: this runs once per entity per fixed step.
 */
export function integrateVelocity(
  out: Vec2,
  inputX: number,
  inputZ: number,
  damping: number,
  dt: number,
  t: Tuning,
): void {
  let { x: vx, z: vz } = out;

  if (inputX !== 0 || inputZ !== 0) {
    // Thrust that opposes the current heading gets extra authority. Without
    // this the rig reads as laggy rather than heavy.
    const opposing = inputX * vx + inputZ * vz < 0;
    const force = t.thrust * (opposing ? t.counterThrustMul : 1);
    vx += inputX * force * dt;
    vz += inputZ * force * dt;
  }

  // Exponential decay, so handling is identical at any step rate.
  const decay = Math.exp(-damping * dt);
  vx *= decay;
  vz *= decay;

  // Soft ceiling. Speed above it bleeds off rather than being clamped, so an
  // asteroid bounce or a recoil shove can genuinely launch the rig.
  const speed = Math.hypot(vx, vz);
  if (speed > t.maxSpeed) {
    const target = Math.max(t.maxSpeed, speed - t.overspeedDecay * speed * dt);
    const scale = target / speed;
    vx *= scale;
    vz *= scale;
  }

  out.x = vx;
  out.z = vz;
}

/**
 * 1D elastic impulse along `normal` (unit, from a to b). Mutates `a` and `b`
 * in place. Skips only when the bodies are not approaching.
 */
export function resolveElasticBounce(
  a: Vec2,
  b: Vec2,
  normalX: number,
  normalZ: number,
  massA: number,
  massB: number,
  restitution: number,
): void {
  const relN = (a.x - b.x) * normalX + (a.z - b.z) * normalZ;
  // n points from a to b, so a closing on b means relN > 0.
  if (relN <= 0) return;

  const invMass = 1 / massA + 1 / massB;
  const j = -(1 + restitution) * relN / invMass;
  a.x += (j / massA) * normalX;
  a.z += (j / massA) * normalZ;
  b.x -= (j / massB) * normalX;
  b.z -= (j / massB) * normalZ;
}

/**
 * Drill throughput as a fraction of `miningDps`. Full rate at zero relative
 * speed; nothing at `cutoff` and above. Linear in between.
 */
export function miningScale(relativeSpeed: number, cutoff: number): number {
  if (cutoff <= 0 || relativeSpeed >= cutoff) return 0;
  if (relativeSpeed <= 0) return 1;
  return 1 - relativeSpeed / cutoff;
}
