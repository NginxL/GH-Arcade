import * as THREE from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FIXED_DT, TUNING } from '../tuning';
import { input, resetInput } from '../sim/input';
import { startLoop } from '../sim/loop';
import { stepWorld } from '../sim/step';
import { createRun, Position, Velocity } from '../sim/world';
import type { Renderable } from './scene';
import { rememberPositions } from './smooth';
import { snapCamera, syncScene } from './sync';

let tick: (now: number) => void;
let now: number;

beforeEach(() => {
  now = 0;
  resetInput();
  vi.stubGlobal('performance', { now: () => now });
  vi.stubGlobal('requestAnimationFrame', (fn: (now: number) => void) => void (tick = fn));
});
afterEach(() => vi.unstubAllGlobals());

/** The parts of the scene that need no graphics card. */
function view(): Renderable {
  const mesh = () => new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.Material(), 512);
  return {
    camera: new THREE.PerspectiveCamera(52, 16 / 9),
    rig: new THREE.Group(),
    pools: new Map(['shard', 'pod', 'hauler'].map((kind) => [kind, mesh()])),
    rocks: new Map(),
    ore: mesh(),
    shots: mesh(),
    beam: new THREE.Line(),
    beamPos: new Float32Array(6),
    cameraHeight: TUNING.cameraHeight,
  } as unknown as Renderable;
}

/** Pixels per world unit on a 1080p screen. */
const PIXELS = 1080 / 2 / (TUNING.cameraHeight * Math.tan(THREE.MathUtils.degToRad(26)));

/** Thrusts right until the speed is steady, then returns how far the rig wanders on screen, in pixels. */
function wobble(hz: number, speed: number): number {
  const ctx = createRun(1);
  ctx.run.spawnTimer = Infinity;
  Position.x[ctx.player] = -200;
  const r = view();
  snapCamera(ctx, r);
  input.thrustX = 1;
  const onScreen: number[] = [];
  let time = 0;
  startLoop(
    (frame) => frame * speed,
    (dt) => {
      rememberPositions();
      stepWorld(ctx, dt);
    },
    (frame, blend) => {
      syncScene(ctx, r, frame, blend);
      time += frame * speed;
      if (time > 8) onScreen.push((r.rig.position.x - r.camera.position.x) * PIXELS);
    },
  );
  while (time < 12) tick((now += 1000 / hz));
  expect(Velocity.x[ctx.player]).toBeGreaterThan(20);
  return Math.max(...onScreen) - Math.min(...onScreen);
}

it.each([
  [60, 1],
  [60, 0.85],
  [60, 0.7],
  [75, 1],
  [120, 1],
  [144, 1],
  [144, 0.7],
])('keeps the rig still on screen at %i Hz and %f of full speed', (hz, speed) => {
  expect(wobble(hz, speed)).toBeLessThan(0.5);
});

it('does not draw a new thing on its way from where an old one was', () => {
  const ctx = createRun(1);
  const r = view();
  Position.x[ctx.player] = 100;
  rememberPositions();
  Position.x[ctx.player] = -100;
  syncScene(ctx, r, FIXED_DT, 0.5);
  expect(r.rig.position.x).toBe(-100);
});
