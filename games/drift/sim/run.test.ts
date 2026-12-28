import { query } from 'bitecs';
import { describe, expect, it } from 'vitest';
import { UPGRADES } from '../content/upgrades';
import { FIXED_DT, TUNING } from '../tuning';
import { nearestEnemy } from './aim';
import { forceDraft, pickDraft } from './draft';
import { input, resetInput } from './input';
import { modsAreIdentity } from './mods';
import { stepWorld } from './step';
import { generateAsteroidField } from './systems/asteroids';
import { Archetype, AsteroidTag, createRun, EnemyTag, OreTag, Position, Radius, spawn, Tier, Velocity, type GameWorld } from './world';

/**
 * The whole simulation in its real system order, flown by a scripted pilot that writes the `input`
 * object directly. No DOM and no renderer.
 */
function boot(seed: string): GameWorld {
  resetInput();
  const ctx = createRun(seed);
  generateAsteroidField(ctx);
  return ctx;
}

function nearestOre(ctx: GameWorld): { eid: number; dist: number } {
  const p = ctx.player;
  const px = Position.x[p];
  const pz = Position.z[p];
  let eid = -1;
  let dist = Infinity;
  for (const drop of query(ctx.world, [OreTag, Position])) {
    const d = Math.hypot(Position.x[drop] - px, Position.z[drop] - pz);
    if (d < dist) {
      dist = d;
      eid = drop;
    }
  }
  return { eid, dist };
}

function pickMineTarget(ctx: GameWorld): { eid: number; dist: number } {
  const p = ctx.player;
  const px = Position.x[p];
  const pz = Position.z[p];
  const nearest = [-1, -1, -1];
  const nearestD = [Infinity, Infinity, Infinity];
  for (const rock of query(ctx.world, [AsteroidTag, Position, Tier])) {
    const d = Math.hypot(Position.x[rock] - px, Position.z[rock] - pz);
    const tier = Tier.id[rock];
    if (d < nearestD[tier]) {
      nearestD[tier] = d;
      nearest[tier] = rock;
    }
  }
  if (nearest[2] >= 0 && nearestD[2] < 50) return { eid: nearest[2], dist: nearestD[2] };
  if (nearest[1] >= 0 && nearestD[1] < 30) return { eid: nearest[1], dist: nearestD[1] };
  if (nearest[2] >= 0) return { eid: nearest[2], dist: nearestD[2] };
  if (nearest[1] >= 0) return { eid: nearest[1], dist: nearestD[1] };
  return { eid: nearest[0], dist: nearestD[0] };
}

function seekMine(ctx: GameWorld): void {
  const ore = nearestOre(ctx);
  if (ore.eid >= 0 && ore.dist < TUNING.magnetRadius + 6) {
    const p = ctx.player;
    if (ore.dist > TUNING.oreCollectRadius) {
      const dx = Position.x[ore.eid] - Position.x[p];
      const dz = Position.z[ore.eid] - Position.z[p];
      const len = Math.hypot(dx, dz) || 1;
      input.thrustX = dx / len;
      input.thrustZ = dz / len;
      input.braking = false;
    } else {
      input.thrustX = 0;
      input.thrustZ = 0;
      input.braking = true;
    }
    return;
  }

  const { eid, dist } = pickMineTarget(ctx);
  const p = ctx.player;
  const approach = eid >= 0
    ? Math.min(TUNING.miningRange * 0.6, Radius.r[eid] + Radius.r[p] + 1.5)
    : TUNING.miningRange * 0.6;
  if (eid >= 0 && dist > approach) {
    const dx = Position.x[eid] - Position.x[p];
    const dz = Position.z[eid] - Position.z[p];
    const len = Math.hypot(dx, dz) || 1;
    input.thrustX = dx / len;
    input.thrustZ = dz / len;
    input.braking = false;
  } else if (eid >= 0) {
    const dvx = Velocity.x[eid] - Velocity.x[p];
    const dvz = Velocity.z[eid] - Velocity.z[p];
    const rel = Math.hypot(dvx, dvz);
    if (rel >= TUNING.miningCutoffSpeed) {
      const len = rel || 1;
      input.thrustX = dvx / len;
      input.thrustZ = dvz / len;
      input.braking = true;
    } else {
      input.thrustX = 0;
      input.thrustZ = 0;
      input.braking = false;
    }
  } else {
    input.thrustX = 0;
    input.thrustZ = 0;
    input.braking = false;
  }
}

/** Mines for up to `seconds` of play, taking the first upgrade on offer, until `done` says to stop. */
function mine(ctx: GameWorld, seconds: number, done: () => boolean = () => false): void {
  while (ctx.run.elapsed < seconds && !ctx.run.over && !done()) {
    if (ctx.run.draft) pickDraft(ctx, 0);
    seekMine(ctx);
    stepWorld(ctx, FIXED_DT);
  }
}

function summary({ run }: GameWorld): object {
  const { ore, hull, elapsed, oreLifetime, rocksBroken, stacks, mods } = run;
  return { ore, hull, elapsed, oreLifetime, rocksBroken, stacks, mods };
}

