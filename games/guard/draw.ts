import type Phaser from 'phaser';
import { DOME_RADIUS, DOME_XS, GROUND_Y, HEIGHT, TOWER_HEAD_Y, TOWER_X, WIDTH } from './config';
import { createRng } from '../../shared/rng';
import { NEON, reducedMotion, sparkTexture } from '../../shared/ui';

/** Shades of the night that are not accents: the far ridge and the ground. */
const RIDGE_COLOR = 0x0b0b20;
const GROUND_COLOR = 0x080816;

const GLOW_BANDS = 36;
const GLOW_BAND_HEIGHT = 5;

/**
 * The backdrop both scenes share: stars, a glow along the horizon, a far ridge, and (with `ground`)
 * the plain the domes stand on. Drawn once. The sky is seeded, so it is the same sky every night.
 */
export function drawSky(scene: Phaser.Scene, ground = true): void {
  const rng = createRng('guard:sky');
  const g = scene.add.graphics().setDepth(-10);

  const glowTop = GROUND_Y - GLOW_BANDS * GLOW_BAND_HEIGHT;
  for (let i = 0; i < GLOW_BANDS; i++) {
    const t = (i + 1) / GLOW_BANDS;
    g.fillStyle(NEON.purple, 0.2 * t * t).fillRect(0, glowTop + i * GLOW_BAND_HEIGHT, WIDTH, GLOW_BAND_HEIGHT);
    // The last stretch above the horizon warms up.
    if (t > 0.7) g.fillStyle(NEON.pink, 0.22 * (t - 0.7)).fillRect(0, glowTop + i * GLOW_BAND_HEIGHT, WIDTH, GLOW_BAND_HEIGHT);
  }

  for (let i = 0; i < 120; i++) {
    const y = rng.next() * (GROUND_Y - 30);
    // Stars thin out and dim toward the glow.
    const dim = 1 - (y / GROUND_Y) * 0.7;
    g.fillStyle(0xffffff, (0.12 + rng.next() * 0.45) * dim).fillCircle(rng.next() * WIDTH, y, rng.next() < 0.12 ? 1.5 : 1);
  }

  // The far ridge, as one filled outline with a faint lit edge.
  const ridge: number[] = [];
  for (let x = 0; x <= WIDTH; x += 40) ridge.push(GROUND_Y - 14 - rng.next() * 46);
  g.fillStyle(RIDGE_COLOR, 1).beginPath();
  g.moveTo(0, GROUND_Y);
  ridge.forEach((y, i) => g.lineTo(i * 40, y));
  g.lineTo(WIDTH, GROUND_Y);
  g.closePath();
  g.fillPath();
  g.lineStyle(1, NEON.purple, 0.35).beginPath();
  g.moveTo(0, ridge[0]);
  ridge.forEach((y, i) => g.lineTo(i * 40, y));
  g.strokePath();

  g.fillStyle(ground ? GROUND_COLOR : RIDGE_COLOR, 1).fillRect(0, GROUND_Y, WIDTH, HEIGHT - GROUND_Y);
  if (ground) {
    // Lines fanning out toward the player give the plain some depth.
    g.lineStyle(1, NEON.purple, 0.14);
    for (let x = -480; x <= WIDTH + 480; x += 80) g.lineBetween(WIDTH / 2 + (x - WIDTH / 2) * 0.45, GROUND_Y, x, HEIGHT);
    g.lineStyle(2, NEON.purple, 0.85).lineBetween(0, GROUND_Y, WIDTH, GROUND_Y);
  }

  if (reducedMotion()) return;
  const key = sparkTexture(scene);
  for (let i = 0; i < 14; i++) {
    const star = scene.add
      .image(rng.next() * WIDTH, 20 + rng.next() * (GROUND_Y - 220), key)
      .setScale(0.3)
      .setAlpha(0.15)
      .setDepth(-9);
    scene.tweens.add({ targets: star, alpha: 0.9, duration: 700 + rng.next() * 1600, delay: rng.next() * 2000, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }
}

function domeArc(g: Phaser.GameObjects.Graphics, x: number, radius: number): void {
  g.beginPath();
  g.arc(x, GROUND_Y, radius, Math.PI, Math.PI * 2);
}

/**
 * Redraws the spire's mast and the row of domes: a standing dome is a glass shell over a few
 * blocks, a lost one a line of rubble. Called only when a dome changes.
 */
export function drawDomes(g: Phaser.GameObjects.Graphics, alive: readonly boolean[]): void {
  g.clear();

  // The mast stands behind the middle dome; its emitter is drawn live by the game scene.
  g.fillStyle(NEON.yellow, 0.22).fillTriangle(TOWER_X - 9, GROUND_Y, TOWER_X + 9, GROUND_Y, TOWER_X, TOWER_HEAD_Y - 4);
  g.lineStyle(2, NEON.yellow, 0.9).lineBetween(TOWER_X - 9, GROUND_Y, TOWER_X, TOWER_HEAD_Y + 6);
  g.lineBetween(TOWER_X + 9, GROUND_Y, TOWER_X, TOWER_HEAD_Y + 6);
  g.lineStyle(1, NEON.yellow, 0.5);
  for (let y = GROUND_Y - 52; y > TOWER_HEAD_Y + 12; y -= 12) {
    const half = (9 * (y - TOWER_HEAD_Y - 6)) / (GROUND_Y - TOWER_HEAD_Y - 6);
    g.lineBetween(TOWER_X - half, y, TOWER_X + half, y);
  }

  DOME_XS.forEach((x, i) => {
    if (!alive[i]) {
      g.fillStyle(NEON.muted, 0.35);
      g.fillRect(x - 20, GROUND_Y - 4, 9, 4).fillRect(x - 6, GROUND_Y - 7, 7, 7).fillRect(x + 8, GROUND_Y - 3, 11, 3);
      g.lineStyle(2, NEON.muted, 0.7).beginPath();
      g.moveTo(x - DOME_RADIUS, GROUND_Y);
      g.lineTo(x - 22, GROUND_Y - 9);
      g.lineTo(x - 15, GROUND_Y - 3);
      g.lineTo(x - 6, GROUND_Y - 12);
      g.lineTo(x + 3, GROUND_Y - 4);
      g.lineTo(x + 14, GROUND_Y - 8);
      g.lineTo(x + DOME_RADIUS, GROUND_Y);
      g.strokePath();
      return;
    }
    g.fillStyle(NEON.cyan, 0.14);
    domeArc(g, x, DOME_RADIUS);
    g.closePath();
    g.fillPath();
    g.fillStyle(NEON.cyan, 0.6);
    g.fillRect(x - 16, GROUND_Y - 11, 6, 11).fillRect(x - 7, GROUND_Y - 19, 7, 19).fillRect(x + 3, GROUND_Y - 14, 5, 14).fillRect(x + 11, GROUND_Y - 8, 6, 8);
    g.lineStyle(6, NEON.cyan, 0.12);
    domeArc(g, x, DOME_RADIUS);
    g.strokePath();
    g.lineStyle(2, NEON.cyan, 1);
    domeArc(g, x, DOME_RADIUS);
    g.strokePath();
    g.lineStyle(1, NEON.white, 0.55);
    g.beginPath();
    g.arc(x, GROUND_Y, DOME_RADIUS - 6, Math.PI * 1.15, Math.PI * 1.42);
    g.strokePath();
  });
}
