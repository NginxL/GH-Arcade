import Phaser from 'phaser';
import { GAME_ID, HEIGHT, WIDTH, WINDING } from '../config';
import { plateTexture, sourceTexture, wireTexture } from '../art';
import { generateBoard, powerDepths, shapeOf } from '../board';
import { createRng, DAILY_MODES } from '../../../shared/rng';
import { buildMenu, SCENE } from '../../../shared/scenes';
import { helpKeys } from '../../../shared/settings';
import { NEON, reducedMotion } from '../../../shared/ui';

const TILE = 80;
/** How faint the backdrop's wires are at rest, and at the top of a pulse. */
const REST_ALPHA = 0.14;
const PULSE_ALPHA = 0.42;
/** The pulse travels this many ms per tile along the wires. */
const PULSE_STEP_MS = 110;
const PULSE_MS = 1100;

/** Title screen: a solved circuit behind the title, with power pulsing out from its source. */
export class MenuScene extends Phaser.Scene {
  constructor() {
    super(SCENE.menu);
  }

  create(): void {
    this.drawCircuit();
    buildMenu(this, {
      gameId: GAME_ID,
      title: ['NEON', 'CIRCUIT'],
      colors: [NEON.cyan, NEON.yellow],
      help: `Turn the wires until power from the source reaches every tile, before the clock runs out\n${helpKeys(['left', 'right', 'up', 'down'], 'Arrows')} move    ${helpKeys('action', 'Space')} / click / tap turn    ${helpKeys('alt', 'X')} / right-click turn back    Pause: ${helpKeys('pause', 'P')} / Start`,
      // The daily run has the same boards for everyone on a given (UTC) date; "?mode=daily" opens on it.
      modes: DAILY_MODES,
    });
  }

  /** A fixed, solved board that fills the screen, so the backdrop looks the same every visit. */
  private drawCircuit(): void {
    const cols = Math.ceil(WIDTH / TILE);
    const rows = Math.ceil(HEIGHT / TILE);
    const board = generateBoard(cols, rows, createRng('circuit-menu').next, WINDING);
    board.masks = [...board.solution];
    const depths = powerDepths(board);
    const plate = plateTexture(this, TILE);
    const wires: Phaser.GameObjects.Image[] = [];
    for (let i = 0; i < board.masks.length; i++) {
      const x = (i % cols) * TILE + TILE / 2;
      const y = Math.floor(i / cols) * TILE + TILE / 2;
      const { shape, turns } = shapeOf(board.masks[i]);
      this.add.image(x, y, plate).setAlpha(0.5).setDepth(-10);
      wires.push(this.add.image(x, y, wireTexture(this, TILE, shape, 'on')).setAngle(turns * 90).setAlpha(REST_ALPHA).setDepth(-9));
    }
    const sx = (board.source % cols) * TILE + TILE / 2;
    const sy = Math.floor(board.source / cols) * TILE + TILE / 2;
    this.add.image(sx, sy, sourceTexture(this, TILE)).setAlpha(0.5).setDepth(-8);
    if (reducedMotion()) return;
    wires.forEach((wire, i) => {
      this.tweens.add({ targets: wire, alpha: PULSE_ALPHA, duration: PULSE_MS, delay: (depths[i] * PULSE_STEP_MS) % (2 * PULSE_MS), yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    });
  }
}
