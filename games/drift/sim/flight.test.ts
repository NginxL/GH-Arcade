import { describe, expect, it } from 'vitest';
import { FIXED_DT, TUNING } from '../tuning';
import { integrateVelocity, miningScale, resolveElasticBounce, type Vec2 } from './flight';

/**
 * The handling, measured. Every figure has a band it must stay inside: drift is what this game is
 * about, so a tuning change that quietly makes the rig unresponsive fails here rather than reaching
 * a player. Widen a band deliberately, with a reason, or not at all.
 */
const dt = FIXED_DT;

function run(
  seed: Vec2,
  inputX: number,
  inputZ: number,
  stop: (v: Vec2, t: number, travelled: number) => boolean,
  damping = TUNING.linearDamping,
): { time: number; travelled: number; v: Vec2 } {
  const v = { ...seed };
  let t = 0;
  let travelled = 0;
  while (!stop(v, t, travelled) && t < 60) {
    integrateVelocity(v, inputX, inputZ, damping, dt, TUNING);
    travelled += Math.hypot(v.x, v.z) * dt;
    t += dt;
  }
  return { time: t, travelled, v };
}

const top = TUNING.maxSpeed;
const atRest: Vec2 = { x: 0, z: 0 };
const atTop: Vec2 = { x: top, z: 0 };

const checks: { name: string; value: number; unit: string; min: number; max: number }[] = [
  {
    name: 'spin-up to 90% top speed',
    value: run(atRest, 1, 0, (v) => Math.hypot(v.x, v.z) >= top * 0.9).time,
    unit: 's',
    min: 0.25,
    max: 0.9,
  },
  {
    name: 'coast to 10% speed',
    value: run(atTop, 0, 0, (v) => Math.hypot(v.x, v.z) <= top * 0.1).time,
    unit: 's',
    min: 2.5,
    max: 7,
  },
  {
    name: 'coast distance from top speed',
    value: run(atTop, 0, 0, (v) => Math.hypot(v.x, v.z) <= 0.5).travelled,
    unit: 'u',
    min: 20,
    max: 60,
  },
  {
    name: 'full reversal at top speed',
    value: run(atTop, -1, 0, (v) => v.x <= -top * 0.9).time,
    unit: 's',
    min: 0.4,
    max: 1.3,
  },
  {
    name: 'overshoot while reversing',
    value: run(atTop, -1, 0, (v) => v.x <= 0).travelled,
    unit: 'u',
    min: 1,
    max: 6,
  },
  {
    name: 'brake burn to near-stop',
    value: run(atTop, 0, 0, (v) => Math.hypot(v.x, v.z) <= 2, TUNING.brakeDamping).time,
    unit: 's',
    min: 0.15,
    max: 0.6,
  },
  {
    name: '90-degree turn to 80% on new axis',
    value: run(atTop, 0, 1, (v) => v.z >= top * 0.8).time,
    unit: 's',
    min: 0.3,
    max: 1.2,
  },
];

const boulder = { x: top, z: 0 };
const boulderRock = { x: 0, z: 0 };
resolveElasticBounce(boulder, boulderRock, 1, 0, TUNING.rigMass, 6 * 6, TUNING.bounceRestitution);
checks.push({
  name: 'rig retention vs boulder',
  value: boulder.x / top,
  unit: '',
  min: -0.3,
  max: -0.05,
});

const chunk = { x: top, z: 0 };
const chunkRock = { x: 0, z: 0 };
resolveElasticBounce(chunk, chunkRock, 1, 0, TUNING.rigMass, 1.6 * 1.6, TUNING.bounceRestitution);
checks.push({
  name: 'rig retention vs chunk',
  value: chunk.x / top,
  unit: '',
  min: 0.55,
  max: 0.85,
});
// Recomputed for rigMass: 12. A light body leaving an elastic collision
// faster than the heavy body arrived is correct physics:
// (1 + e) * rigMass / (rigMass + chunkMass) = 1.55 * 12 / 14.56 = 1.277.
checks.push({
  name: 'chunk kick',
  value: chunkRock.x / top,
  unit: '',
  min: 1.10,
  max: 1.45,
});

checks.push({
  name: 'mining rate at zero relative speed',
  value: miningScale(0, TUNING.miningCutoffSpeed),
  unit: '',
  min: 0.95,
  max: 1,
});

checks.push({
  name: 'mining rate at half cutoff',
  value: miningScale(TUNING.miningCutoffSpeed * 0.5, TUNING.miningCutoffSpeed),
  unit: '',
  min: 0.4,
  max: 0.6,
});

describe('handling', () => {
  it.each(checks)('$name is between $min and $max$unit', ({ value, min, max }) => {
    expect(value).toBeGreaterThanOrEqual(min);
    expect(value).toBeLessThanOrEqual(max);
  });
});
