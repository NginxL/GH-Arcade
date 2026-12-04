import Phaser from 'phaser';
import {
  BOARD_BOTTOM,
  BOARD_SIDE,
  BOARD_TOP,
  CURSOR_REPEAT_DELAY_MS,
  CURSOR_REPEAT_MS,
  END_DELAY_MS,
  GAME_ID,
  HEIGHT,
  LOW_TIME_SECONDS,
  MAX_CELL,
  NEXT_BOARD_DELAY_MS,
  SPIN_SPEED,
  START_SECONDS,
  SWEEP_MAX_MS,
  SWEEP_STEP_MS,
  WIDTH,
  WINDING,
} from '../config';
import { plateTexture, sourceTexture, wireTexture, type WireState } from '../art';
import { type Board, generateBoard, isSolved, litTiles, moveCursor, powerDepths, type Shape, shapeOf, turnTile } from '../board';
import { boardScore, boardSize, formatClock, isTidy, timeBonus } from '../scoring';
import { getHighScore, trophiesFor } from '../../../shared/achievements';
import { ArcadeControls } from '../../../shared/controls';
import { frameMs } from '../../../shared/frame';
import { type Dir, DIR_STEP, DIRS, HoldRepeat } from '../../../shared/hold-repeat';
import { PauseController } from '../../../shared/pause';
import { dailyOutcome, type DailyRun, dailyRunFrom } from '../../../shared/rng';
import { endRun, SCENE } from '../../../shared/scenes';
import { tone } from '../../../shared/sfx';
import { burstEmitter, dailyHudLabel, drawGrid, floatText, hex, HUD_LABEL_STYLE, hudText, impact, NEON, PIXEL_FONT, reducedMotion, showBanner } from '../../../shared/ui';
import type { TROPHIES } from '../trophies';

const { unlock, reach, addCounter } = trophiesFor<typeof TROPHIES>();

const HUD_CAPTION_Y = 16;
const HUD_VALUE_Y = 40;
const HUD_COLOR = '#e8e8ff';
/** The middle of each HUD column. */
const HUD_X = { board: 240, score: 350, time: 470, turns: 570, button: 705 };

/** Where a run is: turning tiles, watching a solved board light up, or out of time. */
type Phase = 'play' | 'sweep' | 'over';

/**
 * Neon Circuit: turn the wire tiles until power from the source reaches every one. Solved boards
 * add time to the clock and a bigger board comes up; the run ends when the clock runs out.
 */
export class GameScene extends Phaser.Scene {
  /** The daily challenge being played, or null in a normal game. */
  private daily: DailyRun | null = null;
  private board!: Board;
  /** Which board of the run this is, counting from 0. */
  private boardNo = 0;
  private lit: boolean[] = [];
  /** Tiles the solved sweep has already reached. */
  private done: boolean[] = [];
  private shapes: Shape[] = [];

  /** Tile size and the board's top-left corner, in pixels. */
  private cell = 0;
  private ox = 0;
  private oy = 0;

  private cursor = 0;
  /** The cursor shows once a key or gamepad moves it, and hides again on a click or tap. */
  private cursorShown = false;
  private hover = -1;
  private readonly repeat = new HoldRepeat(DIRS, { delayMs: CURSOR_REPEAT_DELAY_MS, rateMs: CURSOR_REPEAT_MS });
  /** The way a click or tap turns a tile; the HUD button flips it. */
  private tapDir: 1 | -1 = 1;

  private phase: Phase = 'play';
  /** The clock starts with the player's first turn. */
  private started = false;
  private timeLeft = START_SECONDS;
  private shownSecond = -1;
  private boardMs = 0;
  private turns = 0;
  private score = 0;
  private solved = 0;

  /** Scene time in ms that stops while paused; the sweep is timed by it. */
  private clock = 0;
  /** Each tile's resting angle, and how far it still is from it while it swings round, in degrees. */
  private baseAngle: number[] = [];
  private spin: number[] = [];
  private spinning: number[] = [];
  /** The solved sweep: tiles in the order power reaches them, and when each lights up on `clock`. */
  private sweep: { index: number; at: number }[] = [];
  private sweepHead = 0;

