import { createWorld, addEntity, addComponent, removeEntity } from 'bitecs';
import { MAX_ENTITIES } from '../tuning';
import { createRng } from '../../../shared/rng';
import { createMods, FIRST_THRESHOLD, HULL_BASE, type DraftState, type RunMods } from './mods';

const f32 = () => new Float32Array(MAX_ENTITIES);
const u8 = () => new Uint8Array(MAX_ENTITIES);

/**
 * bitECS 0.4 components are plain objects holding your own typed arrays.
 * Struct-of-arrays keeps the hot loops cache friendly and every system a small
 * isolated file.
 */
export const Position = { x: f32(), z: f32() };
export const Velocity = { x: f32(), z: f32() };
export const Facing = { angle: f32() };
export const Radius = { r: f32() };
export const Health = { hp: f32(), max: f32() };
export const Lifetime = { remaining: f32() };
export const Damage = { amount: f32() };
export const Archetype = { id: u8() };
export const Spin = { rate: f32() };
export const Tier = { id: u8() };

export const PlayerTag = {};
export const EnemyTag = {};
export const ProjectileTag = {};
export const AsteroidTag = {};
export const OreTag = {};

export type GameWorld = ReturnType<typeof createGameWorld>;

export interface RunState {
  elapsed: number;
  ore: number;
  /** Lifetime ore. Thresholds read this so a future shop cannot desync levels. */
  oreLifetime: number;
  nextThreshold: number;
  hull: number;
  hullMax: number;
  fireCooldown: number;
  brakeTimer: number;
  brakeCooldown: number;
  spawnTimer: number;
  enemyCount: number;
  over: boolean;
  seed: number | string;
  drillTarget: number;
  drillEfficiency: number;
  mods: RunMods;
  stacks: Record<string, number>;
  draft: DraftState | null;
  ramContact: Set<number>;
  /** Rocks broken so far. */
  rocksBroken: number;
  /** Enemies that have come so far. */
  enemiesSpawned: number;
}

export function createGameWorld(seed: number | string) {
  const world = createWorld();
  const run: RunState = {
    elapsed: 0,
    ore: 0,
    oreLifetime: 0,
    nextThreshold: FIRST_THRESHOLD,
    hull: HULL_BASE,
    hullMax: HULL_BASE,
    fireCooldown: 0,
    brakeTimer: 0,
    brakeCooldown: 0,
    spawnTimer: 0,
    enemyCount: 0,
    over: false,
    seed,
    drillTarget: -1,
    drillEfficiency: 0,
    mods: createMods(),
    stacks: {},
    draft: null,
    ramContact: new Set<number>(),
    rocksBroken: 0,
    enemiesSpawned: 0,
  };
  // Each part of a run rolls its own dice, so nothing the player does (breaking a rock, reaching an
  // upgrade) changes the field or which enemies come next. A daily challenge depends on that.
  const dice = (part: string) => createRng(`${seed}:${part}`).next;
  return { world, run, dice, rockDice: dice('rocks'), draftDice: dice('drafts'), player: 0 };
}

/** A new run: the rig at rest in the middle of a fresh asteroid field. The same seed gives the same field. */
export function createRun(seed: number | string): GameWorld {
  const ctx = createGameWorld(seed);
  const rig = spawn(ctx, [Position, Velocity, Facing, Radius, PlayerTag]);
  // The component arrays outlive a run, so the rig's slot still holds what the last run left in it.
  Position.x[rig] = Position.z[rig] = Velocity.x[rig] = Velocity.z[rig] = Facing.angle[rig] = 0;
  Radius.r[rig] = 1.4;
  ctx.player = rig;
  return ctx;
}

export function gainOre(ctx: GameWorld, amount: number): void {
  ctx.run.ore += amount;
  ctx.run.oreLifetime += amount;
}

export function spawn(
  ctx: { world: ReturnType<typeof createWorld> },
  components: object[],
): number {
  const eid = addEntity(ctx.world);
  for (const c of components) addComponent(ctx.world, eid, c);
  return eid;
}

export function despawn(ctx: { world: ReturnType<typeof createWorld> }, eid: number): void {
  removeEntity(ctx.world, eid);
}
