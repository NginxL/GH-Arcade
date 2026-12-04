import type Phaser from 'phaser';
import { E, N, S, type Shape, SHAPE_MASK, W } from './board';
import { NEON } from '../../shared/ui';

/**
 * Neon Circuit's drawings, each made once per tile size as a texture and shared by every tile that
 * shows it. A tile is one Image turned to its position, so turning a tile is a change of angle.
 */

/** How a wire is shown: without power, with power, or part of a solved board. */
export type WireState = 'off' | 'on' | 'done';

const OFF_COLOR = 0x34346a;
const OFF_CORE = 0x4a4a8c;
const PLATE_FILL = 0x0b0b1f;

function wireColor(state: WireState): number {
  return state === 'done' ? NEON.green : state === 'on' ? NEON.cyan : OFF_COLOR;
}

/** The ends of the arms of a shape as it is drawn before any turn, as offsets from the tile's middle in half tiles. */
function armEnds(shape: Shape): [number, number][] {
  const mask = SHAPE_MASK[shape];
  const ends: [number, number][] = [];
  if (mask & N) ends.push([0, -1]);
  if (mask & E) ends.push([1, 0]);
  if (mask & S) ends.push([0, 1]);
  if (mask & W) ends.push([-1, 0]);
  return ends;
}

/** The texture of one wire shape in one state at tile size `s`. */
export function wireTexture(scene: Phaser.Scene, s: number, shape: Shape, state: WireState): string {
  const key = `circuit-wire-${s}-${shape}-${state}`;
  if (scene.textures.exists(key)) return key;
  const g = scene.make.graphics({}, false);
  const c = s / 2;
  const w = Math.max(4, Math.round(s * 0.15));
  const color = wireColor(state);
  const powered = state !== 'off';
  const ends = armEnds(shape);
  // Wide faint strokes under the wire stand in for a glow, which costs nothing once it is a texture.
  const layers: [number, number, number][] = powered
    ? [
        [w * 2.8, color, 0.1],
        [w * 1.9, color, 0.2],
        [w, color, 1],
        [Math.max(1.5, w * 0.3), NEON.white, 0.75],
      ]
    : [
        [w, OFF_COLOR, 1],
        [Math.max(1.5, w * 0.3), OFF_CORE, 1],
      ];
  for (const [width, tint, alpha] of layers) {
    g.lineStyle(width, tint, alpha);
    for (const [dx, dy] of ends) g.lineBetween(c, c, c + dx * c, c + dy * c);
    // Round off the joint in the middle, where the square ends of the arms meet.
    g.fillStyle(tint, alpha).fillCircle(c, c, width / 2);
  }
  if (shape === 'end') {
    // A dead end finishes in a terminal: a ring that fills with light when it has power.
    const r = s * 0.2;
    if (powered) g.fillStyle(color, 0.16).fillCircle(c, c, r * 1.5);
    g.fillStyle(color, 1).fillCircle(c, c, r);
    g.fillStyle(NEON.bg, 1).fillCircle(c, c, r * 0.6);
    g.fillStyle(powered ? NEON.white : OFF_CORE, 1).fillCircle(c, c, r * 0.3);
  }
  g.generateTexture(key, s, s);
  g.destroy();
  return key;
}

/** The dark plate under every tile. */
export function plateTexture(scene: Phaser.Scene, s: number): string {
  const key = `circuit-plate-${s}`;
  if (scene.textures.exists(key)) return key;
  const radius = Math.max(3, s * 0.12);
  const g = scene.make.graphics({}, false);
  g.fillStyle(PLATE_FILL, 1).fillRoundedRect(2, 2, s - 4, s - 4, radius);
  g.lineStyle(1, NEON.purple, 0.3).strokeRoundedRect(2, 2, s - 4, s - 4, radius);
  g.generateTexture(key, s, s);
  g.destroy();
  return key;
}

/** The power source's badge: a lightning bolt in a box, drawn over the tile's wires. It never turns. */
export function sourceTexture(scene: Phaser.Scene, s: number): string {
  const key = `circuit-source-${s}`;
  if (scene.textures.exists(key)) return key;
  const c = s / 2;
  const h = s * 0.25;
  const radius = Math.max(3, h * 0.3);
  const g = scene.make.graphics({}, false);
  g.fillStyle(NEON.yellow, 0.14).fillRoundedRect(c - h - 4, c - h - 4, 2 * h + 8, 2 * h + 8, radius + 3);
  g.fillStyle(NEON.bg, 1).fillRoundedRect(c - h, c - h, 2 * h, 2 * h, radius);
  g.lineStyle(2, NEON.yellow, 1).strokeRoundedRect(c - h, c - h, 2 * h, 2 * h, radius);
  // The bolt is two triangles that overlap in the middle.
  g.fillStyle(NEON.yellow, 1);
  g.fillTriangle(c + 0.2 * h, c - 0.75 * h, c - 0.45 * h, c + 0.12 * h, c + 0.12 * h, c + 0.12 * h);
  g.fillTriangle(c - 0.2 * h, c + 0.75 * h, c + 0.45 * h, c - 0.12 * h, c - 0.12 * h, c - 0.12 * h);
  g.generateTexture(key, s, s);
  g.destroy();
  return key;
}