  private plates: Phaser.GameObjects.Image[] = [];
  private wires: Phaser.GameObjects.Image[] = [];
  private badge: Phaser.GameObjects.Image | null = null;
  private frame: Phaser.GameObjects.Graphics | null = null;
  private cursorGfx!: Phaser.GameObjects.Graphics;
  private burst!: Phaser.GameObjects.Particles.ParticleEmitter;
  private boardText!: Phaser.GameObjects.Text;
  private scoreText!: Phaser.GameObjects.Text;
  private timeText!: Phaser.GameObjects.Text;
  private turnsText!: Phaser.GameObjects.Text;
  private dirButton!: Phaser.GameObjects.Rectangle;
  private dirLabel!: Phaser.GameObjects.Text;
  private controls!: ArcadeControls;
  private pause!: PauseController;

  constructor() {
    super(SCENE.game);
  }

  init(data: { daily?: boolean } = {}): void {
    // Daily challenge: the same run of boards for everyone today.
    this.daily = dailyRunFrom(data, GAME_ID);
    this.boardNo = 0;
    this.lit = [];
    this.done = [];
    this.shapes = [];
    this.cursor = 0;
    this.cursorShown = false;
    this.hover = -1;
    this.repeat.reset();
    this.tapDir = 1;
    this.phase = 'play';
    this.started = false;
    this.timeLeft = START_SECONDS;
    this.shownSecond = -1;
    this.boardMs = 0;
    this.turns = 0;
    this.score = 0;
    this.solved = 0;
    this.clock = 0;
    this.baseAngle = [];
    this.spin = [];
    this.spinning = [];
    this.sweep = [];
    this.sweepHead = 0;
    // The last run's objects went with its scene; only the lists are left to clear.
    this.plates = [];
    this.wires = [];
    this.badge = null;
    this.frame = null;
  }

