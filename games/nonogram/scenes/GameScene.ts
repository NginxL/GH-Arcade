import Phaser from 'phaser';
import {
  CLUE_PAD,
  CURSOR_REPEAT_DELAY_MS,
  CURSOR_REPEAT_MS,
  DAILY_DIFFICULTY,
  type Difficulty,
  DIFFICULTIES,
  type DifficultyId,
  GAME_ID,
  GUIDE_EVERY,
  SPEED_TROPHY_SECONDS,
  WIDTH,
  WIN_END_DELAY_MS,
  WIN_WAVE_MS,
} from '../config';
import { BLANK, clueStatus, clueTotal, colOf, FILLED, isSolved, rowOf } from '../clues';
import { EXTRA_CONTROLS } from '../controls';
import { generatePuzzle, type Puzzle } from '../generator';
import { clueWidth, type Layout, layoutFor, shownClues } from '../layout';
import { beginStroke, cellsBetween, lockToAxis, type Stroke, strokeResult, type Tool } from '../paint';
import { clearSavedGame, loadSavedGame, puzzleFromPicture, type SavedGame, saveGame } from '../saved';
import { formatTime, saveSolveTime, winScore } from '../scoring';
import { trophiesFor } from '../../../shared/achievements';
import { ArcadeControls } from '../../../shared/controls';
import { clockMs, frameMs } from '../../../shared/frame';
import { GridCursor } from '../../../shared/grid-cursor';
import { PauseController } from '../../../shared/pause';
import { createRng, dailyOutcome, dailyRng, type DailyRun, dailyRunFrom } from '../../../shared/rng';
import { endRun, SCENE } from '../../../shared/scenes';
import { playNotes, tone } from '../../../shared/sfx';
import { burstEmitter, dailyHudLabel, fadeInScene, hex, HUD_COLOR, hudText, NEON, PIXEL_FONT, reducedMotion, showBanner } from '../../../shared/ui';
import type { TROPHIES } from '../trophies';

const { unlock, addCounter } = trophiesFor<typeof TROPHIES>();

const LABEL_COLORS: Record<DifficultyId, number> = { easy: NEON.green, medium: NEON.yellow, hard: NEON.pink };
const TOOL_COLORS: Record<Tool, number> = { fill: NEON.cyan, mark: NEON.pink };
const GRID_FILL = 0x0a0a1e;
const CLUE_COLOR = HUD_COLOR;
const HUD_Y = 32;
/** How faint a clue goes once the player has finished it, and how bright a whole finished line stays. */
const CLUE_DONE_ALPHA = 0.28;
const LINE_DONE_ALPHA = 0.5;

/** The control a keyboard or gamepad stroke is held with. */
type StrokeKey = 'action' | 'alt' | 'mark';

export class GameScene extends Phaser.Scene {
  private diff: Difficulty = DIFFICULTIES.easy;
  /** The daily challenge being played, or null in a normal game. */
  private daily: DailyRun | null = null;
  /** The unfinished puzzle this run carries on from (CONTINUE on the menu), or null for a new one. */
  private resumed: SavedGame | null = null;
  private puzzle!: Puzzle;
  private size = 5;
  /** What the player has put down: BLANK, FILLED or MARKED per cell, row by row. */
  private cells: number[] = [];
  private filled = 0;
  /** How many cells the clues fill in total. */
  private total = 0;
  private L!: Layout;

  /** The cursor shows once a key or gamepad moves it, and hides again on a click or tap. */
  private readonly cursor = new GridCursor({ delayMs: CURSOR_REPEAT_DELAY_MS, rateMs: CURSOR_REPEAT_MS });

  /** What a tap, a left drag and Action paint. */
  private tool: Tool = 'fill';
  /** The stroke being painted with a held key or button, carried along as the cursor moves. */
  private keyStroke: (Stroke & { key: StrokeKey }) | null = null;
  /** The stroke being dragged with a pointer: where it started, where it has reached, and its axis. */
  private drag: { id: number; stroke: Stroke; c0: number; r0: number; c: number; r: number; axis: 'h' | 'v' | null } | null = null;

  /** The timer starts with the player's first move. */
  private started = false;
  private elapsedMs = 0;
  private shownSecond = -1;
  private finished = false;

