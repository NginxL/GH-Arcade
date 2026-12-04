import Phaser from 'phaser';
import { type Cell, createBoard, drop, indexOf, landingRow, other, outcome, type Player, type Win } from '../board';
import {
  BOARD_H,
  BOARD_PAD,
  BOARD_W,
  BOARD_X,
  BOARD_Y,
  BOUNCE_MS,
  BOUNCE_PX,
  CELL,
  COLS,
  type CpuLevel,
  CPU_AIM_MS,
  CPU_THINK_MS,
  CURSOR_REPEAT_DELAY_MS,
  CURSOR_REPEAT_MS,
  DISC_R,
  DROP_BASE_MS,
  DROP_ROW_MS,
  GAME_END_MS,
  GAME_ID,
  GHOST_Y,
  HEIGHT,
  HOLE_R,
  MATCH_WINS,
  PANEL_X,
  ROWS,
  STREAK_KEY,
  TURN_GAP_MS,
  WIDTH,
} from '../config';
import { type MovePlan, planMove } from '../cpu';
import { drawPoints, earnsTrophies, firstMover, matchWinner, readBestRun, runDetail, winPoints } from '../scoring';
import type { TROPHIES } from '../trophies';
import { trophiesFor } from '../../../shared/achievements';
import { ArcadeControls } from '../../../shared/controls';
import { frameMs } from '../../../shared/frame';
import { HoldRepeat } from '../../../shared/hold-repeat';
import { PauseController } from '../../../shared/pause';
import { createRng, type Rng } from '../../../shared/rng';
import { endRun, SCENE, showMatchResult } from '../../../shared/scenes';
import { noise, playNotes, tone } from '../../../shared/sfx';
import { bakeTexture } from '../../../shared/stamps';
import { loadJSON, saveJSON } from '../../../shared/storage';
import { drawGrid, fadeInScene, floatText, hex, HUD_LABEL_STYLE, hudText, impact, NEON, PIXEL_FONT, reducedMotion, showBanner } from '../../../shared/ui';
import { cpuLabel, parseCpuLevel, type VersusData, versusRestartData } from '../../../shared/versus';

const { addCounter, reach, unlock } = trophiesFor<typeof TROPHIES>();

/**
 * turn: a human is choosing a column. cpu: the CPU is thinking, then hovering over its column.
 * drop: a disc is falling. between: a finished board is on show before the next game. over: the
 * run or match has ended.
 */
type Phase = 'turn' | 'cpu' | 'drop' | 'between' | 'over';

type Side = 'left' | 'right';

/** Extra room around the baked board texture for the soft glow of its frame. */
const BOARD_MARGIN = 10;
const DISC_TEX_SIZE = DISC_R * 2 + 4;
/** Draw order, back to front. */
const DEPTH = { back: 1, column: 1.5, landing: 1.8, disc: 2, front: 3, ghost: 4, line: 5, hud: 20 } as const;

const cellX = (col: number): number => BOARD_X + col * CELL + CELL / 2;
const cellY = (row: number): number => BOARD_Y + row * CELL + CELL / 2;

/**
 * Four in a row on a 7 by 6 board. Against the CPU it is a run: games go on, the two sides taking
 * turns to move first, until the CPU wins one. Two players on one device play to MATCH_WINS games.
 */
export class GameScene extends Phaser.Scene {
  private versus = false;
  private cpuLevel: CpuLevel = 'normal';
  private rng!: Rng;
  private board: Cell[] = [];
  private phase: Phase = 'between';
  private turn: Player = 1;
  /** The number of the game being played in this run or match, from 0. */
  private gameIndex = 0;
  /** Discs each side has dropped in the current game. */
  private moves: [number, number] = [0, 0];
  /** Games won by each side: the match tally for two players, the run's wins (and the one loss) against the CPU. */
  private wins: [number, number] = [0, 0];
  private score = 0;
  private bestRun = 0;
  /** The column the next disc hovers over. */
  private cursor = 3;
  /** True once the CPU has picked its column and its disc hovers there. */
  private cpuAimed = false;
  /** The CPU's move while it is being worked out, a piece a frame. */
  private plan: MovePlan | null = null;
  private winLines: Win | null = null;

