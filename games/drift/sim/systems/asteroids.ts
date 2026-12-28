import { query } from 'bitecs';
import {
  Position,
  Velocity,
  Radius,
  Health,
  Facing,
  Spin,
  Tier,
  AsteroidTag,
  OreTag,
  spawn,
  despawn,
  gainOre,
  EnemyTag,
  type GameWorld,
} from '../world';
import { miningScale, type Vec2 } from '../flight';
import { SpatialHash } from '../spatialHash';
import { ASTEROID_TIERS } from '../../content/asteroids';
import { ARENA_RADIUS, TUNING } from '../../tuning';
import { SYMPATHETIC_DAMAGE, scaled } from '../mods';

export const asteroidHash = new SpatialHash(16);

const va: Vec2 = { x: 0, z: 0 };
const placedX: number[] = [];
const placedZ: number[] = [];
const placedR: number[] = [];

function rollRange(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min);
}

function rollInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

function pickWeighted(rng: () => number): number {
  let total = 0;
  for (let i = 0; i < ASTEROID_TIERS.length; i++) total += ASTEROID_TIERS[i].spawnWeight;
  let r = rng() * total;
  for (let i = 0; i < ASTEROID_TIERS.length; i++) {
    r -= ASTEROID_TIERS[i].spawnWeight;
    if (r <= 0) return i;
  }
  return ASTEROID_TIERS.length - 1;
}

function overlaps(x: number, z: number, r: number): boolean {
  if (Math.hypot(x, z) < 30) return true;
  for (let i = 0; i < placedX.length; i++) {
    const dx = x - placedX[i];
    const dz = z - placedZ[i];
    const lim = r + placedR[i];
    if (dx * dx + dz * dz < lim * lim) return true;
  }
  return false;
}

function writeAsteroid(
  ctx: GameWorld,
  tierIndex: number,
  x: number,
  z: number,
  vx: number,
  vz: number,
  tumble: number,
): number {
  const type = ASTEROID_TIERS[tierIndex];
  const eid = spawn(ctx, [Position, Velocity, Radius, Health, Facing, Spin, Tier, AsteroidTag]);
  Position.x[eid] = x;
  Position.z[eid] = z;
  Velocity.x[eid] = vx;
  Velocity.z[eid] = vz;
  Radius.r[eid] = type.radius;
  Health.hp[eid] = type.hp;
  Health.max[eid] = type.hp;
  Facing.angle[eid] = 0;
  Spin.rate[eid] = tumble;
  Tier.id[eid] = tierIndex;
  return eid;
}

function bounceWall(eid: number): void {
  let px = Position.x[eid];
  let pz = Position.z[eid];
  const dist = Math.hypot(px, pz);
  if (dist <= ARENA_RADIUS) return;
  const nx = px / dist;
  const nz = pz / dist;
  px = nx * ARENA_RADIUS;
  pz = nz * ARENA_RADIUS;
  const into = Velocity.x[eid] * nx + Velocity.z[eid] * nz;
  if (into > 0) {
    Velocity.x[eid] -= (1 + TUNING.bounceRestitution) * into * nx;
    Velocity.z[eid] -= (1 + TUNING.bounceRestitution) * into * nz;
  }
  Position.x[eid] = px;
  Position.z[eid] = pz;
}

/** Seeded, uniform field. Every rock stays outside the 30-unit origin keepout. */
export function generateAsteroidField(ctx: GameWorld): void {
  const rng = ctx.dice('field');
  placedX.length = 0;
  placedZ.length = 0;
  placedR.length = 0;

  let placed = 0;
  let attempts = 0;
  while (placed < TUNING.asteroidCount && attempts < TUNING.asteroidCount * 40) {
    attempts++;
    const tierIndex = pickWeighted(rng);
    const type = ASTEROID_TIERS[tierIndex];
    const angle = rng() * Math.PI * 2;
    const dist = 30 + rng() * (ARENA_RADIUS - 36);
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    if (overlaps(x, z, type.radius)) continue;
    const heading = rng() * Math.PI * 2;
    const speed = rollRange(rng, TUNING.asteroidDriftMin, TUNING.asteroidDriftMax);
    writeAsteroid(
      ctx,
      tierIndex,
      x,
      z,
      Math.cos(heading) * speed,
      Math.sin(heading) * speed,
      (rng() - 0.5) * 1.4,
    );
    placedX.push(x);
    placedZ.push(z);
    placedR.push(type.radius);
    placed++;
  }
}

export function asteroidDriftSystem(ctx: GameWorld, dt: number): void {
  const ents = query(ctx.world, [AsteroidTag, Position, Velocity, Facing, Spin]);
  for (const eid of ents) {
    Position.x[eid] += Velocity.x[eid] * dt;
    Position.z[eid] += Velocity.z[eid] * dt;
    Facing.angle[eid] += Spin.rate[eid] * dt;
    bounceWall(eid);
  }

  asteroidHash.clear();
  for (const eid of ents) asteroidHash.insert(eid, Position.x[eid], Position.z[eid]);
}