  create(): void {
    this.cameras.main.fadeIn(250, 5, 5, 13);
    drawGrid(this, WIDTH, HEIGHT);
    this.cursorGfx = this.add.graphics().setDepth(5);
    if (!reducedMotion()) this.tweens.add({ targets: this.cursorGfx, alpha: 0.45, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.burst = burstEmitter(this, 320, 800);
    this.buildHud();

    this.controls = new ArcadeControls(this);
    this.pause = new PauseController(this, this.controls, { canPause: () => this.phase !== 'over' });
    this.bindPointer();
    this.loadBoard(0);
  }

  // ---------------------------------------------------------------- setup

  private buildHud(): void {
    if (this.daily) {
      dailyHudLabel(this, 20, 12, GAME_ID, this.daily, { depth: 10 });
    } else {
      const best = getHighScore(GAME_ID);
      if (best > 0) {
        this.add.text(20, HUD_CAPTION_Y, 'BEST', HUD_LABEL_STYLE).setOrigin(0, 0.5).setDepth(10);
        hudText(this, 20, HUD_VALUE_Y, best.toLocaleString(), 14).setOrigin(0, 0.5).setColor(hex(NEON.yellow)).setDepth(10);
      }
    }
    const column = (x: number, caption: string): Phaser.GameObjects.Text => {
      this.add.text(x, HUD_CAPTION_Y, caption, HUD_LABEL_STYLE).setOrigin(0.5).setDepth(10);
      return hudText(this, x, HUD_VALUE_Y, '', 14).setOrigin(0.5).setDepth(10);
    };
    this.boardText = column(HUD_X.board, 'BOARD');
    this.scoreText = column(HUD_X.score, 'SCORE');
    this.timeText = column(HUD_X.time, 'TIME');
    this.turnsText = column(HUD_X.turns, 'TURNS');

    // Flips the way a click or tap turns a tile: the touch alternative to right-click and the Alt key.
    const y = (HUD_CAPTION_Y + HUD_VALUE_Y) / 2;
    this.dirButton = this.add
      .rectangle(HUD_X.button, y, 150, 36, NEON.cyan, 0.08)
      .setStrokeStyle(2, NEON.cyan, 0.6)
      .setDepth(10)
      .setInteractive({ useHandCursor: true });
    this.dirLabel = this.add.text(HUD_X.button, y, '', { fontFamily: PIXEL_FONT, fontSize: '10px', color: HUD_COLOR }).setOrigin(0.5).setDepth(11);
    this.dirButton.on('pointerdown', () => {
      if (this.pause.isPaused || this.phase === 'over') return;
      this.tapDir = this.tapDir === 1 ? -1 : 1;
      tone({ freq: this.tapDir === 1 ? 660 : 440, duration: 0.06, type: 'triangle', volume: 0.05 });
      this.refreshDirButton();
    });
    this.refreshDirButton();
  }

  private refreshDirButton(): void {
    const back = this.tapDir === -1;
    this.dirButton.setFillStyle(NEON.cyan, back ? 0.35 : 0.08);
    this.dirLabel.setText(back ? 'TURN: LEFT' : 'TURN: RIGHT');
  }

  private bindPointer(): void {
    this.input.mouse?.disableContextMenu();
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.pause.isPaused || this.phase !== 'play') return;
      const index = this.cellAt(p.x, p.y);
      if (index < 0) return;
      this.cursor = index;
      this.setCursorShown(false);
      // The right button turns the other way from a plain click.
      this.turn(index, p.rightButtonDown() ? (this.tapDir === 1 ? -1 : 1) : this.tapDir);
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const hover = p.wasTouch || this.phase !== 'play' ? -1 : this.cellAt(p.x, p.y);
      if (hover !== this.hover) {
        this.hover = hover;
        this.drawCursor();
      }
    });
  }

  private cellAt(x: number, y: number): number {
    if (!this.cell) return -1;
    const c = Math.floor((x - this.ox) / this.cell);
    const r = Math.floor((y - this.oy) / this.cell);
    return c >= 0 && c < this.board.cols && r >= 0 && r < this.board.rows ? r * this.board.cols + c : -1;
  }

  private centre(index: number): [number, number] {
    const c = index % this.board.cols;
    const r = Math.floor(index / this.board.cols);
    return [this.ox + c * this.cell + this.cell / 2, this.oy + r * this.cell + this.cell / 2];
  }

  /** Clears the board on screen and puts up board number `n` of the run. */
  private loadBoard(n: number): void {
    if (this.wires.length) this.tweens.killTweensOf(this.wires);
    for (const o of this.plates) o.destroy();
    for (const o of this.wires) o.destroy();
    this.badge?.destroy();
    this.frame?.destroy();

    this.boardNo = n;
    const { cols, rows } = boardSize(n);
    // Each daily board has its own seeded sequence, so every player gets the same boards in order.
    const next = this.daily ? this.daily.rng(`board:${n}`).next : Math.random;
    this.board = generateBoard(cols, rows, next, WINDING);
    const size = cols * rows;
    this.cell = Math.floor(Math.min(MAX_CELL, (WIDTH - 2 * BOARD_SIDE) / cols, (BOARD_BOTTOM - BOARD_TOP) / rows));
    this.ox = Math.floor((WIDTH - cols * this.cell) / 2);
    this.oy = BOARD_TOP + Math.floor((BOARD_BOTTOM - BOARD_TOP - rows * this.cell) / 2);

    this.lit = litTiles(this.board);
    this.done = new Array<boolean>(size).fill(false);
    this.spin = new Array<number>(size).fill(0);
    this.spinning = [];
    this.sweep = [];
    this.sweepHead = 0;
    this.shapes = [];
    this.baseAngle = [];
    this.plates = [];
    this.wires = [];

    const s = this.cell;
    const w = cols * s;
    const h = rows * s;
    this.frame = this.add.graphics().setDepth(-1);
    this.frame.lineStyle(8, NEON.purple, 0.08).strokeRoundedRect(this.ox - 8, this.oy - 8, w + 16, h + 16, 10);
    this.frame.lineStyle(2, NEON.purple, 0.7).strokeRoundedRect(this.ox - 5, this.oy - 5, w + 10, h + 10, 8);

    const plate = plateTexture(this, s);
    for (let i = 0; i < size; i++) {
      const [x, y] = this.centre(i);
      const { shape, turns } = shapeOf(this.board.masks[i]);
      this.shapes.push(shape);
      this.baseAngle.push(turns * 90);
      this.plates.push(this.add.image(x, y, plate).setDepth(-0.5));
      this.wires.push(this.add.image(x, y, wireTexture(this, s, shape, this.stateOf(i))).setAngle(turns * 90).setDepth(1));
    }
    const [sx, sy] = this.centre(this.board.source);
    this.badge = this.add.image(sx, sy, sourceTexture(this, s)).setDepth(3);

    if (n > 0 && !reducedMotion()) {
      for (const wire of this.wires) wire.setAlpha(0);
      this.tweens.add({ targets: this.wires, alpha: 1, duration: 260 });
    }

    this.cursor = this.board.source;
    this.hover = -1;
    this.turns = 0;
    this.boardMs = 0;
    this.phase = 'play';
    this.updateHud();
    this.drawCursor();
  }

  private stateOf(index: number): WireState {
    return this.done[index] ? 'done' : this.lit[index] ? 'on' : 'off';
  }

  private refreshTile(index: number): void {
    this.wires[index].setTexture(wireTexture(this, this.cell, this.shapes[index], this.stateOf(index)));
  }

  // ---------------------------------------------------------------- moves

  /** Turns a tile a quarter turn: clockwise for `dir` 1, counter-clockwise for -1. */
  private turn(index: number, dir: 1 | -1): void {
    if (this.phase !== 'play') return;
    this.started = true;
    turnTile(this.board, index, dir);
    this.turns++;

    this.baseAngle[index] = shapeOf(this.board.masks[index]).turns * 90;
    if (!reducedMotion()) {
      // The tile starts from where it was and swings round to its new position.
      if (this.spin[index] === 0) this.spinning.push(index);
      this.spin[index] -= 90 * dir;
      if (this.spin[index] === 0) this.spinning = this.spinning.filter((i) => i !== index);
    }
    this.wires[index].setAngle(this.baseAngle[index] + this.spin[index]);

    const before = this.lit;
    this.lit = litTiles(this.board);
    let was = 0;
    let now = 0;
    for (let i = 0; i < this.lit.length; i++) {
      if (before[i]) was++;
      if (this.lit[i]) now++;
      if (before[i] !== this.lit[i]) this.refreshTile(i);
    }
    tone({ freq: dir === 1 ? 440 : 560, toFreq: dir === 1 ? 560 : 440, duration: 0.05, type: 'triangle', volume: 0.05 });
    // Power reaching more tiles rings higher the closer the board is to fully lit.
    if (now > was) tone({ freq: 520 + 700 * (now / this.lit.length), duration: 0.09, type: 'sine', volume: 0.05 });
    else if (now < was) tone({ freq: 200, toFreq: 150, duration: 0.08, type: 'sine', volume: 0.04 });

    this.updateHud();
    if (isSolved(this.board)) this.solve();
  }

  private solve(): void {
    this.phase = 'sweep';
    this.solved++;
    this.hover = -1;
    this.drawCursor();
    const { board } = this;
    const tiles = board.masks.length;
    const gained = boardScore({ tiles, seconds: this.boardMs / 1000, turns: this.turns, par: board.par });
    this.score += gained;
    const next = boardSize(this.boardNo + 1);
    const seconds = timeBonus(next.cols * next.rows);
    this.timeLeft += seconds;

    unlock('circuit.first');
    reach('circuit.run', this.solved);
    if (isTidy(this.turns, board.par)) unlock('circuit.tidy');
    addCounter('circuit.tiles', tiles);

    // The board turns green outward from the source, one ring of tiles after another.
    const depths = powerDepths(board);
    const deepest = Math.max(...depths);
    const step = reducedMotion() ? 0 : Math.min(SWEEP_STEP_MS, SWEEP_MAX_MS / (deepest + 1));
    this.sweep = depths.map((depth, index) => ({ index, at: this.clock + depth * step })).sort((a, b) => a.at - b.at);
    this.sweepHead = 0;
    const sweepMs = deepest * step;
    this.runSweep();

    showBanner(this, `BOARD ${this.boardNo + 1} SOLVED`, NEON.green, HEIGHT / 2);
    floatText(this, HUD_X.score, HUD_VALUE_Y + 34, `+${gained}`, NEON.yellow);
    floatText(this, HUD_X.time, HUD_VALUE_Y + 34, `+${seconds}s`, NEON.green);
    tone({ freq: 260, toFreq: 1040, duration: Math.max(0.2, sweepMs / 1000), type: 'sine', volume: 0.05 });
    [523, 659, 784, 1047].forEach((f, i) => this.time.delayedCall(i * 90, () => tone({ freq: f, duration: 0.16, type: 'triangle', volume: 0.07 })));
    if (!reducedMotion()) {
      const [x, y] = this.centre(board.source);
      this.burst.setParticleTint(NEON.yellow);
      this.burst.explode(24, x, y);
    }
    this.updateHud();
    this.time.delayedCall(sweepMs + NEXT_BOARD_DELAY_MS, () => {
      if (this.phase === 'sweep') this.loadBoard(this.boardNo + 1);
    });
  }

  /** Lights every tile of the solved sweep whose moment has come. */
  private runSweep(): void {
    while (this.sweepHead < this.sweep.length && this.sweep[this.sweepHead].at <= this.clock) {
      const { index } = this.sweep[this.sweepHead++];
      this.done[index] = true;
      this.refreshTile(index);
      if (reducedMotion()) continue;
      const wire = this.wires[index].setScale(1.25);
      this.tweens.add({ targets: wire, scale: 1, duration: 200, ease: 'Back.easeOut' });
    }
  }

  private timeUp(): void {
    this.phase = 'over';
    this.timeLeft = 0;
    this.hover = -1;
    this.setCursorShown(false);
    this.updateHud();
    showBanner(this, 'TIME UP', NEON.pink, HEIGHT / 2);
    tone({ freq: 330, toFreq: 60, duration: 0.6, type: 'sawtooth', volume: 0.07 });
    impact(this, this.controls, 220, 0.006);
    const detail = `${this.solved} BOARD${this.solved === 1 ? '' : 'S'} SOLVED`;
    endRun(this, { gameId: GAME_ID, score: this.score, detail, ...dailyOutcome(this.daily) }, END_DELAY_MS);
  }

  // ---------------------------------------------------------------- loop

  update(_time: number, deltaMs: number): void {
    if (this.pause.isPaused) return;
    const dt = frameMs(deltaMs);
    this.clock += dt;
    if (this.phase === 'play') this.handleKeys(dt);
    // A turn just above may have solved the board, which stops the clock until the next one is up.
    if (this.phase === 'play' && this.started) {
      this.boardMs += dt;
      this.timeLeft -= dt / 1000;
      if (this.timeLeft <= 0) {
        this.timeUp();
      } else if (Math.ceil(this.timeLeft) !== this.shownSecond) {
        this.updateHud();
        if (this.shownSecond <= LOW_TIME_SECONDS) tone({ freq: this.shownSecond <= 3 ? 990 : 780, duration: 0.07, type: 'square', volume: 0.04 });
      }
    }
    if (this.phase === 'sweep') this.runSweep();
    this.swingTiles(dt);
  }

  private handleKeys(dt: number): void {
    const c = this.controls;
    for (const dir of this.repeat.update(dt, (d) => c.justPressed(d), (d) => c.isDown(d))) this.stepCursor(dir);
    const right = c.justPressed('action');
    const left = c.justPressed('alt');
    if (!right && !left) return;
    // The first press from a hidden cursor only shows where it is.
    if (!this.cursorShown) {
      this.setCursorShown(true);
      return;
    }
    this.turn(this.cursor, right ? 1 : -1);
  }

  private stepCursor(dir: Dir): void {
    if (!this.cursorShown) {
      this.setCursorShown(true);
      return;
    }
    const [dc, dr] = DIR_STEP[dir];
    const next = moveCursor(this.board, this.cursor, dc, dr);
    if (next === this.cursor) return;
    this.cursor = next;
    tone({ freq: 1400, duration: 0.02, type: 'sine', volume: 0.02 });
    this.drawCursor();
  }

  private setCursorShown(shown: boolean): void {
    this.cursorShown = shown;
    this.drawCursor();
  }

  /** Moves every tile that was just turned a little further round to its resting angle. */
  private swingTiles(dt: number): void {
    if (!this.spinning.length) return;
    const step = (SPIN_SPEED * dt) / 1000;
    let settled = false;
    for (const index of this.spinning) {
      const left = this.spin[index];
      this.spin[index] = Math.abs(left) <= step ? 0 : left - Math.sign(left) * step;
      if (this.spin[index] === 0) settled = true;
      this.wires[index].setAngle(this.baseAngle[index] + this.spin[index]);
    }
    if (settled) this.spinning = this.spinning.filter((i) => this.spin[i] !== 0);
  }

  // ---------------------------------------------------------------- render

  private updateHud(): void {
    this.shownSecond = Math.ceil(this.timeLeft);
    this.boardText.setText(String(this.boardNo + 1));
    this.scoreText.setText(this.score.toLocaleString());
    this.timeText.setText(formatClock(this.timeLeft)).setColor(this.timeLeft <= LOW_TIME_SECONDS ? hex(NEON.pink) : HUD_COLOR);
    this.turnsText.setText(String(this.turns));
  }

  private drawCursor(): void {
    const g = this.cursorGfx.clear();
    if (this.phase !== 'play') return;
    const s = this.cell;
    const outline = (index: number, color: number, width: number, alpha: number) => {
      const x = this.ox + (index % this.board.cols) * s;
      const y = this.oy + Math.floor(index / this.board.cols) * s;
      g.lineStyle(width, color, alpha).strokeRoundedRect(x + 1, y + 1, s - 2, s - 2, Math.max(3, s * 0.14));
    };
    if (this.cursorShown) {
      outline(this.cursor, NEON.yellow, 6, 0.2);
      outline(this.cursor, NEON.yellow, 2, 1);
    } else if (this.hover >= 0) {
      outline(this.hover, NEON.pink, 1, 0.7);
    }
  }
}