  private readonly repeat = new HoldRepeat<Side>(['left', 'right'], { delayMs: CURSOR_REPEAT_DELAY_MS, rateMs: CURSOR_REPEAT_MS });
  private controls: ArcadeControls[] = [];
  private pause!: PauseController;
  private discs = new Map<number, Phaser.GameObjects.Image>();
  private ghost!: Phaser.GameObjects.Image;
  private landing!: Phaser.GameObjects.Image;
  private column!: Phaser.GameObjects.Rectangle;
  private lineGfx!: Phaser.GameObjects.Graphics;
  private icons: Phaser.GameObjects.Image[] = [];
  private turnText!: Phaser.GameObjects.Text;
  private turnColor = -1;
  private subText!: Phaser.GameObjects.Text;
  private leftValue!: Phaser.GameObjects.Text;
  private rightValue!: Phaser.GameObjects.Text;

  constructor() {
    super(SCENE.game);
  }

  init(data: VersusData = {}): void {
    this.versus = data.players === 2;
    this.cpuLevel = parseCpuLevel(data.cpu);
    this.rng = createRng(Math.floor(Math.random() * 0xffffffff));
    this.board = createBoard();
    this.phase = 'between';
    this.turn = 1;
    this.gameIndex = 0;
    this.moves = [0, 0];
    this.wins = [0, 0];
    this.score = 0;
    this.bestRun = readBestRun(loadJSON<unknown>(STREAK_KEY, null));
    this.cursor = Math.floor(COLS / 2);
    this.cpuAimed = false;
    this.plan = null;
    this.winLines = null;
    this.repeat.reset();
    // The scene's objects were destroyed with the last run; only the references are left to drop.
    this.discs = new Map();
    this.icons = [];
    this.turnColor = -1;
  }

  create(): void {
    fadeInScene(this);
    drawGrid(this, WIDTH, HEIGHT);
    this.buildBoard();

    this.controls = this.versus
      ? [new ArcadeControls(this, undefined, { player: 1 }), new ArcadeControls(this, undefined, { player: 2 })]
      : [new ArcadeControls(this)];
    this.buildHud();
    this.pause = new PauseController(this, this.controls, {
      canPause: () => this.phase !== 'over',
      restartData: versusRestartData(this.versus, this.cpuLevel),
    });
    this.bindPointer();
    this.startGame();
  }

  // ---------------------------------------------------------------- setup

  private colorOf(player: Player): number {
    return player === 1 ? NEON.pink : NEON.yellow;
  }

  private nameOf(player: Player): string {
    if (this.versus) return `P${player}`;
    return player === 1 ? 'YOU' : cpuLabel(this.cpuLevel);
  }

  /**
   * A disc, baked white so one texture takes either color as a tint. The two sides also carry
   * different marks, a ring for player 1 and a dot for player 2, so color is not the only cue.
   */
  private discTexture(player: Player): string {
    return bakeTexture(this, `four-disc-${player}`, DISC_TEX_SIZE, DISC_TEX_SIZE, (g) => {
      const c = DISC_TEX_SIZE / 2;
      g.fillStyle(0xffffff, 1).fillCircle(c, c, DISC_R);
      g.lineStyle(3, 0x000000, 0.25).strokeCircle(c, c, DISC_R - 2);
      if (player === 1) g.lineStyle(5, 0x000000, 0.5).strokeCircle(c, c, DISC_R * 0.5);
      else g.fillStyle(0x000000, 0.5).fillCircle(c, c, DISC_R * 0.36);
    });
  }

  /** The board in two layers, baked once: a dim panel behind the discs and the glowing frame and hole rings in front. */
  private buildBoard(): void {
    const m = BOARD_MARGIN + BOARD_PAD;
    const w = BOARD_W + m * 2;
    const h = BOARD_H + m * 2;
    const holeX = (col: number) => m + col * CELL + CELL / 2;
    const holeY = (row: number) => m + row * CELL + CELL / 2;
    const eachHole = (fn: (x: number, y: number) => void) => {
      for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) fn(holeX(col), holeY(row));
    };
    const frame = (g: Phaser.GameObjects.Graphics) => g.strokeRoundedRect(BOARD_MARGIN, BOARD_MARGIN, w - BOARD_MARGIN * 2, h - BOARD_MARGIN * 2, 18);

