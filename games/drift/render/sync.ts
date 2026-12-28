import * as THREE from 'three';
import { query } from 'bitecs';
import {
  Position, Velocity, Facing, Radius, Archetype, Tier,
  EnemyTag, ProjectileTag, AsteroidTag, OreTag, type GameWorld,
} from '../sim/world';
import { ENEMY_TYPES } from '../content/enemies';
import { ASTEROID_TIERS } from '../content/asteroids';
import { TUNING } from '../tuning';
import type { Renderable } from './scene';
import { rememberPositions, smoothPosition } from './smooth';

const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const up = new THREE.Vector3(0, 1, 0);
const tumble = new THREE.Vector3(0.37, 0.86, 0.35).normalize();
const scale = new THREE.Vector3();
const pos = new THREE.Vector3();
const camTarget = new THREE.Vector3();
const rigAt = { x: 0, z: 0 };

/** Puts the camera straight over the rig, for the start of a run. */
export function snapCamera(ctx: GameWorld, r: Renderable): void {
  rememberPositions();
  r.camera.position.set(Position.x[ctx.player], r.cameraHeight, Position.z[ctx.player] + 0.001);
}

/**
 * Pulls simulation state into the scene graph once per rendered frame, `blend` of the way from the
 * step before to the last one (see smooth.ts).
 * Nothing in `sim/` imports three, and nothing here writes to the ECS.
 */
export function syncScene(ctx: GameWorld, r: Renderable, dt: number, blend: number): void {
  const p = ctx.player;
  smoothPosition(p, blend, rigAt);
  const { x: px, z: pz } = rigAt;

  r.rig.position.set(px, 0, pz);
  r.rig.rotation.y = Facing.angle[p];

  // Camera leads the velocity vector so fast drift reveals where you are going
  // rather than where you have been.
  camTarget.set(
    px + Velocity.x[p] * TUNING.cameraLead,
    r.cameraHeight,
    pz + Velocity.z[p] * TUNING.cameraLead + 0.001,
  );
  const k = 1 - Math.exp(-TUNING.cameraLerp * dt);
  r.camera.position.lerp(camTarget, k);
  r.camera.lookAt(r.camera.position.x, 0, r.camera.position.z - 0.001);

  pos.y = 0;
  const counts = new Map<string, number>();
  for (const kind of r.pools.keys()) counts.set(kind, 0);

  for (const eid of query(ctx.world, [EnemyTag, Position, Radius, Archetype])) {
    const type = ENEMY_TYPES[Archetype.id[eid]] ?? ENEMY_TYPES[0];
    const mesh = r.pools.get(type.mesh);
    if (!mesh) continue;
    const i = counts.get(type.mesh) ?? 0;
    if (i >= mesh.instanceMatrix.count) continue;

    q.setFromAxisAngle(up, Facing.angle[eid]);
    smoothPosition(eid, blend, pos);
    scale.setScalar(Radius.r[eid]);
    m.compose(pos, q, scale);
    mesh.setMatrixAt(i, m);
    counts.set(type.mesh, i + 1);
  }

  for (const [kind, mesh] of r.pools) {
    mesh.count = counts.get(kind) ?? 0;
    mesh.instanceMatrix.needsUpdate = true;
  }

  let shotIndex = 0;
  q.identity();
  scale.setScalar(1);
  for (const eid of query(ctx.world, [ProjectileTag, Position])) {
    if (shotIndex >= r.shots.instanceMatrix.count) break;
    smoothPosition(eid, blend, pos);
    m.compose(pos, q, scale);
    r.shots.setMatrixAt(shotIndex++, m);
  }
  r.shots.count = shotIndex;
  r.shots.instanceMatrix.needsUpdate = true;

  const rockCounts = new Map<string, number>();
  for (const kind of r.rocks.keys()) rockCounts.set(kind, 0);
  for (const eid of query(ctx.world, [AsteroidTag, Position, Radius, Facing, Tier])) {
    const type = ASTEROID_TIERS[Tier.id[eid]] ?? ASTEROID_TIERS[0];
    const mesh = r.rocks.get(type.mesh);
    if (!mesh) continue;
    const i = rockCounts.get(type.mesh) ?? 0;
    if (i >= mesh.instanceMatrix.count) continue;
    q.setFromAxisAngle(tumble, Facing.angle[eid]);
    smoothPosition(eid, blend, pos);
    scale.setScalar(Radius.r[eid]);
    m.compose(pos, q, scale);
    mesh.setMatrixAt(i, m);
    rockCounts.set(type.mesh, i + 1);
  }
  for (const [kind, mesh] of r.rocks) {
    mesh.count = rockCounts.get(kind) ?? 0;
    mesh.instanceMatrix.needsUpdate = true;
  }

  let oreIndex = 0;
  q.identity();
  for (const eid of query(ctx.world, [OreTag, Position, Radius])) {
    if (oreIndex >= r.ore.instanceMatrix.count) break;
    smoothPosition(eid, blend, pos);
    pos.y = 0.3;
    scale.setScalar(Radius.r[eid]);
    m.compose(pos, q, scale);
    r.ore.setMatrixAt(oreIndex++, m);
  }
  r.ore.count = oreIndex;
  r.ore.instanceMatrix.needsUpdate = true;

  const target = ctx.run.drillTarget;
  if (target >= 0 && ctx.run.drillEfficiency > 0) {
    r.beamPos[0] = px;
    r.beamPos[1] = 0.35;
    r.beamPos[2] = pz;
    smoothPosition(target, blend, pos);
    r.beamPos[3] = pos.x;
    r.beamPos[4] = 0.35;
    r.beamPos[5] = pos.z;
    const attr = r.beam.geometry.getAttribute('position');
    attr.needsUpdate = true;
    r.beam.visible = true;
    const mat = r.beam.material as THREE.LineBasicMaterial;
    mat.opacity = 0.35 + ctx.run.drillEfficiency * 0.65;
  } else {
    r.beam.visible = false;
  }
}