  private tiles: Phaser.GameObjects.Image[] = [];
  private rowClues: Phaser.GameObjects.Image[][] = [];
  private colClues: Phaser.GameObjects.Image[][] = [];
  private lines!: Phaser.GameObjects.Graphics;
  private focusGfx!: Phaser.GameObjects.Graphics;
  private cursorGfx!: Phaser.GameObjects.Graphics;
  private burst!: Phaser.GameObjects.Particles.ParticleEmitter;
  private timeText!: Phaser.GameObjects.Text;
  private cellsText!: Phaser.GameObjects.Text;
  private toolButton!: Phaser.GameObjects.Rectangle;
  private toolLabel!: Phaser.GameObjects.Text;
  private controls!: ArcadeControls<keyof typeof EXTRA_CONTROLS>;
  private pause!: PauseController;

  constructor() {
    super(SCENE.game);
  }

  init(data: { difficulty?: DifficultyId; daily?: boolean; resume?: boolean } = {}): void {
    this.resumed = data.resume ? loadSavedGame() : null;
    if (this.resumed) {
      // A saved daily puzzle is always today's (see gameFromSaved), whatever day the page address names.
      const { day, difficulty } = this.resumed;
      this.daily = day === null ? null : { day, past: false, rng: (part) => dailyRng(GAME_ID, day, part) };
      this.diff = DIFFICULTIES[difficulty];
    } else {
      // Daily challenge: one seeded puzzle for everyone today.
      this.daily = dailyRunFrom(data, GAME_ID);
      const id = this.daily ? DAILY_DIFFICULTY : data.difficulty && data.difficulty in DIFFICULTIES ? data.difficulty : 'easy';
      this.diff = DIFFICULTIES[id];
    }
    this.size = this.diff.size;
    this.cells = [];
    this.filled = 0;
    this.total = 0;
    this.cursor.reset();
    this.tool = 'fill';
    this.keyStroke = null;
    this.drag = null;
    this.started = false;
    this.elapsedMs = 0;
    this.shownSecond = -1;
    this.finished = false;
    this.tiles = [];
    this.rowClues = [];
    this.colClues = [];
  }

