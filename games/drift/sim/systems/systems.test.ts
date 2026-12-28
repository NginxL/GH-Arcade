import { query } from 'bitecs';
import { beforeEach, describe, expect, it } from 'vitest';
import { ENEMY_TYPES } from '../../content/enemies';
import { ARENA_RADIUS, FIXED_DT, TUNING } from '../../tuning';
import { input, resetInput } from '../input';
import { stepWorld } from '../step';
import {
  Archetype, AsteroidTag, createRun, EnemyTag, Facing, Health, Position, ProjectileTag, Radius, spawn, Spin, Tier, Velocity, type GameWorld,
} from '../world';

/**
 * The rig's own systems, on an empty field with one or two things placed by hand. Every test steps
 * the whole simulation, so it covers the order the systems run in as well.
 */
let ctx: GameWorld;

beforeEach(() => {
  resetInput();
  ctx = createRun(1);
  // Nothing turns up by itself.
  ctx.run.spawnTimer = Infinity;
});

const steps = (count: number, each?: () => void) => {
  for (let i = 0; i < count; i++) {
    stepWorld(ctx, FIXED_DT);
    each?.();
  }
};
const seconds = (s: number) => Math.round(s / FIXED_DT);
const shots = () => query(ctx.world, [ProjectileTag]).length;
const speed = (eid = ctx.player) => Math.hypot(Velocity.x[eid], Velocity.z[eid]);

function placeEnemy(x: number, z: number, type = 0, hp: number = ENEMY_TYPES[type].hp): number {
  const eid = spawn(ctx, [Position, Velocity, Radius, Health, Facing, Archetype, EnemyTag]);
  Position.x[eid] = x;
  Position.z[eid] = z;
  Velocity.x[eid] = Velocity.z[eid] = 0;
  Radius.r[eid] = ENEMY_TYPES[type].radius;
  Health.hp[eid] = Health.max[eid] = hp;
  Archetype.id[eid] = type;
  ctx.run.enemyCount++;
  return eid;
}

function placeRock(x: number, z: number, radius: number): number {
  const eid = spawn(ctx, [Position, Velocity, Radius, Health, Facing, Spin, Tier, AsteroidTag]);
  Position.x[eid] = x;
  Position.z[eid] = z;
  Velocity.x[eid] = Velocity.z[eid] = Facing.angle[eid] = Spin.rate[eid] = 0;
  Radius.r[eid] = radius;
  Health.hp[eid] = Health.max[eid] = 1e6;
  Tier.id[eid] = 0;
  return eid;
}

/** Fires one shot toward (x, z). */
function fireAt(x: number, z: number): void {
  Object.assign(input, { aimX: x, aimZ: z, firing: true });
  steps(1);
  input.firing = false;
}

describe('the gun', () => {
  it('hits an enemy ten units away for the damage of one shot, and the shot is used up', () => {
    const enemy = placeEnemy(10, 0, 0, 100);
    fireAt(10, 0);
    expect(shots()).toBe(1);
    steps(seconds(0.3));
    expect(Health.hp[enemy]).toBe(100 - TUNING.projectileDamage);
    expect(shots()).toBe(0);
  });

  it('is stopped by a rock in between', () => {
    const enemy = placeEnemy(16, 0, 0, 100);
    placeRock(8, 0, 2);
    fireAt(16, 0);
    steps(seconds(0.3));
    expect(Health.hp[enemy]).toBe(100);
    expect(shots()).toBe(0);
  });

  it('loses a shot that hits nothing after its lifetime', () => {
    fireAt(10, 0);
    steps(seconds(TUNING.projectileLife) - 3);
    expect(shots()).toBe(1);
    steps(5);
    expect(shots()).toBe(0);
  });

  it('pushes the rig away from where it aims', () => {
    fireAt(10, 10);
    const each = -TUNING.recoilImpulse / Math.SQRT2;
    expect(Velocity.x[ctx.player]).toBeCloseTo(each, 0);
    expect(Velocity.z[ctx.player]).toBeCloseTo(each, 0);
  });

  it('fires at its own rate while the trigger is held', () => {
    Object.assign(input, { aimX: 10, aimZ: 0, firing: true });
    let fired = 0;
    let last = 0;
    steps(seconds(1), () => {
      if (shots() > last) fired++;
      last = shots();
    });
    expect(fired).toBeGreaterThanOrEqual(Math.floor(1 / (TUNING.fireInterval + FIXED_DT)));
    expect(fired).toBeLessThanOrEqual(Math.ceil(1 / TUNING.fireInterval));
  });
});

