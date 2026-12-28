import { describe, expect, it } from 'vitest';
import { SYMPATHETIC_DAMAGE } from '../mods';
import { createRun, EnemyTag, Health, Position, Radius, spawn, Velocity, Tier, AsteroidTag } from '../world';
import { asteroidBreakSystem } from './asteroids';

describe('asteroidBreakSystem', () => {
  it('damages an enemy touching a dying rock when sympathetic charge is fitted', () => {
    const ctx = createRun(1);
    ctx.run.mods.sympatheticCharge = 1;

    const rock = spawn(ctx, [Position, Velocity, Radius, Health, Tier, AsteroidTag]);
    Position.x[rock] = 10;
    Position.z[rock] = 0;
    Velocity.x[rock] = 0;
    Velocity.z[rock] = 0;
    Radius.r[rock] = 2;
    Health.hp[rock] = 0;
    Health.max[rock] = 10;
    Tier.id[rock] = 2; // chunk: no fragments

    const enemy = spawn(ctx, [Position, Radius, Health, EnemyTag]);
    Position.x[enemy] = 10 + 2 + 1.5; // touching: distance == rock radius + enemy radius
    Position.z[enemy] = 0;
    Radius.r[enemy] = 1.5;
    Health.hp[enemy] = 50;
    Health.max[enemy] = 50;

    asteroidBreakSystem(ctx);

    expect(Health.hp[enemy]).toBe(50 - SYMPATHETIC_DAMAGE);
  });
});