    const back = bakeTexture(this, 'four-board-back', w, h, (g) => {
      g.fillStyle(NEON.blue, 0.16).fillRoundedRect(BOARD_MARGIN, BOARD_MARGIN, w - BOARD_MARGIN * 2, h - BOARD_MARGIN * 2, 18);
      g.fillStyle(NEON.bg, 0.9);
      eachHole((x, y) => g.fillCircle(x, y, HOLE_R));
    });
    const front = bakeTexture(this, 'four-board-front', w, h, (g) => {
      // Wide faint strokes under thin bright ones stand in for a glow, on every renderer.
      g.lineStyle(12, NEON.blue, 0.14);
      frame(g);
      g.lineStyle(7, NEON.blue, 0.2);
      frame(g);
      g.lineStyle(3, NEON.blue, 1);
      frame(g);
      g.lineStyle(7, NEON.purple, 0.16);
      eachHole((x, y) => g.strokeCircle(x, y, HOLE_R));
      g.lineStyle(2, NEON.purple, 0.95);
      eachHole((x, y) => g.strokeCircle(x, y, HOLE_R));
    });
    const cx = BOARD_X + BOARD_W / 2;
    const cy = BOARD_Y + BOARD_H / 2;
    this.add.image(cx, cy, back).setDepth(DEPTH.back);
    this.add.image(cx, cy, front).setDepth(DEPTH.front);

