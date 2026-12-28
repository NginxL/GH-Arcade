import Phaser from 'phaser';
import { drawMark } from '../art';
import { GAME_ID, HEIGHT, MODES, PAD_COUNT, WIDTH } from '../config';
import { DAILY_MODE_LABEL } from '../../../shared/rng';
import { buildMenu, SCENE } from '../../../shared/scenes';
import { helpKeys } from '../../../shared/settings';
import { drawGrid, HUD_LABEL_STYLE, NEON, reducedMotion } from '../../../shared/ui';

/** The order the backdrop pads light up in, over and over: each pad once a loop. */
const DEMO = [0, 2, 1, 3];
const DEMO_STEP_MS = 520;

export class MenuScene extends Phaser.Scene {
  constructor() {
    super(SCENE.menu);
  }

  create(): void {
    drawGrid(this, WIDTH, HEIGHT, 40);
    this.drawPads();

    const lives = (n: number) => `${n} ${n === 1 ? 'LIFE' : 'LIVES'}`;
    buildMenu(this, {
      gameId: GAME_ID,
      title: ['NEON', 'ECHO'],
      colors: [NEON.cyan, NEON.pink],
      help:
        `Watch the pads, then repeat them: ${helpKeys(['up', 'right', 'down', 'left'], 'arrows / WASD')} / d-pad / tap a pad\n` +
        `Be brisk for a perfect bonus    Pause: ${helpKeys('pause', 'P')} / Start    Mute: ${helpKeys('mute', 'M')}`,
      modes: [
        { label: MODES.classic.label, data: { mode: 'classic' } },
        { label: MODES.blitz.label, data: { mode: 'blitz' } },
        // Daily: Classic on the same sequence for everyone on a given (UTC) date, with its own best score.
        { label: DAILY_MODE_LABEL, data: { mode: 'classic', daily: true } },
      ],
      turns: true,
    });

    // What each mode is, under its option (buildMenu spaces four options 190 apart).
    const notes: [number, string][] = [
      [WIDTH / 2 - 285, `GROWS BY 1\n${lives(MODES.classic.lives)}`],
      [WIDTH / 2 - 95, `ALL NEW\n${lives(MODES.blitz.lives)}`],
      [WIDTH / 2 + 95, 'SAME FOR\nEVERYONE'],
      [WIDTH / 2 + 285, '2 PLAYERS\n1 DEVICE'],
    ];
    for (const [x, what] of notes) this.add.text(x, 446, what, { ...HUD_LABEL_STYLE, align: 'center', lineSpacing: 4 }).setOrigin(0.5);
  }

  /** Four faint pads in their diamond behind the title, lighting in turn. */
  private drawPads(): void {
    const colors = [NEON.cyan, NEON.pink, NEON.yellow, NEON.green];
    const offsets = [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ];
    const size = 150;
    const reach = 160;
    for (let pad = 0; pad < PAD_COUNT; pad++) {
      const [dx, dy] = offsets[pad];
      const g = this.add.graphics().setDepth(-5).setAlpha(0.1);
      g.setPosition(WIDTH / 2 + dx * reach, HEIGHT / 2 - 20 + dy * reach);
      g.fillStyle(colors[pad], 0.55).fillRoundedRect(-size / 2, -size / 2, size, size, 28);
      g.lineStyle(4, colors[pad], 1).strokeRoundedRect(-size / 2, -size / 2, size, size, 28);
      g.fillStyle(colors[pad], 1).lineStyle(8, colors[pad], 1);
      drawMark(g, pad, 0, 0, 60);
      if (reducedMotion()) continue;
      // Each pad lights on its own beat of the loop and rests on the others.
      this.tweens.add({
        targets: g,
        alpha: 0.34,
        duration: DEMO_STEP_MS * 0.4,
        yoyo: true,
        delay: DEMO.indexOf(pad) * DEMO_STEP_MS,
        repeat: -1,
        repeatDelay: DEMO.length * DEMO_STEP_MS - DEMO_STEP_MS * 0.8,
      });
    }
  }
}