export function miningSystem(ctx: GameWorld, dt: number): void {
  const p = ctx.player;
  const px = Position.x[p];
  const pz = Position.z[p];
  let best = -1;
  let bestD = TUNING.miningRange;
  const rocks = query(ctx.world, [AsteroidTag, Position, Health]);
  for (const eid of rocks) {
    if (Health.hp[eid] <= 0) continue;
    const d = Math.hypot(Position.x[eid] - px, Position.z[eid] - pz);
    if (d < bestD) {
      bestD = d;
      best = eid;
    }
  }

  if (best < 0) {
    ctx.run.drillTarget = -1;
    ctx.run.drillEfficiency = 0;
    return;
  }

  const rel = Math.hypot(Velocity.x[p] - Velocity.x[best], Velocity.z[p] - Velocity.z[best]);
  const cutoff = scaled(
    TUNING.miningCutoffSpeed,
    ctx.run.mods.miningCutoffMul,
    ctx.run.mods.miningCutoffAdd,
  );
  const scale = miningScale(rel, cutoff);
  ctx.run.drillTarget = best;
  ctx.run.drillEfficiency = scale;
  const dps = scaled(TUNING.miningDps, ctx.run.mods.miningDpsMul, ctx.run.mods.miningDpsAdd);
  Health.hp[best] -= dps * scale * dt;
}

export function asteroidBreakSystem(ctx: GameWorld): void {
  const dead: number[] = [];
  for (const eid of query(ctx.world, [AsteroidTag, Health])) {
    if (Health.hp[eid] <= 0) dead.push(eid);
  }

  const { rockDice: rng } = ctx;
  const { mods } = ctx.run;
  const fragmentKick = scaled(
    TUNING.fragmentImpulse,
    mods.fragmentImpulseMul,
    mods.fragmentImpulseAdd,
  );
  ctx.run.rocksBroken += dead.length;
  for (const eid of dead) {
    const type = ASTEROID_TIERS[Tier.id[eid]];
    const px = Position.x[eid];
    const pz = Position.z[eid];
    const rockR = Radius.r[eid];
    va.x = Velocity.x[eid];
    va.z = Velocity.z[eid];

    if (mods.sympatheticCharge > 0) {
      const blast = SYMPATHETIC_DAMAGE * mods.sympatheticCharge;
      for (const enemy of query(ctx.world, [EnemyTag, Position, Health, Radius])) {
        if (Health.hp[enemy] <= 0) continue;
        const reach = rockR + Radius.r[enemy] + 1;
        if (Math.hypot(Position.x[enemy] - px, Position.z[enemy] - pz) <= reach) {
          Health.hp[enemy] -= blast;
        }
      }
    }
    if (mods.overburden > 0) mods.miningDpsMul += 0.01;

    despawn(ctx, eid);
    if (ctx.run.drillTarget === eid) {
      ctx.run.drillTarget = -1;
      ctx.run.drillEfficiency = 0;
    }

    if (type.fragmentsInto) {
      const next = ASTEROID_TIERS.findIndex((t) => t.id === type.fragmentsInto);
      const n = rollInt(rng, type.fragmentCount[0], type.fragmentCount[1]);
      for (let i = 0; i < n; i++) {
        const angle = (i / n) * Math.PI * 2 + rng() * 0.4;
        const nx = Math.cos(angle);
        const nz = Math.sin(angle);
        writeAsteroid(
          ctx,
          next,
          px + nx * 0.8,
          pz + nz * 0.8,
          va.x + nx * fragmentKick,
          va.z + nz * fragmentKick,
          (rng() - 0.5) * 2.4,
        );
      }
      continue;
    }

    const drops = rollInt(rng, type.oreDrop[0], type.oreDrop[1]);
    for (let i = 0; i < drops; i++) {
      const angle = (i / drops) * Math.PI * 2 + rng() * 0.5;
      const nx = Math.cos(angle);
      const nz = Math.sin(angle);
      const ore = spawn(ctx, [Position, Velocity, Radius, OreTag]);
      Position.x[ore] = px + nx * 0.4;
      Position.z[ore] = pz + nz * 0.4;
      Velocity.x[ore] = va.x + nx * TUNING.fragmentImpulse * 0.45;
      Velocity.z[ore] = va.z + nz * TUNING.fragmentImpulse * 0.45;
      Radius.r[ore] = 0.45;
    }
  }
}

export function oreSystem(ctx: GameWorld, dt: number): void {
  const p = ctx.player;
  const px = Position.x[p];
  const pz = Position.z[p];
  const collected: number[] = [];
  const magnet = scaled(
    TUNING.magnetRadius,
    ctx.run.mods.magnetRadiusMul,
    ctx.run.mods.magnetRadiusAdd,
  );

  for (const eid of query(ctx.world, [OreTag, Position, Velocity])) {
    const dx = px - Position.x[eid];
    const dz = pz - Position.z[eid];
    const d = Math.hypot(dx, dz);
    if (d <= TUNING.oreCollectRadius) {
      collected.push(eid);
      continue;
    }
    if (d < magnet && d > 0) {
      const a = TUNING.magnetAccel * dt / d;
      Velocity.x[eid] += dx * a;
      Velocity.z[eid] += dz * a;
    }
    Position.x[eid] += Velocity.x[eid] * dt;
    Position.z[eid] += Velocity.z[eid] * dt;
    bounceWall(eid);
  }

  for (const eid of collected) {
    gainOre(ctx, 1);
    despawn(ctx, eid);
  }
}
