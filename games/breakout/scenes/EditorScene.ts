import Phaser from 'phaser';
import { BRICK_GAP, BRICK_H, BRICK_W, brickCenter, COLORS, COLS, EDITOR_SCENE, HEIGHT, ROW_COLORS, WIDTH } from '../config';
import { brickCount, emptyGrid, type Grid, gridToCode, gridToLayout, levelQuery, loadCustomGrid, MAX_ROWS, nextHp, saveCustomGrid } from '../levels';
import { announce } from '../../../shared/announce';
import { ArcadeControls } from '../../../shared/controls';
import { GridCursor } from '../../../shared/grid-cursor';
import { OptionMenu } from '../../../shared/menu';
import { SCENE } from '../../../shared/scenes';
import { helpKeys } from '../../../shared/settings';
import { shareResult } from '../../../shared/share';
import { openSharePanel, type SharePanel } from '../../../shared/share-panel';
import { tone } from '../../../shared/sfx';
import { showToast } from '../../../shared/toast';
import { fadeInScene, fadeToScene, HUD_COLOR, MUTED_COLOR, neonText, PIXEL_FONT, reducedMotion } from '../../../shared/ui';

const PITCH_X = BRICK_W + BRICK_GAP;
const PITCH_Y = BRICK_H + BRICK_GAP;
const BUTTON_Y = 400;
/** The cursor's row below the grid, where it walks the buttons. */
const BUTTON_ROW = MAX_ROWS;
const CURSOR_REPEAT_DELAY_MS = 260;
const CURSOR_REPEAT_MS = 70;

/**
 * The level editor: a grid the size of the brick field, where each cell is empty or a brick of 1 to
 * 3 hits. Click, tap or drag paints with the mouse or a finger; the arrows, d-pad or stick move a
 * cell cursor that the action button paints with. Every change is saved at once (see levels.ts)
 * unless the level came from a shared link, and PLAY starts a game on the level.
 */
export class EditorScene extends Phaser.Scene {
  private grid: Grid = emptyGrid();
  private shared = false;
  private readonly cursor = new GridCursor({ delayMs: CURSOR_REPEAT_DELAY_MS, rateMs: CURSOR_REPEAT_MS });
  /** The button under the cursor while it is on the button row. */
  private button = 0;
  /** The grid column the cursor sits in for each button, so moving up from one lands under it. */
  private buttonCols: number[] = [];
  /** The button under the mouse, or -1. */
  private hoverButton = -1;
  /** The hits being painted by a held pointer, or null when none is down on the grid. */
  private brush: number | null = null;
  private leaving = false;
  private sharing = false;
  private panel: SharePanel | null = null;
  private confirmOpen = false;
  private confirmMenu: OptionMenu | null = null;
  private readyAt = 0;
  private readyFrame = -1;
  private alive = true;

  private controls!: ArcadeControls;
  private heading!: Phaser.GameObjects.Text;
  private bricks: Phaser.GameObjects.Image[][] = [];
  private labels: Phaser.GameObjects.Text[][] = [];
  private buttons: Phaser.GameObjects.Text[] = [];
  private focus!: Phaser.GameObjects.Graphics;
  private status!: Phaser.GameObjects.Text;

  constructor() {
    super(EDITOR_SCENE);
  }

  init(data?: { shared?: Grid }): void {
    if (data?.shared) {
      this.grid = data.shared.map((row) => [...row]);
      this.shared = true;
    } else {
      // Read through its checks: anything unexpected in storage gives an empty grid.
      this.grid = loadCustomGrid();
      this.shared = false;
    }
  }