  create(): void {
    fadeInScene(this);
    const n = this.size;
    if (this.resumed && !this.daily) {
      this.puzzle = puzzleFromPicture(this.resumed.picture, n);
    } else {
      const next = this.daily ? this.daily.rng('puzzle').next : createRng(Math.floor(Math.random() * 0x100000000)).next;
      this.puzzle = generatePuzzle(this.diff, next);
      // A saved daily puzzle must be the puzzle everyone has today, or it is not carried on.
      if (this.resumed && !this.resumed.picture.every((cell, i) => cell === this.puzzle.picture[i])) this.resumed = null;
    }
    const saved = this.resumed;
    if (saved) {
      this.cells = [...saved.cells];
      this.filled = this.cells.filter((cell) => cell === FILLED).length;
      this.elapsedMs = saved.elapsedMs;
      this.started = true;
    } else {
      this.cells = new Array<number>(n * n).fill(BLANK);
      // A new puzzle: the unfinished one, if any, has been given up for it.
      clearSavedGame();
    }
    this.total = clueTotal(this.puzzle.clues.rows);
    this.L = layoutFor(n, this.puzzle.clues);
    this.cursor.setSize(n, n);
    this.cursor.moveTo(Math.floor(n / 2), Math.floor(n / 2));

    this.drawBoard();
    // Every tile is an Image of a texture drawn once; painting a cell only swaps its texture.
    const { cell: s, ox, oy } = this.L;
    this.fillKey();
    this.markKey();
    for (let i = 0; i < n * n; i++) {
      const x = ox + (i % n) * s + s / 2;
      const y = oy + Math.floor(i / n) * s + s / 2;
      this.tiles.push(this.add.image(x, y, this.fillKey()).setDepth(1).setVisible(false));
    }
    this.buildClues();
    this.focusGfx = this.add.graphics().setDepth(-2);
    this.cursorGfx = this.add.graphics().setDepth(5);
    if (!reducedMotion()) this.tweens.add({ targets: this.cursorGfx, alpha: 0.45, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.burst = burstEmitter(this, 320, 800);
    this.buildHud();

    this.controls = new ArcadeControls(this, EXTRA_CONTROLS);
    this.pause = new PauseController(this, this.controls, {
      canPause: () => !this.finished,
      // Pausing (the page being hidden pauses too) is the last moment to write down the time played.
      onChange: (paused) => {
        if (paused) this.saveProgress();
      },
      // Stated here because a run carried on from a save was started with `resume`, and RESTART means a new puzzle.
      restartData: this.daily ? { daily: true } : { difficulty: this.diff.id },
    });
    this.bindPointer();

    if (saved) for (let i = 0; i < n * n; i++) this.showCell(i, false);
    for (let i = 0; i < n; i++) {
      this.refreshRow(i);
      this.refreshCol(i);
    }
    this.updateHud();
  }

  // ---------------------------------------------------------------- setup

  /** The parts of the board that never change: backdrop, clue bands, grid lines and frame. */
  private drawBoard(): void {
    const n = this.size;
    const { cell: s, ox, oy, x, y, leftW, topH } = this.L;
    const w = n * s;
    const bg = this.add.graphics().setDepth(-3);
    bg.fillStyle(GRID_FILL, 1).fillRect(ox, oy, w, w);
    // Every other line of clues sits on a faint band, so a clue is easy to follow to its line.
    for (let i = 0; i < n; i += 2) {
      bg.fillStyle(NEON.purple, 0.09).fillRect(x, oy + i * s, leftW, s);
      bg.fillStyle(NEON.purple, 0.09).fillRect(ox + i * s, y, s, topH);
    }

    this.lines = this.add.graphics().setDepth(-1);
    const g = this.lines;
    g.lineStyle(1, NEON.purple, 0.4);
    for (let i = 1; i < n; i++) {
      if (n > GUIDE_EVERY && i % GUIDE_EVERY === 0) continue;
      g.lineBetween(ox + i * s, oy, ox + i * s, oy + w);
      g.lineBetween(ox, oy + i * s, ox + w, oy + i * s);
    }
    // Heavier guide lines every five cells, carried out through the clues.
    if (n > GUIDE_EVERY) {
      g.lineStyle(2, NEON.cyan, 0.75);
      for (let i = GUIDE_EVERY; i < n; i += GUIDE_EVERY) {
        g.lineBetween(ox + i * s, y, ox + i * s, oy + w);
        g.lineBetween(x, oy + i * s, ox + w, oy + i * s);
      }
    }
    g.lineStyle(8, NEON.cyan, 0.08).strokeRect(ox - 3, oy - 3, w + 6, w + 6);
    g.lineStyle(2, NEON.cyan, 0.9).strokeRect(ox - 1, oy - 1, w + 2, w + 2);
  }

  /** One Image per clue number, of a texture shared by every clue showing that number. */
  private buildClues(): void {
    const n = this.size;
    const { cell: s, ox, oy, slot, font } = this.L;
    const { rows, cols } = this.puzzle.clues;
    for (let r = 0; r < n; r++) {
      const shown = shownClues(rows[r]);
      const images: Phaser.GameObjects.Image[] = [];
      // Laid out from the grid outwards, so the last clue sits beside the grid.
      let right = ox - CLUE_PAD;
      for (let i = shown.length - 1; i >= 0; i--) {
        const width = clueWidth(shown[i], slot, font);
        images[i] = this.add.image(right - width / 2, oy + r * s + s / 2, this.clueKey(shown[i], false));
        this.clueKey(shown[i], true);
        right -= width;
      }
      this.rowClues.push(images);
    }
    for (let c = 0; c < n; c++) {
      const shown = shownClues(cols[c]);
      const images: Phaser.GameObjects.Image[] = [];
      let bottom = oy - CLUE_PAD;
      for (let i = shown.length - 1; i >= 0; i--) {
        images[i] = this.add.image(ox + c * s + s / 2, bottom - slot / 2, this.clueKey(shown[i], false));
        this.clueKey(shown[i], true);
        bottom -= slot;
      }
      this.colClues.push(images);
    }
  }

  private buildHud(): void {
    if (this.daily) dailyHudLabel(this, 20, 10, GAME_ID, this.daily, { depth: 10 });
    else
      hudText(this, 20, HUD_Y, `${this.diff.label} ${this.size}x${this.size}`, 14)
        .setOrigin(0, 0.5)
        .setColor(hex(LABEL_COLORS[this.diff.id]))
        .setDepth(10);
    this.timeText = hudText(this, WIDTH / 2 - 60, HUD_Y, '').setOrigin(0.5).setDepth(10);
    this.cellsText = hudText(this, WIDTH / 2 + 120, HUD_Y, '', 12).setOrigin(0.5).setDepth(10);

    // The tool is what a tap, a drag or Action paints: the way to mark an X on a touch screen.
    const x = WIDTH - 90;
    this.toolButton = this.add
      .rectangle(x, HUD_Y, 150, 34, NEON.cyan, 0.15)
      .setStrokeStyle(2, NEON.cyan, 0.8)
      .setDepth(10)
      .setInteractive({ useHandCursor: true });
    this.toolLabel = this.add.text(x, HUD_Y, '', { fontFamily: PIXEL_FONT, fontSize: '10px', color: HUD_COLOR }).setOrigin(0.5).setDepth(11);
    this.toolButton.on('pointerdown', () => {
      if (!this.pause.isPaused && !this.finished) this.toggleTool();
    });
    this.refreshToolButton();
  }

  private bindPointer(): void {
    this.input.mouse?.disableContextMenu();
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.pause.isPaused || this.finished || this.drag) return;
      const at = this.cellAt(p.x, p.y);
      if (!at) return;
      const [c, r] = at;
      this.cursor.pointAt(c, r);
      this.keyStroke = null;
      // The right mouse button marks an X whatever the tool is.
      const stroke = beginStroke(this.cells[r * this.size + c], p.rightButtonDown() ? 'mark' : this.tool);
      this.drag = { id: p.id, stroke, c0: c, r0: r, c, r, axis: null };
      this.paint(c, r, stroke, true);
      this.drawFocus();
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (this.drag && p.id === this.drag.id) {
        if (this.pause.isPaused || this.finished) this.drag = null;
        else this.dragTo(p.x, p.y);
      }
      const at = p.wasTouch || this.finished ? null : this.cellAt(p.x, p.y);
      if (this.cursor.hoverAt(at ? at[0] : -1, at ? at[1] : -1)) this.drawFocus();
    });
    const release = (p: Phaser.Input.Pointer) => {
      if (!this.drag || p.id !== this.drag.id) return;
      this.drag = null;
      this.drawFocus();
    };
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);
  }

  /** The cell under a point as [col, row], or null outside the grid. */
  private cellAt(x: number, y: number): [number, number] | null {
    const c = Math.floor((x - this.L.ox) / this.L.cell);
    const r = Math.floor((y - this.L.oy) / this.L.cell);
    return c >= 0 && c < this.size && r >= 0 && r < this.size ? [c, r] : null;
  }

  // ---------------------------------------------------------------- moves

  /**
   * Writes the unfinished puzzle down, so it can be carried on after the page closes. Called when a
   * cell changes and when the game pauses, never per frame. A puzzle the player has not touched, a
   * solved one, and a replay of an earlier day's daily are not kept.
   */
  private saveProgress(): void {
    if (!this.started || this.finished || this.daily?.past) return;
    saveGame({ difficulty: this.diff.id, day: this.daily?.day ?? null, elapsedMs: this.elapsedMs, picture: this.puzzle.picture, cells: this.cells });
  }

  /** Carries a pointer stroke on to the cell under the pointer, along the row or column it set off on. */
  private dragTo(x: number, y: number): void {
    const d = this.drag;
    if (!d) return;
    const last = this.size - 1;
    const pc = Phaser.Math.Clamp(Math.floor((x - this.L.ox) / this.L.cell), 0, last);
    const pr = Phaser.Math.Clamp(Math.floor((y - this.L.oy) / this.L.cell), 0, last);
    const to = lockToAxis(d.c0, d.r0, pc, pr, d.axis);
    d.axis = to.axis;
    if (to.c === d.c && to.r === d.r) return;
    for (const [c, r] of cellsBetween(d.c, d.r, to.c, to.r)) {
      this.paint(c, r, d.stroke, false);
      if (this.finished) return;
    }
    d.c = to.c;
    d.r = to.r;
    this.drawFocus();
  }

  /** Applies a stroke to one cell and, if that changed it, updates everything that shows it. */
  private paint(c: number, r: number, stroke: Stroke, first: boolean): void {
    const n = this.size;
    const index = r * n + c;
    const before = this.cells[index];
    const after = strokeResult(before, stroke, first);
    if (after === before) return;
    this.started = true;
    this.cells[index] = after;
    if (before === FILLED) this.filled--;
    if (after === FILLED) this.filled++;
    this.showCell(index, true);
    if (after === FILLED) tone({ freq: 740, toFreq: 980, duration: 0.045, type: 'triangle', volume: 0.045 });
    else if (after === BLANK) tone({ freq: 360, toFreq: 250, duration: 0.045, type: 'triangle', volume: 0.035 });
    else tone({ freq: 480, duration: 0.03, type: 'square', volume: 0.018 });
    this.refreshRow(r);
    this.refreshCol(c);
    this.updateHud();
    // Only a change to the filled cells can finish the puzzle, and only at the right count.
    if ((before === FILLED || after === FILLED) && this.filled === this.total && isSolved(this.cells, n, this.puzzle.clues)) this.win();
    else this.saveProgress();
  }

  private toggleTool(): void {
    this.tool = this.tool === 'fill' ? 'mark' : 'fill';
    tone({ freq: this.tool === 'mark' ? 660 : 440, duration: 0.06, type: 'triangle', volume: 0.05 });
    this.refreshToolButton();
  }

  // ---------------------------------------------------------------- loop

  update(_time: number, deltaMs: number): void {
    if (this.pause.isPaused) return;
    if (this.finished) return;
    const dt = frameMs(deltaMs);
    if (this.started) {
      // The score clock keeps real time on a slow frame (see clockMs).
      this.elapsedMs += clockMs(deltaMs);
      if (Math.floor(this.elapsedMs / 1000) !== this.shownSecond) this.updateHud();
    }
    this.handleKeys(dt);
  }

  private handleKeys(dt: number): void {
    const c = this.controls;
    // A stroke lasts as long as its key or button is held.
    if (this.keyStroke && !c.isDown(this.keyStroke.key)) this.keyStroke = null;
    for (const step of this.cursor.update(dt, (d) => c.justPressed(d), (d) => c.isDown(d))) {
      // A held stroke is carried along with the cursor, and may finish the puzzle.
      if (step.moved && this.keyStroke) this.paint(step.col, step.row, this.keyStroke, false);
      else if (step.moved) tone({ freq: 1400, duration: 0.02, type: 'sine', volume: 0.02 });
      if (this.finished) return;
      this.drawFocus();
    }
    if (c.justPressed('tool')) this.toggleTool();
    const key: StrokeKey | null = c.justPressed('action') ? 'action' : c.justPressed('alt') ? 'alt' : c.justPressed('mark') ? 'mark' : null;
    if (!key) return;
    // The first press from a hidden cursor only shows where it is.
    if (!this.cursor.press()) {
      this.drawFocus();
      return;
    }
    const stroke = beginStroke(this.cells[this.cursor.index], key === 'action' ? this.tool : 'mark');
    this.keyStroke = { ...stroke, key };
    this.drag = null;
    this.paint(this.cursor.col, this.cursor.row, stroke, true);
  }

  // ---------------------------------------------------------------- ending

  private win(): void {
    this.finished = true;
    clearSavedGame();
    this.drag = null;
    this.keyStroke = null;
    this.cursor.clearHover();
    this.cursor.hide();
    this.drawFocus();
    const seconds = Math.floor(this.elapsedMs / 1000);
    const id = this.diff.id;
    // Daily puzzles have their own results; the best times are for the sizes picked on the menu.
    const isBest = !this.daily && saveSolveTime(id, seconds);
    unlock('nonogram.solve');
    if (id === 'hard') unlock('nonogram.hard');
    if (id === 'medium' && seconds <= SPEED_TROPHY_SECONDS) unlock('nonogram.speed');
    addCounter('nonogram.solved');
    this.updateHud();
    this.showPicture();

    const { y, ox, oy, cell: s, topH } = this.L;
    const w = this.size * s;
    // The banner sits over the column clues, so fade them out of its way.
    for (const col of this.colClues) for (const clue of col) clue.setAlpha(0.12);
    showBanner(this, isBest ? 'NEW BEST TIME!' : 'SOLVED!', NEON.green, Math.max(HUD_Y + 50, y + topH / 2));
    playNotes(this, [523, 659, 784, 1047, 1319], { stepMs: 95, duration: 0.18, type: 'triangle', volume: 0.08 });
    if (!reducedMotion()) {
      for (let i = 0; i < 6; i++) {
        this.time.delayedCall(200 + i * 130, () => {
          this.burst.setParticleTint(i % 2 ? NEON.cyan : NEON.green);
          this.burst.explode(14, Phaser.Math.Between(ox, ox + w), Phaser.Math.Between(oy, oy + w));
        });
      }
    }
    const detail = isBest ? `NEW BEST TIME ${formatTime(seconds)} ON ${this.diff.label}` : `${this.diff.label} SOLVED IN ${formatTime(seconds)}`;
    endRun(this, { gameId: GAME_ID, score: winScore(this.diff, seconds), detail, ...dailyOutcome(this.daily) }, WIN_END_DELAY_MS);
  }

  /** The finished picture on its own: the X marks go, the grid fades back, and the cells light up in a wave from the middle. */
  private showPicture(): void {
    const n = this.size;
    const { cell: s, ox, oy } = this.L;
    const still = reducedMotion();
    const mid = (n - 1) / 2;
    const winKey = this.winKey();
    const glowKey = this.glowKey();
    for (let i = 0; i < n * n; i++) {
      const tile = this.tiles[i];
      this.tweens.killTweensOf(tile);
      tile.setScale(1);
      if (this.cells[i] !== FILLED) {
        tile.setVisible(false);
        continue;
      }
      const c = i % n;
      const r = Math.floor(i / n);
      const glow = this.add.image(ox + c * s + s / 2, oy + r * s + s / 2, glowKey).setDepth(0);
      if (still) {
        tile.setTexture(winKey);
        continue;
      }
      const delay = Math.hypot(c - mid, r - mid) * WIN_WAVE_MS;
      glow.setAlpha(0);
      this.tweens.add({ targets: glow, alpha: 1, duration: 320, delay });
      this.time.delayedCall(delay, () => tile.setTexture(winKey));
      this.tweens.add({ targets: tile, scale: 1.22, duration: 130, delay, yoyo: true, ease: 'Sine.easeOut' });
    }
    if (still) this.lines.setAlpha(0.4);
    else this.tweens.add({ targets: this.lines, alpha: 0.4, duration: 500 });
  }

  // ---------------------------------------------------------------- render

  private updateHud(): void {
    this.shownSecond = Math.floor(this.elapsedMs / 1000);
    this.timeText.setText(`TIME ${formatTime(this.shownSecond)}`);
    this.cellsText.setText(`CELLS ${this.filled}/${this.total}`).setColor(this.filled > this.total ? hex(NEON.pink) : HUD_COLOR);
  }

  private refreshToolButton(): void {
    const color = TOOL_COLORS[this.tool];
    this.toolButton.setFillStyle(color, 0.18).setStrokeStyle(2, color, 0.85);
    this.toolLabel.setText(this.tool === 'fill' ? 'TOOL: FILL' : 'TOOL: MARK X');
  }

  /** Shows one cell as it now is, with a small pop when the player just painted it. */
  private showCell(index: number, pop: boolean): void {
    const tile = this.tiles[index];
    const value = this.cells[index];
    this.tweens.killTweensOf(tile);
    tile.setScale(1);
    if (value === BLANK) {
      tile.setVisible(false);
      return;
    }
    tile.setTexture(value === FILLED ? this.fillKey() : this.markKey()).setVisible(true);
    if (pop && !reducedMotion()) {
      tile.setScale(0.6);
      this.tweens.add({ targets: tile, scale: 1, duration: 110, ease: 'Back.easeOut' });
    }
  }

  private refreshRow(r: number): void {
    this.showClues(this.rowClues[r], rowOf(this.cells, this.size, r), this.puzzle.clues.rows[r]);
  }

  private refreshCol(c: number): void {
    this.showClues(this.colClues[c], colOf(this.cells, this.size, c), this.puzzle.clues.cols[c]);
  }

  /** Dims the clues the player has finished, and turns a whole line's clues green once its runs match them. */
  private showClues(images: Phaser.GameObjects.Image[], line: number[], clues: readonly number[]): void {
    const status = clueStatus(line, clues);
    const shown = shownClues(clues);
    images.forEach((image, i) => {
      // A line with no clues shows a lone 0, which is done while the line stays empty.
      const done = status.complete || status.done[i] === true;
      image.setTexture(this.clueKey(shown[i], status.complete)).setAlpha(status.complete ? LINE_DONE_ALPHA : done ? CLUE_DONE_ALPHA : 1);
    });
  }

  /** The row and column of the cell in focus (under the cursor, the drag or the mouse), and the cursor itself. */
  private drawFocus(): void {
    const g = this.focusGfx.clear();
    const cur = this.cursorGfx.clear();
    if (this.finished) return;
    const n = this.size;
    const { cell: s, ox, oy, x, y, leftW, topH } = this.L;
    let c = -1;
    let r = -1;
    if (this.cursor.shown) [c, r] = [this.cursor.col, this.cursor.row];
    else if (this.drag) [c, r] = [this.drag.c, this.drag.r];
    else if (this.cursor.hoverCol >= 0) [c, r] = [this.cursor.hoverCol, this.cursor.hoverRow];
    if (c < 0) return;
    g.fillStyle(NEON.yellow, 0.1).fillRect(x, oy + r * s, leftW + n * s, s);
    g.fillStyle(NEON.yellow, 0.1).fillRect(ox + c * s, y, s, topH + n * s);
    const cx = ox + c * s;
    const cy = oy + r * s;
    const radius = Math.max(3, s * 0.14);
    if (this.cursor.shown) {
      cur.lineStyle(6, NEON.yellow, 0.2).strokeRoundedRect(cx + 1, cy + 1, s - 2, s - 2, radius);
      cur.lineStyle(2, NEON.yellow, 1).strokeRoundedRect(cx + 1, cy + 1, s - 2, s - 2, radius);
    } else {
      cur.lineStyle(1, NEON.white, 0.7).strokeRoundedRect(cx + 1, cy + 1, s - 2, s - 2, radius);
    }
  }

  // ---------------------------------------------------------------- textures

  /**
   * The texture for a clue number at this board's digit size, drawn once and shared by every clue
   * that shows it: white while it is open, green for a line whose runs match its clues.
   */
  private clueKey(n: number, complete: boolean): string {
    const size = this.L.font;
    const key = `nonogram-clue-${size}-${n}-${complete ? 'done' : 'open'}`;
    if (this.textures.exists(key)) return key;
    const color = complete ? hex(NEON.green) : CLUE_COLOR;
    const text = this.make.text({ text: String(n), style: { fontFamily: PIXEL_FONT, fontSize: `${size}px`, color } }, false);
    const tex = this.textures.createCanvas(key, text.canvas.width, text.canvas.height);
    tex?.context.drawImage(text.canvas, 0, 0);
    tex?.refresh();
    text.destroy();
    return key;
  }

  /** A square tile texture of the cell size, drawn once per size by `draw`. */
  private tileTexture(name: string, size: number, draw: (g: Phaser.GameObjects.Graphics) => void): string {
    const key = `nonogram-${name}-${this.L.cell}`;
    if (this.textures.exists(key)) return key;
    const g = this.make.graphics({}, false);
    draw(g);
    g.generateTexture(key, size, size);
    g.destroy();
    return key;
  }

  private fillKey(): string {
    const s = this.L.cell;
    return this.tileTexture('fill', s, (g) => this.drawBlock(g, s, NEON.cyan));
  }

  private winKey(): string {
    const s = this.L.cell;
    return this.tileTexture('win', s, (g) => this.drawBlock(g, s, NEON.green));
  }

  /** A filled cell: a solid block with a lighter top edge. */
  private drawBlock(g: Phaser.GameObjects.Graphics, s: number, color: number): void {
    const inset = s >= 30 ? 3 : 2;
    const radius = Math.max(2, s * 0.14);
    g.fillStyle(color, 1).fillRoundedRect(inset, inset, s - 2 * inset, s - 2 * inset, radius);
    g.fillStyle(NEON.white, 0.28).fillRoundedRect(inset + 2, inset + 2, s - 2 * inset - 4, Math.max(2, s * 0.16), Math.max(1, radius / 2));
  }

  /** An X for a cell known to be empty. */
  private markKey(): string {
    const s = this.L.cell;
    return this.tileTexture('mark', s, (g) => {
      const k = s * 0.3;
      g.lineStyle(Math.max(2, Math.round(s * 0.09)), NEON.pink, 0.9);
      g.lineBetween(k, k, s - k, s - k);
      g.lineBetween(k, s - k, s - k, k);
    });
  }

  /** A soft halo a little larger than a cell, laid under each filled cell of the finished picture. */
  private glowKey(): string {
    const s = this.L.cell;
    const pad = Math.max(4, Math.round(s * 0.3));
    return this.tileTexture('glow', s + 2 * pad, (g) => {
      const rings = 5;
      for (let i = 0; i < rings; i++) {
        const inset = (pad * i) / rings;
        const side = s + 2 * pad - 2 * inset;
        g.fillStyle(NEON.green, 0.07).fillRoundedRect(inset, inset, side, side, Math.max(3, pad - inset + s * 0.14));
      }
    });
  }
}
