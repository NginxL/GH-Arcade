import Phaser from 'phaser';
import { GAME_ID, HEIGHT, PIECE_COLORS, WIDTH } from '../config';
import { EXTRA_CONTROLS } from '../controls';
import { PIECE_TYPES, ROTATIONS } from '../logic';
import { ownHelp } from '../../../shared/own-controls';
import { DAILY_MODES } from '../../../shared/rng';
import { buildMenu, SCENE } from '../../../shared/scenes';
import { helpKeys } from '../../../shared/settings';
import { NEON, reducedMotion } from '../../../shared/ui';

const CELL = 22;

export class MenuScene extends Phaser.Scene {
  constructor() {
    super(SCENE.menu);
  }

  create(): void {
    // Pieces drifting down and slowly turning behind the title.
    PIECE_TYPES.concat(PIECE_TYPES).forEach((type, i) => {
      const g = this.add.graphics();
      ROTATIONS[type][0].forEach((row, r) =>
        row.forEach((v, c) => {
          if (v) g.fillStyle(PIECE_COLORS[type], 1).fillRoundedRect(c * CELL - 2 * CELL, r * CELL - 2 * CELL, CELL - 3, CELL - 3, 4);
        }),
      );
      const container = this.add.container(60 + ((i * 97) % (WIDTH - 120)), -100 - i * 90, [g]).setAlpha(0.18);
      if (reducedMotion()) {
        container.setY(40 + ((i * 131) % (HEIGHT - 80))).setAngle((i % 4) * 90);
        return;
      }
      this.tweens.add({
        targets: container,
        y: HEIGHT + 100,
        angle: Phaser.Math.Between(-1, 1) * 90,
        duration: 9000 + (i % 5) * 1500,
        delay: i * 600,
        repeat: -1,
      });
    });

    const own = ownHelp(GAME_ID, EXTRA_CONTROLS);
    buildMenu(this, {
      gameId: GAME_ID,
      title: ['NEON', 'STACK'],
      colors: [NEON.purple, NEON.yellow],
      help: `Move: ${helpKeys(['left', 'right'], '← →')} / drag    Rotate: ${own.key('rotCW', '↑ X')} ${own.key('rotCCW', 'Z')} / tap    Hard drop: ${own.key('drop', 'Space')} / flick up\nHold: ${own.key('hold', 'C / Shift')}    Gamepad: d-pad, ${own.button('rotCW', 'A')} ${own.button('rotCCW', 'B')} rotate, ${own.button('hold', 'Y')} hold, ${own.button('drop', 'up')} drops    Pause: ${helpKeys('pause', 'P')} / Start`,
      // Daily: the same piece order for everyone on a given (UTC) date, with its own best score.
      modes: DAILY_MODES,
      // Two players take a run each on one device, and the higher score wins.
      turns: true,
    });
  }
}