  create(): void {
    fadeInScene(this);
    this.brush = null;
    this.leaving = false;
    this.sharing = false;
    this.panel = null;
    this.confirmOpen = false;
    this.confirmMenu = null;
    this.readyAt = 0;
    this.readyFrame = -1;
    this.alive = true;
    this.button = 0;
    this.hoverButton = -1;
    this.buttons = [];
    this.cursor.reset();
    this.cursor.setSize(COLS, MAX_ROWS + 1);
    this.cursor.moveTo(0, 0);

    this.heading = neonText(this, WIDTH / 2, 40, this.shared ? 'SHARED LEVEL' : 'LEVEL EDITOR', 20, COLORS.cyan);
    this.drawCells();
    this.focus = this.add.graphics().setDepth(5);
    if (!reducedMotion()) this.tweens.add({ targets: this.focus, alpha: 0.45, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.status = this.add.text(WIDTH / 2, 340, '', { fontFamily: PIXEL_FONT, fontSize: '12px', color: HUD_COLOR }).setOrigin(0.5);
    this.buildButtons();

    this.add
      .text(
        WIDTH / 2,
        HEIGHT - 70,
        `Paint: click, tap or drag    Cursor: ${helpKeys(['left', 'right', 'up', 'down'], 'arrows')} / stick\n` +
          `Change a brick: ${helpKeys('action', 'space')} / A    Erase: ${helpKeys('alt', 'shift')} / B\n` +
          'Each press adds a hit, up to 3, then removes the brick',
        { fontFamily: 'system-ui, sans-serif', fontSize: '15px', color: MUTED_COLOR, align: 'center', lineSpacing: 6 },
      )
      .setOrigin(0.5);

    this.controls = new ArcadeControls(this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.alive = false;
      this.panel?.close();
    });
    this.bindPointer();
    this.redraw();
  }

  // ---------------------------------------------------------------- drawing

  private buildButtons(): void {
    for (const b of this.buttons) b.destroy();
    const actions = [
      { label: 'PLAY', col: this.shared ? 0 : 1, run: () => this.play() },
      { label: 'SHARE', col: this.shared ? 2 : 3, run: () => void this.share() },
      ...(this.shared ? [{ label: 'SAVE', col: 4, run: () => this.save() }] : []),
      { label: 'CLEAR', col: this.shared ? 7 : 6, run: () => this.clearAll() },
      { label: 'MENU', col: this.shared ? 9 : 8, run: () => this.leave(SCENE.menu) },
    ];
    const spacing = actions.length > 4 ? 150 : 180;
    this.buttonCols = actions.map((a) => a.col);
    this.button = Math.min(this.button, actions.length - 1);
    this.hoverButton = -1;
    this.buttons = actions.map(({ label, run }, i) => {
      const text = neonText(this, WIDTH / 2 + (i - (actions.length - 1) / 2) * spacing, BUTTON_Y, label, 16, COLORS.white);
      text.setInteractive({ useHandCursor: true });
      text.on('pointerover', () => this.setHoverButton(i));
      text.on('pointerout', () => this.setHoverButton(-1));
      text.on('pointerdown', () => {
        if (this.leaving || this.sharing || this.confirmOpen) return;
        this.cursor.hide();
        run();
        this.drawFocus();
      });
      text.setData('run', run);
      return text;
    });
  }

  /** The cell outlines, and a hidden brick and hit count for every cell. */
  private drawCells(): void {
    const outline = this.add.graphics();
    outline.lineStyle(1, COLORS.purple, 0.35);
    this.bricks = [];
    this.labels = [];
    for (let r = 0; r < MAX_ROWS; r++) {
      const bricks: Phaser.GameObjects.Image[] = [];
      const labels: Phaser.GameObjects.Text[] = [];
      for (let c = 0; c < COLS; c++) {
        const { x, y } = brickCenter(c, r);
        outline.strokeRect(x - BRICK_W / 2, y - BRICK_H / 2, BRICK_W, BRICK_H);
        bricks.push(this.add.image(x, y, 'brick').setVisible(false));
        labels.push(this.add.text(x, y + 2, '', { fontFamily: PIXEL_FONT, fontSize: '10px', color: '#05050d' }).setOrigin(0.5).setDepth(1).setVisible(false));
      }
      this.bricks.push(bricks);
      this.labels.push(labels);
    }
  }

  /** Shows one cell as the game will: the row's color, or white for a brick of 3 hits, with its hits written on it. */
  private drawCell(col: number, row: number): void {
    const hp = this.grid[row][col];
    this.bricks[row][col]
      .setVisible(hp > 0)
      .setTint(hp >= 3 ? COLORS.white : ROW_COLORS[row % ROW_COLORS.length])
      .setAlpha(0.95);
    this.labels[row][col].setVisible(hp > 0).setText(String(hp));
  }

  private redraw(): void {
    for (let r = 0; r < MAX_ROWS; r++) for (let c = 0; c < COLS; c++) this.drawCell(c, r);
    this.showCount();
    this.drawFocus();
  }

  private showCount(): void {
    const n = brickCount(this.grid);
    const count = n === 1 ? '1 BRICK' : `${n} BRICKS`;
    this.status.setText(this.shared ? `${count}  NOT SAVED` : count).setColor(HUD_COLOR);
  }

  /** Outlines the cell or button in focus: the cursor's when it is shown, else the one under the mouse. */
  private drawFocus(): void {
    const g = this.focus.clear();
    if (this.confirmOpen) return;
    const onButtons = this.cursor.shown && this.cursor.row === BUTTON_ROW;
    const picked = onButtons ? this.button : this.hoverButton;
    this.buttons.forEach((text, i) => text.setColor(i === picked ? '#ffe45e' : HUD_COLOR).setAlpha(i === picked ? 1 : 0.7));
    if (onButtons) {
      const text = this.buttons[this.button];
      g.lineStyle(2, COLORS.yellow, 1).strokeRect(text.x - text.width / 2 - 10, text.y - text.height / 2 - 8, text.width + 20, text.height + 16);
      return;
    }
    const shown = this.cursor.shown;
    const col = shown ? this.cursor.col : this.cursor.hoverCol;
    const row = shown ? this.cursor.row : this.cursor.hoverRow;
    if (col < 0 || row < 0 || row >= MAX_ROWS) return;
    const { x, y } = brickCenter(col, row);
    g.lineStyle(shown ? 3 : 1, shown ? COLORS.yellow : COLORS.white, 1).strokeRect(x - BRICK_W / 2 - 2, y - BRICK_H / 2 - 2, BRICK_W + 4, BRICK_H + 4);
  }

  // ---------------------------------------------------------------- editing

  private noBricks(): boolean {
    if (brickCount(this.grid) > 0) return false;
    this.status.setText('ADD A BRICK FIRST').setColor('#ffe45e');
    tone({ freq: 160, duration: 0.12, type: 'sawtooth', volume: 0.05 });
    return true;
  }

  /** Sets one cell and saves the level when editing the player's own. Does nothing when the cell already holds that. */
  private setCell(col: number, row: number, hp: number): void {
    if (this.grid[row][col] === hp) return;
    this.grid[row][col] = hp;
    if (!this.shared) saveCustomGrid(this.grid);
    this.drawCell(col, row);
    this.showCount();
    tone({ freq: hp > 0 ? 330 + hp * 110 : 200, duration: 0.04, type: 'square', volume: 0.04 });
  }

  private clearAll(): void {
    if (this.leaving || this.sharing || this.confirmOpen) return;
    this.grid = emptyGrid();
    if (!this.shared) saveCustomGrid(this.grid);
    this.redraw();
    tone({ freq: 300, toFreq: 120, duration: 0.15, type: 'sawtooth', volume: 0.05 });
  }

  private play(): void {
    if (this.leaving || this.sharing || this.confirmOpen || this.noBricks()) return;
    this.leave(SCENE.game, this.shared ? { custom: true, layout: gridToLayout(this.grid) } : { custom: true });
  }

  private async share(): Promise<void> {
    if (this.leaving || this.sharing || this.confirmOpen || this.noBricks()) return;
    this.sharing = true;
    const url = window.location.origin + window.location.pathname + levelQuery(gridToCode(this.grid));
    const text = 'Neon Breakout level';
    const outcome = await shareResult(text, url);
    if (!this.alive || this.leaving) {
      this.sharing = false;
      return;
    }
    if (outcome === 'copied') {
      showToast('Copied', 'Paste the level link anywhere');
      this.status.setText('LINK COPIED').setColor(HUD_COLOR);
    }
    if (outcome === 'failed') {
      this.panel = openSharePanel(text, url, () => {
        this.panel = null;
        this.sharing = false;
        if (this.alive) this.readyAt = this.time.now + 300;
      }, 'level');
      return;
    }
    this.sharing = false;
  }

  private save(): void {
    if (this.leaving || this.sharing || this.confirmOpen || !this.shared || this.noBricks()) return;
    if (brickCount(loadCustomGrid()) > 0) this.openConfirm();
    else this.commitSave();
  }

  private openConfirm(): void {
    this.confirmOpen = true;
    this.focus.clear();
    for (const b of this.buttons) b.setVisible(false).disableInteractive();
    this.status.setText('REPLACE YOUR SAVED LEVEL?').setColor('#ffe45e');
    announce('REPLACE YOUR SAVED LEVEL?');
    if (!this.confirmMenu) {
      this.confirmMenu = new OptionMenu(this, this.controls, {
        x: WIDTH / 2,
        y: BUTTON_Y,
        spacing: 260,
        selected: 1,
        items: [
          {
            label: 'REPLACE',
            onSelect: () => {
              this.closeConfirm();
              this.commitSave();
            },
          },
          { label: 'CANCEL', onSelect: () => this.closeConfirm() },
        ],
      });
    } else {
      this.confirmMenu.setVisible(true);
      this.confirmMenu.setEnabled(true);
    }
  }

  private closeConfirm(): void {
    this.confirmOpen = false;
    this.readyFrame = this.game.loop.frame;
    this.confirmMenu?.setEnabled(false);
    this.confirmMenu?.setVisible(false);
    for (const b of this.buttons) b.setVisible(true).setInteractive({ useHandCursor: true });
    this.hoverButton = -1;
    this.showCount();
    this.drawFocus();
  }

  private commitSave(): void {
    if (!saveCustomGrid(this.grid)) {
      this.status.setText('COULD NOT SAVE').setColor('#ffe45e');
      tone({ freq: 160, duration: 0.12, type: 'sawtooth', volume: 0.05 });
      return;
    }
    this.shared = false;
    this.heading.setText('LEVEL EDITOR');
    this.button = 0;
    this.buildButtons();
    if (this.cursor.row === BUTTON_ROW) this.cursor.moveTo(this.buttonCols[this.button], BUTTON_ROW);
    this.drawFocus();
    this.status.setText('SAVED').setColor(HUD_COLOR);
    tone({ freq: 880, toFreq: 1320, duration: 0.08, type: 'triangle', volume: 0.05 });
  }

  private leave(key: string, data?: object): void {
    if (this.leaving || this.sharing || this.confirmOpen) return;
    this.leaving = true;
    tone({ freq: 880, toFreq: 1320, duration: 0.08, type: 'triangle', volume: 0.05 });
    fadeToScene(this, key, data);
  }

  // ---------------------------------------------------------------- input

  /** The cell at a point of the screen as [col, row], or null outside the grid. */
  private cellAt(x: number, y: number): [number, number] | null {
    const first = brickCenter(0, 0);
    const col = Math.floor((x - first.x + PITCH_X / 2) / PITCH_X);
    const row = Math.floor((y - first.y + PITCH_Y / 2) / PITCH_Y);
    return col >= 0 && col < COLS && row >= 0 && row < MAX_ROWS ? [col, row] : null;
  }

  private setHoverButton(index: number): void {
    if (this.confirmOpen) return;
    this.hoverButton = index;
    this.drawFocus();
  }

  private bindPointer(): void {
    // A press changes the cell under it; holding and dragging paints the same hits onto every cell crossed.
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      const at = this.cellAt(p.x, p.y);
      if (!at || this.leaving || this.sharing || this.confirmOpen) return;
      const [col, row] = at;
      this.brush = nextHp(this.grid[row][col]);
      this.setCell(col, row, this.brush);
      this.cursor.pointAt(col, row);
      this.drawFocus();
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (this.sharing || this.confirmOpen) return;
      const at = this.cellAt(p.x, p.y);
      if (at && p.isDown && this.brush !== null && !this.leaving) this.setCell(at[0], at[1], this.brush);
      // Only a mouse hovers: a finger that has lifted leaves no cell marked.
      const hover = at && !p.wasTouch ? at : null;
      if (this.cursor.hoverAt(hover ? hover[0] : -1, hover ? hover[1] : -1)) this.drawFocus();
    });
    const lift = () => (this.brush = null);
    this.input.on('pointerup', lift);
    this.input.on('pointerupoutside', lift);
    this.input.on('gameout', () => {
      if (this.cursor.hoverAt(-1, -1)) this.drawFocus();
    });
  }

  update(_time: number, deltaMs: number): void {
    if (this.leaving || this.sharing || this.time.now < this.readyAt || this.game.loop.frame === this.readyFrame) return;
    const c = this.controls;
    if (this.confirmOpen) {
      if (c.justPressed('pause') || c.justPressed('alt')) this.closeConfirm();
      return;
    }
    let fromRow = this.cursor.row;
    let fromCol = this.cursor.col;
    for (const step of this.cursor.update(deltaMs, (d) => c.justPressed(d), (d) => c.isDown(d))) {
      if (step.row === BUTTON_ROW) {
        // On the button row a step left or right goes to the next button, not the next column.
        if (fromRow !== BUTTON_ROW) this.button = this.buttonCols.reduce((best, col, i) => (Math.abs(col - step.col) < Math.abs(this.buttonCols[best] - step.col) ? i : best), 0);
        else if (step.moved) this.button = Phaser.Math.Clamp(this.button + Math.sign(step.col - fromCol), 0, this.buttonCols.length - 1);
        this.cursor.moveTo(this.buttonCols[this.button], BUTTON_ROW);
      }
      fromRow = this.cursor.row;
      fromCol = this.cursor.col;
      if (step.moved) tone({ freq: 660, duration: 0.03, type: 'square', volume: 0.03 });
      this.drawFocus();
    }

    // The first press from a hidden cursor only shows where it is.
    const action = c.justPressed('action');
    if ((action || c.justPressed('alt')) && this.cursor.press()) {
      if (this.cursor.row === BUTTON_ROW) {
        if (action) (this.buttons[this.button].getData('run') as () => void)();
      } else {
        const { col, row } = this.cursor;
        this.setCell(col, row, action ? nextHp(this.grid[row][col]) : 0);
      }
    }
    if (action || c.justPressed('alt')) this.drawFocus();

    if (c.justPressed('pause')) this.leave(SCENE.menu);
  }
}
