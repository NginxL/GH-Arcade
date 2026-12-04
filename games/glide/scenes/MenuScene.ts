import Phaser from 'phaser';
import { Cave } from '../cave';
import { GAME_ID, HEIGHT, SEGMENT, WIDTH } from '../config';
import { createRng, DAILY_MODES } from '../../../shared/rng';
import { buildMenu, SCENE } from '../../../shared/scenes';
import { helpKeys } from '../../../shared/settings';
import { NEON, reducedMotion } from '../../../shared/ui';

/** Where the backdrop cavern starts: far enough in that it already winds and narrows. */
const BACKDROP_FROM = 9000;
/** Backdrop drift in pixels per second. */
const DRIFT = 45;

/** Title screen over a dim cavern drifting by (still under reduced motion). */
export class MenuScene extends Phaser.Scene {
  private cave!: Cave;
  private backdrop!: Phaser.GameObjects.Graphics;

  constructor() {
    super(SCENE.menu);
  }

  create(): void {
    // Always the same cavern here: it is scenery, not a preview of the next run.
    this.cave = new Cave(createRng('glide-menu').next);
    this.backdrop = this.add.graphics().setAlpha(0.45);
    this.drawBackdrop(BACKDROP_FROM);
    buildMenu(this, {
      gameId: GAME_ID,
      title: ['NEON', 'GLIDE'],
      colors: [NEON.cyan, NEON.pink],
      help: `Thrust: hold ${helpKeys('action', 'Space')} / ${helpKeys('up', '↑')} / A / the screen    Let go to sink\nOrbs in a row build the multiplier; miss one and it resets    Pause: ${helpKeys('pause', 'P')} / Start`,
      // Daily: the same cavern for everyone on a given (UTC) date, with its own best score.
      modes: DAILY_MODES,
    });
  }

  update(now: number): void {
    if (reducedMotion()) return;
    this.drawBackdrop(BACKDROP_FROM + (now / 1000) * DRIFT);
  }

  private drawBackdrop(scroll: number): void {
    const cave = this.cave;
    cave.extendTo(scroll + WIDTH + SEGMENT * 2);
    cave.trimBefore(scroll - SEGMENT * 2);
    const g = this.backdrop.clear();
    const first = Math.floor(scroll / SEGMENT);
    const last = Math.ceil((scroll + WIDTH) / SEGMENT);
    for (const side of [-1, 1]) {
      const edge = side === -1 ? 0 : HEIGHT;
      g.fillStyle(NEON.purple, 0.14).beginPath().moveTo(first * SEGMENT - scroll, edge);
      for (let i = first; i <= last; i++) {
        const n = cave.nodeAt(i);
        g.lineTo(i * SEGMENT - scroll, n.c + side * n.h);
      }
      g.lineTo(last * SEGMENT - scroll, edge).closePath().fillPath();
      g.lineStyle(2, NEON.purple, 0.8).beginPath();
      for (let i = first; i <= last; i++) {
        const n = cave.nodeAt(i);
        const y = n.c + side * n.h;
        if (i === first) g.moveTo(i * SEGMENT - scroll, y);
        else g.lineTo(i * SEGMENT - scroll, y);
      }
      g.strokePath();
    }
  }
}