    this.column = this.add.rectangle(cellX(this.cursor), cy, CELL - 6, BOARD_H, NEON.white, 0.07).setDepth(DEPTH.column).setVisible(false);
    this.landing = this.add.image(0, 0, this.discTexture(1)).setAlpha(0.22).setDepth(DEPTH.landing).setVisible(false);
    this.ghost = this.add.image(0, GHOST_Y, this.discTexture(2)).setAlpha(0.6).setDepth(DEPTH.ghost).setVisible(false);
    this.lineGfx = this.add.graphics().setDepth(DEPTH.line);
  }

  private buildHud(): void {
    const label = (x: number, y: number, text: string, originX: number, color?: number) =>
      this.add
        .text(x, y, text, { ...HUD_LABEL_STYLE, ...(color !== undefined && { color: hex(color) }) })
        .setOrigin(originX, 0)
        .setDepth(DEPTH.hud);

    label(20, 12, this.versus ? 'P1 WINS' : 'SCORE', 0, this.versus ? this.colorOf(1) : undefined);
    this.leftValue = hudText(this, 20, 30, '0').setDepth(DEPTH.hud);
    label(WIDTH - 20, 12, this.versus ? 'P2 WINS' : 'WINS', 1, this.versus ? this.colorOf(2) : undefined);
    this.rightValue = hudText(this, WIDTH - 20, 30, '0').setOrigin(1, 0).setDepth(DEPTH.hud);

    this.turnText = this.add
      .text(WIDTH / 2, 14, '', { fontFamily: PIXEL_FONT, fontSize: '14px', color: hex(NEON.white) })
      .setOrigin(0.5, 0)
      .setDepth(DEPTH.hud);
    this.subText = label(WIDTH / 2, 40, '', 0.5);

    // A name and a disc beside the board for each side; the disc of the side to move is lit.
    for (const player of [1, 2] as const) {
      const x = player === 1 ? PANEL_X : WIDTH - PANEL_X;
      label(x, BOARD_Y + 40, this.nameOf(player), 0.5, this.colorOf(player));
      this.icons.push(
        this.add
          .image(x, BOARD_Y + 96, this.discTexture(player))
          .setTint(this.colorOf(player))
          .setDepth(DEPTH.hud),
      );
    }
    if (this.versus) label(PANEL_X, HEIGHT - 70, `FIRST TO ${MATCH_WINS}`, 0.5);
    else if (this.bestRun > 0) label(PANEL_X, HEIGHT - 70, `BEST RUN ${this.bestRun}`, 0.5);
  }

  /** The column under a point, or -1 off the board. The strip above the board, where the next disc hovers, counts too. */
  private columnAt(x: number, y: number): number {
    if (x < BOARD_X || x >= BOARD_X + BOARD_W) return -1;
    if (y < GHOST_Y - DISC_R - 8 || y > BOARD_Y + BOARD_H + BOARD_PAD) return -1;
    return Math.min(COLS - 1, Math.floor((x - BOARD_X) / CELL));
  }

  /** A mouse moves the hovering disc; a click or a tap drops it in that column. */
  private bindPointer(): void {
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (this.pause.isPaused || this.phase !== 'turn' || p.wasTouch) return;
      const col = this.columnAt(p.x, p.y);
      if (col < 0 || col === this.cursor) return;
      this.cursor = col;
      this.refreshGhost();
    });
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.pause.isPaused || this.phase !== 'turn') return;
      const col = this.columnAt(p.x, p.y);
      if (col < 0) return;
      this.cursor = col;
      this.refreshGhost();
      this.dropDisc(col);
    });
  }

  // ---------------------------------------------------------------- flow

  private isCpu(player: Player): boolean {
    return !this.versus && player === 2;
  }

  private startGame(): void {
    for (const disc of this.discs.values()) {
      this.tweens.killTweensOf(disc);
      disc.destroy();
    }
    this.discs.clear();
    this.winLines = null;
    this.lineGfx.clear();
    this.board = createBoard();
    this.moves = [0, 0];
    this.turn = firstMover(this.gameIndex);
    this.cursor = Math.floor(COLS / 2);
    this.refreshHud();
    tone({ freq: 330, toFreq: 660, duration: 0.18, type: 'triangle', volume: 0.06 });
    this.beginTurn();
  }

  private beginTurn(): void {
    if (this.phase === 'over') return;
    this.repeat.reset();
    this.cpuAimed = false;
    if (this.isCpu(this.turn)) {
      this.phase = 'cpu';
      // The search runs during the thinking pause (see update), so the pause does not grow by its length.
      this.plan = planMove(this.board, this.turn, this.cpuLevel, this.rng.next);
      this.time.delayedCall(CPU_THINK_MS, () => this.cpuMove());
    } else {
      this.phase = 'turn';
    }
    this.refreshTurn();
    this.refreshGhost();
  }

  /** The CPU picks its column, lets its disc hover there for a moment so the move can be read, then drops it. */
  private cpuMove(): void {
    if (this.phase !== 'cpu') return;
    // Whatever thinking the frames since the turn began did not get to is finished here.
    const col = (this.plan ?? planMove(this.board, this.turn, this.cpuLevel, this.rng.next)).move();
    this.plan = null;
    if (col < 0) return;
    this.cursor = col;
    this.cpuAimed = true;
    this.refreshGhost();
    tone({ freq: 520, duration: 0.04, type: 'square', volume: 0.03 });
    this.time.delayedCall(CPU_AIM_MS, () => this.dropDisc(col));
  }

  private moveCursor(step: number): void {
    const next = Phaser.Math.Clamp(this.cursor + step, 0, COLS - 1);
    if (next === this.cursor) return;
    this.cursor = next;
    tone({ freq: 440, duration: 0.03, type: 'square', volume: 0.025 });
    this.refreshGhost();
  }

  private dropDisc(col: number): void {
    if (this.phase !== 'turn' && this.phase !== 'cpu') return;
    const player = this.turn;
    const result = drop(this.board, col, player);
    if (!result) {
      this.refuse();
      return;
    }
    this.board = result.board;
    this.moves[player - 1]++;
    this.phase = 'drop';
    this.refreshGhost();

    const { row } = result;
    const y = cellY(row);
    const disc = this.add.image(cellX(col), GHOST_Y, this.discTexture(player)).setTint(this.colorOf(player)).setDepth(DEPTH.disc);
    this.discs.set(indexOf(row, col), disc);
    const landed = () => {
      tone({ freq: player === 1 ? 210 : 170, toFreq: 90, duration: 0.06, type: 'square', volume: 0.07 });
      noise(0.03, 0.05);
    };
    const done = () => this.time.delayedCall(TURN_GAP_MS, () => this.afterMove());
    if (reducedMotion()) {
      disc.setY(y);
      landed();
      done();
      return;
    }
    this.tweens.add({
      targets: disc,
      y,
      duration: DROP_BASE_MS + row * DROP_ROW_MS,
      ease: 'Quad.easeIn',
      onComplete: () => {
        landed();
        this.tweens.add({ targets: disc, y: y - BOUNCE_PX, duration: BOUNCE_MS, ease: 'Quad.easeOut', yoyo: true, onComplete: done });
      },
    });
  }

  /** A full column takes no disc: a low buzz, and the hovering disc shakes its head. */
  private refuse(): void {
    tone({ freq: 140, toFreq: 100, duration: 0.12, type: 'sawtooth', volume: 0.05 });
    if (reducedMotion()) return;
    const x = cellX(this.cursor);
    this.tweens.killTweensOf(this.ghost);
    this.ghost.setX(x);
    this.tweens.add({ targets: this.ghost, x: x + 5, duration: 45, yoyo: true, repeat: 2, onComplete: () => this.ghost.setX(x) });
  }

  private afterMove(): void {
    if (this.phase !== 'drop') return;
    const result = outcome(this.board);
    if (result.kind === 'open') {
      this.turn = other(this.turn);
      this.beginTurn();
      return;
    }
    this.finishGame(result.kind === 'win' ? result.win : null);
  }

  private finishGame(win: Win | null): void {
    this.phase = 'between';
    this.refreshGhost();
    if (win) {
      this.wins[win.player - 1]++;
      this.showWin(win);
    }
    if (this.versus) this.finishVersusGame(win);
    else this.finishCpuGame(win);
    this.refreshHud();
    this.refreshTurn();
  }

  private finishCpuGame(win: Win | null): void {
    if (!win) {
      const points = drawPoints(this.cpuLevel);
      this.score += points;
      this.jingle('draw');
      showBanner(this, `DRAW  +${points}`, NEON.white, GHOST_Y);
      this.nextGame();
      return;
    }
    if (win.player === 1) {
      const points = winPoints(this.cpuLevel, this.moves[0]);
      this.score += points;
      const runWins = this.wins[0];
      // Wins against the easy CPU score, but earn no trophy and do not count as a streak (TROPHY_LEVELS).
      if (earnsTrophies(this.cpuLevel)) {
        unlock('four.win');
        if (this.cpuLevel === 'hard') unlock('four.hard');
        addCounter('four.wins');
        reach('four.streak', runWins);
        if (runWins > this.bestRun) {
          this.bestRun = runWins;
          saveJSON(STREAK_KEY, { best: runWins });
        }
      }
      this.jingle('win');
      showBanner(this, 'YOU WIN!', this.colorOf(1), GHOST_Y);
      floatText(this, PANEL_X, BOARD_Y + 170, `+${points}`, NEON.green, 14);
      this.nextGame();
      return;
    }
    this.phase = 'over';
    this.jingle('loss');
    showBanner(this, `${this.nameOf(2)} WINS`, this.colorOf(2), GHOST_Y);
    impact(this, this.controls, 220, 0.006);
    endRun(this, { gameId: GAME_ID, score: this.score, detail: runDetail(this.wins[0], this.nameOf(2)) }, GAME_END_MS);
  }

  private finishVersusGame(win: Win | null): void {
    if (!win) {
      this.jingle('draw');
      showBanner(this, 'DRAW', NEON.white, GHOST_Y);
      this.nextGame();
      return;
    }
    const champion = matchWinner(this.wins);
    showBanner(this, `P${win.player} TAKES IT`, this.colorOf(win.player), GHOST_Y);
    this.jingle('win');
    if (champion === null) {
      this.nextGame();
      return;
    }
    this.phase = 'over';
    const [a, b] = this.wins;
    this.time.delayedCall(GAME_END_MS, () =>
      showMatchResult(this, this.controls, {
        gameId: GAME_ID,
        title: `PLAYER ${champion} WINS!`,
        color: this.colorOf(champion),
        tally: `${a} - ${b}`,
        rematchData: { players: 2 },
      }),
    );
  }

  private nextGame(): void {
    this.time.delayedCall(GAME_END_MS, () => {
      if (this.phase !== 'between') return;
      this.gameIndex++;
      this.startGame();
    });
  }

  /** Marks the winning discs: the rest dim, the winners pulse and a line runs through each row of four. */
  private showWin(win: Win): void {
    this.winLines = win;
    const winners = new Set(win.cells.map((c) => indexOf(c.row, c.col)));
    const pulsing: Phaser.GameObjects.Image[] = [];
    for (const [i, disc] of this.discs) {
      if (winners.has(i)) pulsing.push(disc.setDepth(DEPTH.front + 0.5));
      else disc.setAlpha(0.35);
    }
    if (!reducedMotion()) this.tweens.add({ targets: pulsing, scale: 1.14, duration: 320, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const g = this.lineGfx.clear();
    const color = this.colorOf(win.player);
    for (const line of win.lines) {
      const from = line[0];
      const to = line[line.length - 1];
      g.lineStyle(14, color, 0.3).lineBetween(cellX(from.col), cellY(from.row), cellX(to.col), cellY(to.row));
      g.lineStyle(5, NEON.white, 0.95).lineBetween(cellX(from.col), cellY(from.row), cellX(to.col), cellY(to.row));
    }
  }

  private jingle(kind: 'win' | 'loss' | 'draw'): void {
    const notes = kind === 'win' ? [523, 659, 784, 1047] : kind === 'loss' ? [392, 330, 262, 196] : [440, 392, 440];
    const type: OscillatorType = kind === 'win' ? 'triangle' : kind === 'loss' ? 'sawtooth' : 'square';
    const volume = kind === 'win' ? 0.09 : 0.06;
    playNotes(this, notes, { stepMs: 120, duration: kind === 'loss' ? 0.22 : 0.16, type, volume });
  }

  // ---------------------------------------------------------------- input

  update(_time: number, deltaMs: number): void {
    if (this.pause.isPaused) return;
    // One piece of the CPU's thinking a frame, so a long search never holds up a single frame.
    if (this.phase === 'cpu') this.plan?.step();
    if (this.phase !== 'turn') return;
    // Hot seat: whoever's turn it is can use either seat's keys or pad.
    const steps = this.repeat.update(
      frameMs(deltaMs),
      (dir) => this.controls.some((c) => c.justPressed(dir)),
      (dir) => this.controls.some((c) => c.isDown(dir)),
    );
    for (const dir of steps) this.moveCursor(dir === 'left' ? -1 : 1);
    if (this.controls.some((c) => c.justPressed('action') || c.justPressed('down'))) this.dropDisc(this.cursor);
  }

  // ---------------------------------------------------------------- display

  /** The disc waiting above the board, the lit column under it and the mark where it would land. */
  private refreshGhost(): void {
    const shown = this.phase === 'turn' || (this.phase === 'cpu' && this.cpuAimed);
    this.ghost.setVisible(shown);
    this.column.setVisible(shown);
    if (!shown) {
      this.landing.setVisible(false);
      return;
    }
    const color = this.colorOf(this.turn);
    const texture = this.discTexture(this.turn);
    const x = cellX(this.cursor);
    this.tweens.killTweensOf(this.ghost);
    this.ghost.setTexture(texture).setTint(color).setPosition(x, GHOST_Y);
    this.column.setX(x);
    const row = landingRow(this.board, this.cursor);
    this.landing.setVisible(row >= 0);
    if (row >= 0) this.landing.setTexture(texture).setTint(color).setPosition(x, cellY(row));
  }

  private refreshTurn(): void {
    let text: string;
    let color: number = this.colorOf(this.turn);
    if (this.phase === 'between' || this.phase === 'over') {
      text = this.winLines ? `${this.nameOf(this.winLines.player)} ${this.winLines.player === 1 && !this.versus ? 'WIN' : 'WINS'}` : 'DRAW';
      color = this.winLines ? this.colorOf(this.winLines.player) : NEON.white;
    } else if (this.isCpu(this.turn)) {
      text = `${this.nameOf(2)} IS THINKING`;
    } else {
      text = this.versus ? `P${this.turn} TO MOVE` : 'YOUR TURN';
    }
    // Restyling text redraws it, so only touch the color when it changes.
    if (color !== this.turnColor) {
      this.turnColor = color;
      this.turnText.setColor(hex(color));
    }
    this.turnText.setText(text);
    const playing = this.phase === 'turn' || this.phase === 'cpu' || this.phase === 'drop';
    this.icons.forEach((icon, i) => icon.setAlpha(!playing || this.turn === i + 1 ? 1 : 0.3));
  }

  private refreshHud(): void {
    if (this.versus) {
      this.leftValue.setText(String(this.wins[0]));
      this.rightValue.setText(String(this.wins[1]));
    } else {
      this.leftValue.setText(this.score.toLocaleString());
      this.rightValue.setText(String(this.wins[0]));
    }
    this.subText.setText(`GAME ${this.gameIndex + 1}`);
  }
}
