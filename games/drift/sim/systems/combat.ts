import { query } from 'bitecs';
import {
  Position, Velocity, Radius, Lifetime, Damage, Health,
  ProjectileTag, EnemyTag, Archetype,
  spawn, despawn, gainOre, type GameWorld,
} from '../world';
import { applyImpulse } from './drift';
import { resolveElasticBounce, type Vec2 } from '../flight';
import { input } from '../input';
import { TUNING } from '../../tuning';
import { SpatialHash } from '../spatialHash';
import { asteroidHash } from './asteroids';
import { scaled } from '../mods';

const va: Vec2 = { x: 0, z: 0 };
const vb: Vec2 = { x: 0, z: 0 };

function bounceOffAsteroid(eid: number, rock: number, massA: number): void {
  const dx = Position.x[rock] - Position.x[eid];
  const dz = Position.z[rock] - Position.z[eid];
  const dist = Math.hypot(dx, dz) || 1;
  const reach = Radius.r[eid] + Radius.r[rock];
  if (dist > reach) return;

  const nx = dx / dist;
  const nz = dz / dist;
  const massB = Radius.r[rock] * Radius.r[rock];
  va.x = Velocity.x[eid];
  va.z = Velocity.z[eid];
  vb.x = Velocity.x[rock];
  vb.z = Velocity.z[rock];
  resolveElasticBounce(va, vb, nx, nz, massA, massB, TUNING.bounceRestitution);
  Velocity.x[eid] = va.x;
  Velocity.z[eid] = va.z;
  Velocity.x[rock] = vb.x;
  Velocity.z[rock] = vb.z;

  const overlap = reach - dist;
  const inv = 1 / massA + 1 / massB;
  const pushA = overlap * (1 / massA) / inv;
  const pushB = overlap * (1 / massB) / inv;
  Position.x[eid] -= nx * pushA;
  Position.z[eid] -= nz * pushA;
  Position.x[rock] += nx * pushB;
  Position.z[rock] += nz * pushB;
}

const hash = new SpatialHash(8);

export function firingSystem(ctx: GameWorld, dt: number): void {
  const { run } = ctx;
  run.fireCooldown -= dt;
  if (!input.firing || run.fireCooldown > 0) return;
  run.fireCooldown = scaled(TUNING.fireInterval, run.mods.fireIntervalMul, run.mods.fireIntervalAdd);

  const p = ctx.player;
  const px = Position.x[p];
  const pz = Position.z[p];
  const dx = input.aimX - px;
  const dz = input.aimZ - pz;
  const len = Math.hypot(dx, dz) || 1;
  const nx = dx / len;
  const nz = dz / len;

  const eid = spawn(ctx, [Position, Velocity, Radius, Lifetime, Damage, ProjectileTag]);
  Position.x[eid] = px + nx * 1.6;
  Position.z[eid] = pz + nz * 1.6;
  // Projectiles inherit the rig's momentum. Firing while sideways-drifting
  // curves your stream, which is the main skill expression in the weapon.
  Velocity.x[eid] = Velocity.x[p] + nx * TUNING.projectileSpeed;
  Velocity.z[eid] = Velocity.z[p] + nz * TUNING.projectileSpeed;
  Radius.r[eid] = 0.35;
  Lifetime.remaining[eid] = TUNING.projectileLife;
  Damage.amount[eid] = TUNING.projectileDamage;

  applyImpulse(
    p,
    -nx * scaled(TUNING.recoilImpulse, run.mods.recoilMul, run.mods.recoilAdd),
    -nz * scaled(TUNING.recoilImpulse, run.mods.recoilMul, run.mods.recoilAdd),
  );
}

export function projectileSystem(ctx: GameWorld, dt: number): void {
  const ents = query(ctx.world, [ProjectileTag, Position, Velocity, Lifetime]);
  for (const eid of ents) {
    Lifetime.remaining[eid] -= dt;
    if (Lifetime.remaining[eid] <= 0) {
      despawn(ctx, eid);
      continue;
    }
    Position.x[eid] += Velocity.x[eid] * dt;
    Position.z[eid] += Velocity.z[eid] * dt;
  }
}

