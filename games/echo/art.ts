import type Phaser from 'phaser';
import { PAD_SIZE } from './config';
import { bakeTexture } from '../../shared/stamps';

/**
 * The pad textures, each drawn once in white and tinted to a pad's color by the scene: the body,
 * its rim, a soft halo for the flash, and one shape mark per pad so color is never the only cue.
 */

const RADIUS = 26;
/** How far the halo spills past the pad on every side. */
export const HALO = 28;
export const MARK_SIZE = 56;

export function padTexture(scene: Phaser.Scene): string {
  return bakeTexture(scene, 'echo-pad', PAD_SIZE, PAD_SIZE, (g) => {
    g.fillStyle(0xffffff, 1).fillRoundedRect(0, 0, PAD_SIZE, PAD_SIZE, RADIUS);
  });
}

export function rimTexture(scene: Phaser.Scene): string {
  return bakeTexture(scene, 'echo-rim', PAD_SIZE, PAD_SIZE, (g) => {
    g.lineStyle(4, 0xffffff, 1).strokeRoundedRect(2, 2, PAD_SIZE - 4, PAD_SIZE - 4, RADIUS - 2);
  });
}

/** Faint rounded rects stacked from wide to narrow, so the light is strongest at the pad's edge. */
export function haloTexture(scene: Phaser.Scene): string {
  const size = PAD_SIZE + HALO * 2;
  return bakeTexture(scene, 'echo-halo', size, size, (g) => {
    const layers = 7;
    for (let i = 0; i < layers; i++) {
      const spill = (HALO * (layers - i)) / layers;
      g.fillStyle(0xffffff, 0.06).fillRoundedRect(HALO - spill, HALO - spill, PAD_SIZE + spill * 2, PAD_SIZE + spill * 2, RADIUS + spill);
    }
  });
}

/** Draws pad `pad`'s mark centered on (cx, cy): a triangle, a ring, a square or a plus. */
export function drawMark(g: Phaser.GameObjects.Graphics, pad: number, cx: number, cy: number, size: number): void {
  const h = size / 2;
  if (pad === 0) g.fillTriangle(cx, cy - h * 0.8, cx + h * 0.85, cy + h * 0.65, cx - h * 0.85, cy + h * 0.65);
  else if (pad === 1) g.strokeCircle(cx, cy, h * 0.62);
  else if (pad === 2) g.fillRoundedRect(cx - h * 0.68, cy - h * 0.68, h * 1.36, h * 1.36, 6);
  else {
    g.fillRect(cx - h * 0.22, cy - h * 0.8, h * 0.44, h * 1.6);
    g.fillRect(cx - h * 0.8, cy - h * 0.22, h * 1.6, h * 0.44);
  }
}

export function markTexture(scene: Phaser.Scene, pad: number): string {
  return bakeTexture(scene, `echo-mark-${pad}`, MARK_SIZE, MARK_SIZE, (g) => {
    g.fillStyle(0xffffff, 1).lineStyle(MARK_SIZE * 0.14, 0xffffff, 1);
    drawMark(g, pad, MARK_SIZE / 2, MARK_SIZE / 2, MARK_SIZE);
  });
}
