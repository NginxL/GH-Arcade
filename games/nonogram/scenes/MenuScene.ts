import Phaser from 'phaser';
import { DIFFICULTIES, DIFFICULTY_ORDER, GAME_ID, HEIGHT, WIDTH } from '../config';
import { EXTRA_CONTROLS } from '../controls';
import { loadSavedGame } from '../saved';
import { formatTime, loadBestTimes } from '../scoring';
import { ownHelp } from '../../../shared/own-controls';
import { continueModes, DAILY_MODE_LABEL } from '../../../shared/rng';
import { takeResumeChoice } from '../../../shared/saved-run';
import { buildMenu, SCENE } from '../../../shared/scenes';
import { helpKeys } from '../../../shared/settings';
import { HUD_LABEL_STYLE, NEON, reducedMotion } from '../../../shared/ui';

const TILE = 40;

export class MenuScene extends Phaser.Scene {
  constructor() {
    super(SCENE.menu);
  }

  /**
   * With an unfinished puzzle saved, the menu first asks whether to carry it on: CONTINUE or NEW GAME,
   * with DAILY beside them when a link asks for a daily the saved one is not. They all come back to this scene with their choice, since the menu's modes all start one scene.
   */
  create(data: { resume?: boolean; fresh?: boolean; daily?: boolean } = {}): void {
    const { start, saved } = takeResumeChoice(data, loadSavedGame);
    if (start) {
      this.scene.start(SCENE.game, start);
      return;
    }
    this.drawBackdrop();

    const own = ownHelp(GAME_ID, EXTRA_CONTROLS);
    buildMenu(this, {
      gameId: GAME_ID,
      title: ['NEON', 'NONOGRAM'],
      colors: [NEON.cyan, NEON.pink],
      help: `The numbers give the runs of filled cells in each row and column, in order. The clock starts with your first cell.\nMouse: left drag fill, right drag X    Touch: drag to paint, TOOL switches between fill and X\n${helpKeys(['left', 'right', 'up', 'down'], 'Arrows')} move    ${helpKeys('action', 'Space')} fill    ${helpKeys('alt', 'X')} / ${own.key('mark', 'F')} mark X    ${own.key('tool', 'T')} tool    Pad: A / B, ${own.button('tool', 'X')} tool    Pause: ${helpKeys('pause', 'P')} / Start`,
      startScene: saved ? SCENE.menu : SCENE.game,
      // The daily puzzle is the same for everyone on a given (UTC) date; "?mode=daily" opens on it.
      modes: saved
        ? continueModes(saved.day)
        : [
            ...DIFFICULTY_ORDER.map((id) => ({ label: DIFFICULTIES[id].label, data: { difficulty: id } })),
            { label: DAILY_MODE_LABEL, data: { daily: true } },
          ],
    });

    if (saved) {
      const what = saved.day === null ? DIFFICULTIES[saved.difficulty].label : DAILY_MODE_LABEL;
      this.add
        .text(WIDTH / 2, 352, `UNFINISHED PUZZLE   ${what}   ${formatTime(saved.elapsedMs / 1000)}`, HUD_LABEL_STYLE)
        .setOrigin(0.5);
      return;
    }

    const times = loadBestTimes();
    const line = DIFFICULTY_ORDER.filter((id) => times[id] !== undefined)
      .map((id) => `${DIFFICULTIES[id].label} ${formatTime(times[id]!)}`)
      .join('    ');
    if (line) {
      this.add
        .text(WIDTH / 2, 352, `BEST TIMES   ${line}`, HUD_LABEL_STYLE)
        .setOrigin(0.5);
    }
  }

  /** A faint half-solved puzzle behind the title: a grid with some cells filled, some crossed out, a few that pulse. */
  private drawBackdrop(): void {
    const g = this.add.graphics().setDepth(-10);
    const lit = this.add.graphics().setDepth(-9).setAlpha(0.35);
    const cols = Math.ceil(WIDTH / TILE);
    const rows = Math.ceil(HEIGHT / TILE);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * TILE;
        const y = r * TILE;
        // A fixed pattern, so the backdrop looks the same every visit.
        const roll = (c * 7919 + r * 104729 + c * r * 31) % 17;
        if (roll < 4) g.fillStyle(NEON.cyan, 0.1).fillRoundedRect(x + 3, y + 3, TILE - 6, TILE - 6, 5);
        else if (roll === 4) lit.fillStyle(NEON.cyan, 0.5).fillRoundedRect(x + 3, y + 3, TILE - 6, TILE - 6, 5);
        else if (roll === 9 || roll === 13) {
          g.lineStyle(2, NEON.pink, 0.16);
          g.lineBetween(x + 13, y + 13, x + TILE - 13, y + TILE - 13);
          g.lineBetween(x + 13, y + TILE - 13, x + TILE - 13, y + 13);
        }
      }
    }
    g.lineStyle(1, NEON.purple, 0.14);
    for (let x = 0; x <= WIDTH; x += TILE) g.lineBetween(x, 0, x, HEIGHT);
    for (let y = 0; y <= HEIGHT; y += TILE) g.lineBetween(0, y, WIDTH, y);
    g.lineStyle(2, NEON.purple, 0.2);
    for (let x = 0; x <= WIDTH; x += TILE * 5) g.lineBetween(x, 0, x, HEIGHT);
    for (let y = 0; y <= HEIGHT; y += TILE * 5) g.lineBetween(0, y, WIDTH, y);
    if (reducedMotion()) return;
    this.tweens.add({ targets: lit, alpha: 0.1, duration: 1800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }
}