describe('an enemy', () => {
  it.each([0, 1, 2])('of type %i leaves the field at no health and pays one ore more than its tier', (type) => {
    const enemy = placeEnemy(40, 0, type, 100);
    steps(1);
    expect(ctx.run).toMatchObject({ enemyCount: 1, oreLifetime: 0 });
    Health.hp[enemy] = 0;
    steps(1);
    expect(ctx.run).toMatchObject({ enemyCount: 0, oreLifetime: 1 + type });
    expect([...query(ctx.world, [EnemyTag])]).toEqual([]);
  });

  it('steers toward the rig and hurts it on contact', () => {
    const enemy = placeEnemy(20, 0, 0, 1e6);
    steps(seconds(1));
    expect(Position.x[enemy]).toBeLessThan(18);
    expect(ctx.run.hull).toBe(ctx.run.hullMax);
    steps(seconds(4));
    expect(ctx.run.hull).toBeLessThan(ctx.run.hullMax);
  });

  /** Puts an enemy against the rig, which moves at `rigSpeed`, and returns the health it lost in one step. */
  function ram(rigSpeed: number): number {
    const enemy = placeEnemy(1.5, 0, 0, 1000);
    Velocity.x[ctx.player] = rigSpeed;
    steps(1);
    return 1000 - Health.hp[enemy];
  }

  it('is hurt by a rig that rams it above the ramming speed only', () => {
    expect(ram(TUNING.ramMinSpeed - 1)).toBe(0);
    ctx = createRun(1);
    ctx.run.spawnTimer = Infinity;
    expect(ram(20)).toBeGreaterThan((20 - TUNING.ramMinSpeed) * TUNING.ramDamagePerSpeed * 0.9);
  });

  it('pays kinetic feed once for a contact, not for every step of it', () => {
    ctx.run.mods.kineticFeed = 1;
    const enemy = placeEnemy(1, 0, 1, 1e6);
    const paid: number[] = [];
    steps(6, () => {
      // Held together, as in a crowd.
      Position.x[enemy] = Position.x[ctx.player] + 1;
      Position.z[enemy] = Position.z[ctx.player];
      paid.push(ctx.run.oreLifetime);
    });
    expect(paid).toEqual([2, 2, 2, 2, 2, 2]);
  });
});

describe('the brake', () => {
  it('takes most of the speed in one burn, and works again only after its cooldown', () => {
    const cruise = () => {
      Velocity.x[ctx.player] = 20;
      Velocity.z[ctx.player] = 0;
      Position.x[ctx.player] = Position.z[ctx.player] = 0;
    };
    cruise();
    input.braking = true;
    steps(seconds(TUNING.brakeDuration));
    input.braking = false;
    expect(speed()).toBeGreaterThan(20 * 0.07);
    expect(speed()).toBeLessThan(20 * 0.13);

    // Pressed again during the cooldown (the burn itself is over a step later): only the usual drag.
    steps(2);
    cruise();
    input.braking = true;
    steps(5);
    input.braking = false;
    expect(speed()).toBeGreaterThan(18.5);

    // Once the cooldown is over it works again.
    steps(seconds(TUNING.brakeCooldown));
    cruise();
    input.braking = true;
    steps(seconds(TUNING.brakeDuration));
    expect(speed()).toBeLessThan(20 * 0.13);
  });
});

describe('the arena wall', () => {
  it('sends the rig back inside with its outward speed reversed', () => {
    Position.x[ctx.player] = ARENA_RADIUS - 0.05;
    Velocity.x[ctx.player] = 20;
    Velocity.z[ctx.player] = 3;
    steps(1);
    expect(Position.x[ctx.player]).toBeLessThanOrEqual(ARENA_RADIUS);
    expect(Velocity.x[ctx.player]).toBeLessThan(-20 * TUNING.bounceRestitution * 0.95);
    expect(Velocity.z[ctx.player]).toBeGreaterThan(2.5);
    steps(10);
    expect(Math.hypot(Position.x[ctx.player], Position.z[ctx.player])).toBeLessThan(ARENA_RADIUS - 1);
  });
});