describe('a run', () => {
  it('pays out ore, then an upgrade, within 25 seconds of mining', () => {
    const ctx = boot('smoke');
    mine(ctx, 25, () => ctx.run.ore > 0);
    expect(ctx.run.ore).toBeGreaterThan(0);
    mine(ctx, 25, () => ctx.run.draft !== null);
    expect(ctx.run.draft).not.toBeNull();
    expect(ctx.run.rocksBroken).toBeGreaterThan(0);
  });

  it('plays out the same from the same seed', () => {
    // One after the other: the component arrays are shared, so only one run can be under way.
    const fly = (): object => {
      const ctx = boot('determinism');
      mine(ctx, 20);
      return summary(ctx);
    };
    expect(fly()).toEqual(fly());
  });

  it('brings the same field and the same enemies at the same times, however it is flown', () => {
    const field = (): number[] => [...query(boot('drift:2026-12-27').world, [AsteroidTag, Position, Tier])].flatMap((rock) => [Position.x[rock], Position.z[rock], Tier.id[rock]]);
    expect(field()).toEqual(field());
    const enemies = (fly: (ctx: GameWorld) => void): { came: string[]; broken: number } => {
      const ctx = boot('drift:2026-12-27');
      const came: string[] = [];
      while (ctx.run.elapsed < 40) {
        if (ctx.run.draft) pickDraft(ctx, 0);
        fly(ctx);
        ctx.run.hull = ctx.run.hullMax;
        const before = ctx.run.enemiesSpawned;
        const known = new Set(query(ctx.world, [EnemyTag]));
        stepWorld(ctx, FIXED_DT);
        if (ctx.run.enemiesSpawned === before) continue;
        const eid = [...query(ctx.world, [EnemyTag])].find((enemy) => !known.has(enemy));
        came.push(`${ctx.run.elapsed.toFixed(2)} ${eid === undefined ? '?' : Archetype.id[eid]}`);
      }
      return { came, broken: ctx.run.rocksBroken };
    };
    const idle = enemies(() => undefined);
    const miner = enemies(seekMine);
    expect(miner.broken).toBeGreaterThan(idle.broken);
    expect(idle.came.length).toBeGreaterThan(50);
    expect(miner.came).toEqual(idle.came);
  });

  it('leaves the baseline tuning alone until an upgrade is fitted', () => {
    const ctx = boot('zero-stack');
    input.thrustZ = -1;
    for (let i = 0; i < 600; i++) stepWorld(ctx, FIXED_DT);
    expect(modsAreIdentity(ctx.run.mods)).toBe(true);
  });

  it('is under attack when the player does nothing, and ends when the hull is gone', () => {
    const ctx = boot('idle');
    for (let i = 0; i < 60 * 30; i++) stepWorld(ctx, FIXED_DT);
    expect(ctx.run.hull).toBeLessThan(ctx.run.hullMax);
    // How long an idle rig lasts varies a lot by seed: two to seven minutes in a sample of 16 runs.
    for (let i = 0; i < 60 * 900 && !ctx.run.over; i++) {
      if (ctx.run.draft) pickDraft(ctx, 0); // a rock can drift into the drill's reach and pay for one
      stepWorld(ctx, FIXED_DT);
    }
    expect(ctx.run.over).toBe(true);
    const { elapsed } = ctx.run;
    stepWorld(ctx, FIXED_DT);
    expect(ctx.run.elapsed).toBe(elapsed);
  });

  it('starts with the rig at rest, whatever the last run left behind', () => {
    const old = boot('first');
    input.thrustX = 1;
    for (let i = 0; i < 120; i++) stepWorld(old, FIXED_DT);
    const ctx = boot('second');
    expect([Position.x[ctx.player], Position.z[ctx.player], Velocity.x[ctx.player], Velocity.z[ctx.player]]).toEqual([0, 0, 0, 0]);
  });
});

describe('the upgrade draft', () => {
  it('never offers the same upgrade twice or past its limit, and runs dry cleanly', () => {
    const ctx = boot('pool');
    let offered = forceDraft(ctx);
    let drafts = 0;
    while (offered > 0 && drafts < 100) {
      expect(new Set(ctx.run.draft?.offers).size).toBe(offered);
      pickDraft(ctx, 0);
      drafts++;
      offered = forceDraft(ctx);
    }
    expect(ctx.run.draft).toBeNull();
    expect(ctx.run.stacks).toEqual(Object.fromEntries(UPGRADES.map((u) => [u.id, u.maxStacks])));
  });
});

describe('nearestEnemy', () => {
  it('finds the closest one in range, or nothing', () => {
    const ctx = createRun(1);
    expect(nearestEnemy(ctx)).toBeNull();
    for (const x of [30, 12, 200]) {
      const eid = spawn(ctx, [Position, EnemyTag]);
      Position.x[eid] = x;
      Position.z[eid] = 0;
    }
    expect(nearestEnemy(ctx)).toEqual({ x: 12, z: 0 });
    expect(nearestEnemy(ctx, 10)).toBeNull();
  });
});
