import Phaser from 'phaser';
import { BOARD_H, BOARD_W, BOARD_X, CELL, COLS, DISC_R, GAME_ID, HEIGHT, HOLE_R, ROWS, STREAK_KEY, WIDTH } from '../config';
import { readBestRun } from '../scoring';
import { buildMenu, SCENE } from '../../../shared/scenes';
import { helpKeys } from '../../../shared/settings';
import { loadJSON } from '../../../shared/storage';
import { drawGrid, NEON, neonText, reducedMotion } from '../../../shared/ui';
import { VERSUS_MODES } from '../../../shared/versus';

/** A few moves into a game, as [column, row from the bottom, side]. */
const BACKDROP_DISCS: readonly (readonly [number, number, 1 | 2])[] = [
  [3, 0, 1],
  [2, 0, 2],
  [3, 1, 1],
  [4, 0, 2],
  [2, 1, 1],
  [3, 2, 2],
  [5, 0, 1],
  [1, 0, 2],
];

/** Menu backdrop: a ghostly board with a game under way and a disc dropping into it. */
export class MenuScene extends Phaser.Scene {
  constructor() {
    super(SCENE.menu);
  }

  create(): void {
    drawGrid(this, WIDTH, HEIGHT);
    const top = (HEIGHT - BOARD_H) / 2;
    const x = (col: number) => BOARD_X + col * CELL + CELL / 2;
    const y = (fromBottom: number) => top + (ROWS - 1 - fromBottom) * CELL + CELL / 2;

    const g = this.add.graphics().setAlpha(0.2);
    g.lineStyle(3, NEON.blue, 1).strokeRoundedRect(BOARD_X - 10, top - 10, BOARD_W + 20, BOARD_H + 20, 18);
    g.lineStyle(2, NEON.purple, 1);
    for (let col = 0; col < COLS; col++) for (let row = 0; row < ROWS; row++) g.strokeCircle(x(col), y(row), HOLE_R);
    for (const [col, row, side] of BACKDROP_DISCS) g.fillStyle(side === 1 ? NEON.pink : NEON.yellow, 1).fillCircle(x(col), y(row), DISC_R);

    // One more disc falls into place, over and over.
    const falling = this.add.circle(x(4), reducedMotion() ? y(1) : top - CELL, DISC_R, NEON.pink, 0.2);
    if (!reducedMotion()) this.tweens.add({ targets: falling, y: y(1), duration: 900, ease: 'Bounce.easeOut', repeat: -1, repeatDelay: 1800 });

    buildMenu(this, {
      gameId: GAME_ID,
      title: ['NEON', 'FOUR'],
      colors: [NEON.pink, NEON.yellow],
      help: `Move ${helpKeys(['left', 'right'], '← → / A D')}   Drop ${helpKeys('action', 'Space')}   or click / tap a column\nLine up four to win   2 players take turns on one device   Pause: ${helpKeys('pause', 'P')} / Start`,
      modes: [...VERSUS_MODES],
    });

    const best = readBestRun(loadJSON<unknown>(STREAK_KEY, null));
    if (best > 0) neonText(this, WIDTH / 2, 352, `BEST RUN ${best} ${best === 1 ? 'WIN' : 'WINS'}`, 11, NEON.green);
  }
}
