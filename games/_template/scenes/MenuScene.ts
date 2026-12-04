import Phaser from 'phaser';
import { GAME_ID, HEIGHT, WIDTH } from '../config';
// +daily import { DAILY_MODES } from '../../../shared/rng';
import { buildMenu, SCENE } from '../../../shared/scenes';
import { helpKeys } from '../../../shared/settings';
import { drawGrid } from '../../../shared/ui';

/** Title screen. Draw any backdrop first, then let buildMenu add the title, best score and start prompt. */
export class MenuScene extends Phaser.Scene {
  constructor() {
    super(SCENE.menu);
  }

  create(): void {
    drawGrid(this, WIDTH, HEIGHT);
    buildMenu(this, {
      gameId: GAME_ID,
      title: ['__TITLE__', 'GAME'],
      // For a Daily mode, pass `modes` here: CONTRIBUTING.md lists the four steps under "Daily mode". // -daily
      help: `Move: ${helpKeys(['left', 'right', 'up', 'down'], 'arrows / WASD')} / stick / hold the screen\nCollect as many dots as you can before time runs out    Pause: ${helpKeys('pause', 'P')} / Start`,
      // +daily // Daily: the same dots for everyone on a given (UTC) date, with its own best score.
      // +daily modes: DAILY_MODES,
    });
  }
}