/** Projectile-vs-enemy and hull-vs-enemy resolution against one shared grid. */
export function collisionSystem(ctx: GameWorld, dt: number): void {
  const enemies = query(ctx.world, [EnemyTag, Position, Radius, Health]);
  hash.clear();
  for (const eid of enemies) hash.insert(eid, Position.x[eid], Position.z[eid]);

  const shots = query(ctx.world, [ProjectileTag, Position, Radius, Damage]);
  const dead: number[] = [];

  for (const shot of shots) {
    const sx = Position.x[shot];
    const sz = Position.z[shot];
    const sr = Radius.r[shot];
    let consumed = false;
    asteroidHash.query(sx, sz, (rock) => {
      if (consumed) return;
      const reach = sr + Radius.r[rock];
      const dx = Position.x[rock] - sx;
      const dz = Position.z[rock] - sz;
      if (dx * dx + dz * dz > reach * reach) return;
      consumed = true;
    });
    if (!consumed) {
      hash.query(sx, sz, (enemy) => {
        if (consumed || Health.hp[enemy] <= 0) return;
        const reach = sr + Radius.r[enemy];
        const dx = Position.x[enemy] - sx;
        const dz = Position.z[enemy] - sz;
        if (dx * dx + dz * dz > reach * reach) return;
        Health.hp[enemy] -= Damage.amount[shot];
        consumed = true;
      });
    }
    if (consumed) dead.push(shot);
  }

  asteroidHash.query(Position.x[ctx.player], Position.z[ctx.player], (rock) => {
    bounceOffAsteroid(
      ctx.player,
      rock,
      scaled(TUNING.rigMass, ctx.run.mods.rigMassMul, ctx.run.mods.rigMassAdd),
    );
  });

  for (const enemy of enemies) {
    asteroidHash.query(Position.x[enemy], Position.z[enemy], (rock) => {
      bounceOffAsteroid(enemy, rock, Radius.r[enemy] * Radius.r[enemy]);
    });
  }

  // Hull contact. Speed is damage in both directions, which is what makes
  // building momentum an offensive choice rather than a liability.
  const p = ctx.player;
  const speed = Math.hypot(Velocity.x[p], Velocity.z[p]);
  const ramPerSpeed = scaled(
    TUNING.ramDamagePerSpeed,
    ctx.run.mods.ramDamageMul,
    ctx.run.mods.ramDamageAdd,
  );
  const ramming = Math.max(0, speed - TUNING.ramMinSpeed) * ramPerSpeed;
  const touching = new Set<number>();
  hash.query(Position.x[p], Position.z[p], (enemy) => {
    if (Health.hp[enemy] <= 0) return;
    const reach = Radius.r[p] + Radius.r[enemy];
    const dx = Position.x[enemy] - Position.x[p];
    const dz = Position.z[enemy] - Position.z[p];
    const d2 = dx * dx + dz * dz;
    if (d2 > reach * reach) return;
    const d = Math.sqrt(d2) || 1;
    Health.hp[enemy] -= ramming > 0 ? ramming : 0;
    ctx.run.hull -= 14 * dt;
    touching.add(enemy);
    if (ctx.run.mods.kineticFeed > 0 && !ctx.run.ramContact.has(enemy)) {
      gainOre(ctx, Archetype.id[enemy] + 1);
    }
    // Push apart so nothing tunnels or sticks.
    applyImpulse(p, (-dx / d) * 6, (-dz / d) * 6);
  });
  ctx.run.ramContact = touching;

  for (const eid of dead) despawn(ctx, eid);
  for (const eid of enemies) {
    if (Health.hp[eid] <= 0) {
      gainOre(ctx, 1 + Archetype.id[eid]);
      ctx.run.enemyCount--;
      despawn(ctx, eid);
    }
  }

  if (ctx.run.hull <= 0) ctx.run.over = true;
}
