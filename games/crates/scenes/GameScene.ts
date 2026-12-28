import Phaser from 'phaser';
import { BOARD, GAME_ID, HEIGHT, HINT_LIMIT, HINT_MAX_MS, HINT_MAX_NODES, HINT_SHOW_MS, HINT_SLICE_MS, MAKE_SLICE_MS, MAX_CELL, REPEAT_DELAY_MS, SOLVED_MS, STEP_MS, WIDTH } from '../config';
import { EXTRA_CONTROLS } from '../controls';
import { type CustomBests, customId, loadCustomBests, readCustom, recordCustomSolve, saveCustomBests } from '../custom';
import { type DailyLevel, dailyScore, readyDaily, startDaily } from '../daily';
import { LEVELS } from '../levels';
import { loadProgress, parCount, type Progress, recordSolve, saveProgress, solvedCount, totalScore } from '../progress';
import { DIRS, type Dir, type Level, liveCells, type MoveResult, parseLevel, Puzzle, type State, VEC } from '../rules';
import { beginSearch, type Hint, hintFrom, hintFromPath, type SearchRun } from '../solver';
import type { TROPHIES } from '../trophies';
import { trophiesFor } from '../../../shared/achievements';
import { ArcadeControls } from '../../../shared/controls';
import { markRunStart } from '../../../shared/frame';
import { HoldRepeat } from '../../../shared/hold-repeat';
import { ownControls, ownHelp } from '../../../shared/own-controls';
import { PauseController } from '../../../shared/pause';
import { dailyOutcome, type DailyRun, dailyRunFrom } from '../../../shared/rng';
import { endRun, finishRun, SCENE } from '../../../shared/scenes';
import { keyLabel } from '../../../shared/settings';
import { tone, playNotes, SUCCESS_NOTES } from '../../../shared/sfx';
import { isTouchDevice, onSwipe, VirtualButton } from '../../../shared/touch';
import { burstEmitter, dailyHudLabel, drawGrid, fadeToScene, hex, HUD_LABEL_STYLE, HUD_STYLE, NEON, reducedMotion, showBanner, fadeInScene, fadeOutScene } from '../../../shared/ui';
import { SELECT_SCENE } from './SelectScene';

const { unlock, reach } = trophiesFor<typeof TROPHIES>();

type Extra = keyof typeof EXTRA_CONTROLS;
type Phase = 'making' | 'play' | 'solved';

/** Base size of the generated textures; they are scaled to the level's cell size. */
const TEX = 64;
/** Moves queued ahead of the animation, so quick taps and swipes are never lost. */
const QUEUE_MAX = 3;

/** A crate on screen: its glow and body move together, and `cell` is where it stands in the rules. */
interface CrateView {
  cell: number;
  box: Phaser.GameObjects.Container;
  body: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  /** home: on a target. stuck: on a cell it can never be pushed to a target from. */
  look: 'plain' | 'home' | 'stuck';
}

export class GameScene extends Phaser.Scene {
  private index = 0;
  /** A pasted level in play (see custom.ts), in place of level `index`: no par, score or trophies. */
  private custom: { id: string; level: Level; more: boolean } | null = null;
  private customBests: CustomBests = {};
  /** The daily challenge being played, in place of level `index`, or null. Its level is made from the date (see daily.ts). */
  private daily: DailyRun | null = null;
  private dailyLevel: DailyLevel | null = null;
  /** The day's level while it is being made, a little every frame (see workOnDaily). */
  private making: ReturnType<typeof startDaily> | null = null;
  private makingText: Phaser.GameObjects.Text | null = null;
  private level!: Level;
  private puzzle!: Puzzle;
  /** Cells a crate can still reach a target from (see liveCells). */
  private live: boolean[] = [];
  private progress: Progress = {};
  private phase: Phase = 'play';

  private cell = MAX_CELL;
  private originX = 0;
  private originY = 0;

  private robot!: Phaser.GameObjects.Image;
  private crates: CrateView[] = [];
  private burst!: Phaser.GameObjects.Particles.ParticleEmitter;
  private movesText!: Phaser.GameObjects.Text;
  private pushesText!: Phaser.GameObjects.Text;
  private bestText!: Phaser.GameObjects.Text;

  private controls!: ArcadeControls<Extra>;
  private pause!: PauseController;
  private buttons: VirtualButton[] = [];
  private queue: Array<Dir | 'undo'> = [];
  /** When the robot's current step animation ends (scene clock, ms). */
  private busyUntil = 0;
  /** Holding a direction (or undo) repeats it once the robot has finished the step before. */
  private readonly repeat = new HoldRepeat<Dir | 'undo'>([...DIRS, 'undo'], { delayMs: REPEAT_DELAY_MS, rateMs: STEP_MS });
  private readyAt = 0;

  /** A hint search in progress: it is worked on a little every frame (see think). */
  private thinking: { run: SearchRun; from: State; spentMs: number } | null = null;
  /** The moves left of the last solution a hint found, kept while the player follows it. */
  private plan: Dir[] | null = null;
  /** True once a hint has been shown on this visit to the level, which holds back the par trophy. */
  private hinted = false;
  /** Hints shown on this visit; each one costs points in the daily. */
  private hints = 0;
  private hintArrow!: Phaser.GameObjects.Graphics;
  private thinkingText!: Phaser.GameObjects.Text;

  constructor() {
    super(SCENE.game);
  }

  init(data: { level?: number; custom?: unknown; more?: unknown; daily?: boolean }): void {
    this.daily = dailyRunFrom(data, GAME_ID);
    this.index = typeof data.level === 'number' && LEVELS[data.level] ? data.level : 0;
    // Checked again here, so a level reaches the board only through readCustom whatever started the scene.
    const read = Array.isArray(data.custom) ? readCustom(data.custom.join('\n')) : null;
    this.custom = read?.ok ? { id: customId(read.rows), level: read.level, more: data.more === true } : null;
    this.dailyLevel = this.daily ? readyDaily(this.daily.day) : null;
    this.making = null;
    this.makingText = null;
    this.phase = this.daily && !this.dailyLevel ? 'making' : 'play';
    this.queue = [];
    this.repeat.reset();
    this.crates = [];
    this.buttons = [];
    this.busyUntil = 0;
    this.thinking = null;
    this.plan = null;
    this.hinted = false;
    this.hints = 0;
  }

  create(): void {
    fadeInScene(this);
    drawGrid(this, WIDTH, HEIGHT);
    if (this.daily && !this.dailyLevel) {
      this.making = startDaily(this.daily);
      this.makingText = this.add.text(WIDTH / 2, HEIGHT / 2, 'BUILDING THE DAILY LEVEL', { ...HUD_LABEL_STYLE, color: hex(NEON.yellow) }).setOrigin(0.5);
      return;
    }
    this.build();
  }

  /** Works on the day's level for a few milliseconds, and puts it up once it is done. A slow phone takes a few frames more and never stalls. */
  private workOnDaily(): void {
    const began = performance.now();
    while (this.making && !this.dailyLevel && performance.now() - began < MAKE_SLICE_MS) this.dailyLevel = this.making();
    if (!this.dailyLevel) return;
    this.making = null;
    this.makingText?.destroy();
    this.phase = 'play';
    this.build();
  }

  /** Puts the level on screen, ready to play. */
  private build(): void {
    this.makeTextures();
    this.progress = loadProgress();
    this.customBests = this.custom ? loadCustomBests() : {};
    this.level = this.dailyLevel?.level ?? this.custom?.level ?? parseLevel(LEVELS[this.index].map);
    this.puzzle = new Puzzle(this.level);
    this.live = liveCells(this.level);

    this.cell = Math.floor(Math.min(MAX_CELL, BOARD.width / this.level.width, BOARD.height / this.level.height));
    this.originX = Math.round(BOARD.x + (BOARD.width - this.cell * this.level.width) / 2);
    this.originY = Math.round(BOARD.y + (BOARD.height - this.cell * this.level.height) / 2);

    this.drawBoard();
    this.makePieces();
    this.burst = burstEmitter(this, 200, 550);
    this.makeHud();

    this.controls = new ArcadeControls<Extra>(this, ownControls(GAME_ID, EXTRA_CONTROLS));
    this.pause = new PauseController(this, this.controls, { canPause: () => this.phase === 'play' });
    if (isTouchDevice()) {
      const undo = new VirtualButton(this, 70, HEIGHT - 52, 'UNDO', NEON.cyan, 34);
      const restart = new VirtualButton(this, 160, HEIGHT - 52, 'RESET', NEON.pink, 30);
      this.controls.addVirtual('undo', () => undo.isDown);
      const hint = new VirtualButton(this, WIDTH - 70, HEIGHT - 52, 'HINT', NEON.yellow, 34);
      this.controls.addVirtual('restart', () => restart.isDown);
      this.controls.addVirtual('hint', () => hint.isDown);
      this.buttons = [undo, restart, hint];
    }
    onSwipe(this, (d) => d !== 'tap' && this.enqueue(d), {
      threshold: Math.max(20, this.cell * 0.6),
      continuous: true,
      ignore: () => this.pause.isPaused || this.onButton(this.input.activePointer),
    });
    // A button still held from the level select would otherwise count as a fresh press.
    this.readyAt = this.time.now + 250;
    this.refreshHud();
    const title = this.daily ? (this.daily.past ? 'PAST DAILY' : 'DAILY LEVEL') : this.custom ? (this.custom.more ? 'FIRST LEVEL OF THE SET' : 'CUSTOM LEVEL') : `${this.index + 1}. ${LEVELS[this.index].name.toUpperCase()}`;
    showBanner(this, title, NEON.orange, HEIGHT / 2);
  }

  // ---------------------------------------------------------------- input

  update(_time: number, deltaMs: number): void {
    if (this.phase === 'making') {
      this.workOnDaily();
      return;
    }
    // The scene clock, which the step timings below are measured on.
    const now = this.time.now;
    if (this.pause.isPaused || now < this.readyAt) return;
    if (this.phase !== 'play') return;
    this.readInput(now, deltaMs);
    this.think();
    if (now >= this.busyUntil && this.queue.length) {
      const next = this.queue.shift()!;
      if (next === 'undo') this.undo();
      else this.step(next);
    }
  }

  private readInput(now: number, deltaMs: number): void {
    const c = this.controls;
    if (c.justPressed('restart')) {
      this.restart();
      return;
    }
    if (c.justPressed('hint')) this.askHint();
    // A repeat waits for the step before it to finish, so a held key walks at the animation's pace.
    const idle = now >= this.busyUntil && this.queue.length === 0;
    for (const key of this.repeat.update(deltaMs, (k) => c.justPressed(k), (k) => c.isDown(k), idle)) this.enqueue(key);
  }

  private enqueue(key: Dir | 'undo'): void {
    if (this.phase !== 'play' || this.queue.length >= QUEUE_MAX) return;
    // Moving on while a hint is still being worked out drops it: it would be for the wrong position.
    this.stopThinking();
    this.queue.push(key);
  }

  private onButton(p: Phaser.Input.Pointer): boolean {
    return this.buttons.some((b) => b.contains(p.x, p.y));
  }

  // ---------------------------------------------------------------- moves

  private step(dir: Dir): void {
    const result = this.puzzle.move(dir);
    if (!result) {
      this.bump(dir);
      return;
    }
    this.hideHint();
    // A step along the hinted solution keeps the rest of it, so the next hint needs no search.
    if (this.plan?.[0] === dir) this.plan.shift();
    else this.plan = null;
    this.animate(result);
    this.refreshHud();
    if (this.puzzle.solved) this.solve();
  }

  private animate(result: MoveResult): void {
    const duration = STEP_MS;
    this.busyUntil = this.time.now + duration;
    this.moveRobot(result.to, duration);
    if (!result.push) {
      tone({ freq: 220, duration: 0.03, type: 'triangle', volume: 0.025 });
      return;
    }
    const crate = this.crates.find((c) => c.cell === result.push!.from)!;
    this.moveCrate(crate, result.push.to, duration);
    tone({ freq: 140, toFreq: 110, duration: 0.08, type: 'square', volume: 0.04 });
  }

  private undo(): void {
    const before = this.puzzle.state;
    const left = this.puzzle.undo();
    if (!left) {
      tone({ freq: 160, duration: 0.05, type: 'square', volume: 0.03 });
      return;
    }
    this.hideHint();
    this.plan = null;
    const duration = STEP_MS * 0.8;
    this.busyUntil = this.time.now + duration;
    const after = this.puzzle.state;
    this.moveRobot(after.player, duration);
    // At most one crate moved in the step being taken back.
    const from = before.crates.find((c) => !after.crates.includes(c));
    const to = after.crates.find((c) => !before.crates.includes(c));
    if (from !== undefined && to !== undefined) this.moveCrate(this.crates.find((c) => c.cell === from)!, to, duration);
    tone({ freq: 520, toFreq: 380, duration: 0.06, type: 'triangle', volume: 0.035 });
    this.refreshHud();
  }

  private restart(): void {
    if (this.puzzle.moves === 0) return;
    this.puzzle.restart();
    this.stopThinking();
    this.hideHint();
    this.plan = null;
    this.queue = [];
    this.repeat.reset();
    this.tweens.killTweensOf([this.robot, ...this.crates.map((c) => c.box)]);
    this.busyUntil = 0;
    this.robot.setPosition(this.cx(this.level.start.player), this.cy(this.level.start.player));
    this.level.start.crates.forEach((cell, i) => this.placeCrate(this.crates[i], cell));
    tone({ freq: 660, toFreq: 220, duration: 0.15, type: 'sawtooth', volume: 0.04 });
    this.refreshHud();
  }

  /** A blocked step: the robot leans into the wall and springs back. */
  private bump(dir: Dir): void {
    const d = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[dir];
    const x = this.cx(this.puzzle.state.player);
    const y = this.cy(this.puzzle.state.player);
    this.busyUntil = this.time.now + 90;
    this.tweens.add({ targets: this.robot, x: x + d[0] * this.cell * 0.12, y: y + d[1] * this.cell * 0.12, duration: 45, yoyo: true, onComplete: () => this.robot.setPosition(x, y) });
    tone({ freq: 90, duration: 0.05, type: 'square', volume: 0.03 });
  }

  // ---------------------------------------------------------------- hints

  /**
   * HINT: shows the next push of a shortest solution from here, or says that there is none. The
   * search can take a second or two on the big levels, so it runs a slice at a time (see think).
   */
  private askHint(): void {
    if (this.phase !== 'play' || this.thinking) return;
    this.queue = [];
    this.repeat.reset();
    const state = this.puzzle.state;
    const known = this.plan ? hintFromPath(this.level, state, this.plan) : null;
    if (known?.kind === 'push') {
      this.showHint(known);
      return;
    }
    this.thinking = { run: beginSearch(this.level, state, HINT_LIMIT, HINT_MAX_NODES), from: state, spentMs: 0 };
    this.thinkingText.setVisible(true);
    this.think();
  }

  /** Works on the hint search for a few milliseconds, and shows the hint once there is one. */
  private think(): void {
    const job = this.thinking;
    if (!job) return;
    const began = performance.now();
    const found = job.run.run(() => performance.now() - began >= HINT_SLICE_MS);
    job.spentMs += performance.now() - began;
    if (!found && job.spentMs < HINT_MAX_MS) return;
    this.stopThinking();
    this.showHint(found ? hintFrom(this.level, job.from, found) : { kind: 'unknown' });
  }

  private stopThinking(): void {
    this.thinking = null;
    this.thinkingText.setVisible(false);
  }

  private showHint(hint: Hint): void {
    if (hint.kind === 'none') {
      this.plan = null;
      tone({ freq: 140, toFreq: 70, duration: 0.22, type: 'sawtooth', volume: 0.05 });
      showBanner(this, 'NO SOLUTION FROM HERE', NEON.pink, HEIGHT / 2);
      return;
    }
    if (hint.kind !== 'push') {
      this.plan = null;
      tone({ freq: 160, duration: 0.05, type: 'square', volume: 0.03 });
      showBanner(this, 'NO HINT FOUND', NEON.purple, HEIGHT / 2);
      return;
    }
    this.plan = hint.path;
    this.hinted = true;
    this.hints++;
    this.drawHint(hint.crate, hint.dir);
    tone({ freq: 660, toFreq: 990, duration: 0.09, type: 'triangle', volume: 0.05 });
  }

  /** An arrow on the crate to push, pointing the way it should go. It blinks, then fades by itself. */
  private drawHint(crate: number, dir: Dir): void {
    const g = this.hintArrow;
    this.tweens.killTweensOf(g);
    const s = this.cell;
    const { x: dx, y: dy } = VEC[dir];
    // The arrow runs from the middle of the crate to the middle of the cell it is pushed onto.
    const tipX = dx * s * 0.95;
    const tipY = dy * s * 0.95;
    const baseX = dx * s * 0.55;
    const baseY = dy * s * 0.55;
    const half = s * 0.24;
    g.clear().setPosition(this.cx(crate), this.cy(crate)).setAlpha(1).setVisible(true);
    g.lineStyle(Math.max(8, s * 0.26), 0x05050d, 0.85).lineBetween(-dx * s * 0.2, -dy * s * 0.2, baseX, baseY);
    g.lineStyle(Math.max(4, s * 0.12), NEON.yellow, 1).lineBetween(-dx * s * 0.2, -dy * s * 0.2, baseX, baseY);
    g.fillStyle(NEON.yellow, 1).fillTriangle(tipX, tipY, baseX - dy * half, baseY + dx * half, baseX + dy * half, baseY - dx * half);
    g.lineStyle(2, 0x05050d, 0.85).strokeTriangle(tipX, tipY, baseX - dy * half, baseY + dx * half, baseX + dy * half, baseY - dx * half);
    if (reducedMotion()) {
      this.tweens.add({ targets: g, alpha: 1, duration: HINT_SHOW_MS, onComplete: () => g.setVisible(false) });
      return;
    }
    const blinks = 4;
    this.tweens.add({ targets: g, alpha: 0.25, duration: HINT_SHOW_MS / (blinks * 2), yoyo: true, repeat: blinks - 1, ease: 'Sine.easeInOut', onComplete: () => g.setVisible(false) });
  }

  private hideHint(): void {
    this.tweens.killTweensOf(this.hintArrow);
    this.hintArrow.setVisible(false);
  }

  private solve(): void {
    this.phase = 'solved';
    this.stopThinking();
    this.queue = [];
    const moves = this.puzzle.moves;
    if (this.dailyLevel) {
      const { par } = this.dailyLevel;
      unlock('crates.first');
      if (moves <= par && !this.hinted) unlock('crates.par');
      this.celebrate(moves <= par ? 'PAR! PERFECT' : 'SOLVED', moves <= par ? NEON.yellow : NEON.green);
      return;
    }
    if (this.custom) {
      // A custom level keeps its own best and nothing else: no score, no play counted, no trophies.
      const { bests, improved } = recordCustomSolve(this.customBests, this.custom.id, moves);
      this.customBests = bests;
      if (improved) saveCustomBests(bests);
      this.celebrate(improved ? 'SOLVED  NEW BEST' : 'SOLVED', NEON.green);
      return;
    }
    const def = LEVELS[this.index];
    const { progress, improved } = recordSolve(this.progress, def.name, moves);
    this.progress = progress;
    if (improved) saveProgress(progress);

    unlock('crates.first');
    // A solve that took a hint still counts and still sets a best, but par has to be found unaided.
    if (moves <= def.par && !this.hinted) unlock('crates.par');
    reach('crates.half', solvedCount(progress));
    reach('crates.all', solvedCount(progress));
    // Every solve is a play with the score so far. The last level records it on the game-over screen instead (see next).
    if (this.index + 1 < LEVELS.length) finishRun(GAME_ID, totalScore(progress));

    const atPar = moves <= def.par;
    this.celebrate(atPar ? 'PAR! PERFECT' : improved ? 'SOLVED  NEW BEST' : 'SOLVED', atPar ? NEON.yellow : NEON.green);
  }

  /** The solved banner and fanfare, then on to what comes next. */
  private celebrate(message: string, color: number): void {
    this.time.delayedCall(STEP_MS, () => {
      showBanner(this, message, color, HEIGHT / 2);
      playNotes(this, SUCCESS_NOTES, { stepMs: 110, duration: 0.16, type: 'triangle', volume: 0.08 });
      if (!reducedMotion()) for (const c of this.crates) this.tweens.add({ targets: c.box, scale: 1.12, duration: 160, yoyo: true, delay: 80 });
    });
    this.time.delayedCall(SOLVED_MS, () => this.next());
  }

  /** On to the next level, or, after the last one, the summary on the shared game-over screen. A custom level goes back to the level select. */
  private next(): void {
    if (this.dailyLevel) {
      const { moves } = this.puzzle;
      endRun(this, {
        gameId: GAME_ID,
        score: dailyScore(moves, this.dailyLevel.par, this.hints),
        // The best score is the total of the fifteen levels, which one level's points are no part of.
        ownScore: true,
        note: `${moves} MOVES   PAR ${this.dailyLevel.par}${this.hints ? `   ${this.hints} HINT${this.hints > 1 ? 'S' : ''}` : ''}`,
        ...dailyOutcome(this.daily),
      });
      return;
    }
    if (this.custom) {
      fadeToScene(this, SELECT_SCENE, { custom: true });
      return;
    }
    if (this.index + 1 < LEVELS.length) {
      fadeOutScene(this);
      this.cameras.main.once('camerafadeoutcomplete', () => {
        markRunStart();
        this.scene.restart({ level: this.index + 1 });
      });
      return;
    }
    const p = this.progress;
    endRun(this, {
      gameId: GAME_ID,
      score: totalScore(p),
      detail: `${solvedCount(p)} / ${LEVELS.length} SOLVED    ${parCount(p)} AT PAR`,
      restartScene: SELECT_SCENE,
      restartData: {},
    });
  }

  // ---------------------------------------------------------------- drawing

  private cx(cell: number): number {
    return this.originX + (cell % this.level.width) * this.cell + this.cell / 2;
  }

  private cy(cell: number): number {
    return this.originY + Math.floor(cell / this.level.width) * this.cell + this.cell / 2;
  }

  private moveRobot(cell: number, duration: number): void {
    this.tweens.killTweensOf(this.robot);
    this.tweens.add({ targets: this.robot, x: this.cx(cell), y: this.cy(cell), duration, ease: 'Sine.easeOut' });
  }

  private moveCrate(crate: CrateView, cell: number, duration: number): void {
    this.tweens.killTweensOf(crate.box);
    crate.cell = cell;
    this.tweens.add({ targets: crate.box, x: this.cx(cell), y: this.cy(cell), scale: 1, duration, ease: 'Sine.easeOut' });
    this.paintCrate(crate, true);
  }

  private placeCrate(crate: CrateView, cell: number): void {
    crate.cell = cell;
    crate.box.setPosition(this.cx(cell), this.cy(cell)).setScale(1);
    this.paintCrate(crate, false);
  }

  /**
   * Lights a crate green with a glow while it sits on a target, and pink while it is stuck where it
   * can never reach one. `announce` adds a chime and sparks, or a buzz and an UNDO hint.
   */
  private paintCrate(crate: CrateView, announce: boolean): void {
    const home = this.level.targets.includes(crate.cell);
    const look = home ? 'home' : this.live[crate.cell] ? 'plain' : 'stuck';
    if (look === crate.look) return;
    crate.look = look;
    crate.body.setTint(home ? NEON.green : look === 'stuck' ? NEON.pink : NEON.orange);
    this.tweens.killTweensOf(crate.glow);
    crate.glow.setTint(home ? NEON.green : NEON.pink);
    if (look !== 'plain') {
      crate.glow.setAlpha(home ? 0.9 : 0.6);
      if (home && !reducedMotion()) this.tweens.add({ targets: crate.glow, alpha: 0.45, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    } else {
      crate.glow.setAlpha(0);
    }
    if (announce && look === 'stuck') {
      this.time.delayedCall(STEP_MS, () => tone({ freq: 140, toFreq: 70, duration: 0.22, type: 'sawtooth', volume: 0.05 }));
      showBanner(this, isTouchDevice() ? 'STUCK  TAP UNDO' : `STUCK  UNDO ${ownHelp(GAME_ID, EXTRA_CONTROLS).key('undo', 'Z').toUpperCase()}`, NEON.pink, HEIGHT / 2);
    }
    if (announce && home) {
      this.time.delayedCall(STEP_MS, () => {
        this.burst.setParticleTint(NEON.green);
        this.burst.explode(14, this.cx(crate.cell), this.cy(crate.cell));
      });
      tone({ freq: 880, toFreq: 1320, duration: 0.1, type: 'triangle', volume: 0.06 });
    }
  }

  private makeTextures(): void {
    if (this.textures.exists('crates-crate')) return;
    const g = this.make.graphics({}, false);
    const pad = 6;
    const s = TEX - pad * 2;
    // Crate: a rounded box with a braced face, drawn white so it can be tinted.
    g.fillStyle(0xffffff, 0.22).fillRoundedRect(pad, pad, s, s, 8);
    g.lineStyle(4, 0xffffff, 1).strokeRoundedRect(pad, pad, s, s, 8);
    g.lineStyle(3, 0xffffff, 0.8).strokeRect(pad + 10, pad + 10, s - 20, s - 20);
    g.lineBetween(pad + 10, pad + 10, pad + s - 10, pad + s - 10).lineBetween(pad + s - 10, pad + 10, pad + 10, pad + s - 10);
    g.generateTexture('crates-crate', TEX, TEX);
    // Glow: soft stacked squares that spill a little past the cell.
    g.clear();
    for (let i = 0; i < 6; i++) g.fillStyle(0xffffff, 0.07).fillRoundedRect(i * 2, i * 2, TEX + 16 - i * 4, TEX + 16 - i * 4, 14);
    g.generateTexture('crates-glow', TEX + 16, TEX + 16);
    // Robot: a round body with a visor.
    g.clear();
    const c = TEX / 2;
    g.fillStyle(0xffffff, 0.25).fillCircle(c, c, 24);
    g.lineStyle(4, 0xffffff, 1).strokeCircle(c, c, 22);
    g.fillStyle(0xffffff, 1).fillRoundedRect(c - 14, c - 8, 28, 10, 4);
    g.fillStyle(0x05050d, 1).fillCircle(c - 7, c - 3, 3).fillCircle(c + 7, c - 3, 3);
    g.generateTexture('crates-robot', TEX, TEX);
    g.destroy();
  }

  private drawBoard(): void {
    const { width, height, walls, floor, targets } = this.level;
    const s = this.cell;
    const g = this.add.graphics();
    const isFloor = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && floor[y * width + x];
    for (let i = 0; i < walls.length; i++) {
      if (!floor[i]) continue;
      const x = this.originX + (i % width) * s;
      const y = this.originY + Math.floor(i / width) * s;
      g.fillStyle(NEON.purple, 0.07).fillRect(x, y, s, s);
      g.lineStyle(1, NEON.purple, 0.15).strokeRect(x, y, s, s);
    }
    // Walls that touch the room are outlined along the floor, tracing it in neon tubes.
    for (const [lineW, alpha] of [[7, 0.18], [2, 1]] as const) {
      g.lineStyle(lineW, NEON.blue, alpha);
      for (let i = 0; i < walls.length; i++) {
        if (!walls[i]) continue;
        const gx = i % width;
        const gy = Math.floor(i / width);
        const x = this.originX + gx * s;
        const y = this.originY + gy * s;
        if (isFloor(gx, gy - 1)) g.lineBetween(x, y, x + s, y);
        if (isFloor(gx, gy + 1)) g.lineBetween(x, y + s, x + s, y + s);
        if (isFloor(gx - 1, gy)) g.lineBetween(x, y, x, y + s);
        if (isFloor(gx + 1, gy)) g.lineBetween(x + s, y, x + s, y + s);
      }
    }
    for (let i = 0; i < walls.length; i++) {
      if (!walls[i]) continue;
      const gx = i % width;
      const gy = Math.floor(i / width);
      const touches = [-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => isFloor(gx + dx, gy + dy)));
      if (touches) g.fillStyle(NEON.blue, 0.1).fillRect(this.originX + gx * s, this.originY + gy * s, s, s);
    }
    for (const t of targets) {
      const r = s * 0.2;
      g.lineStyle(6, NEON.pink, 0.2).strokeCircle(this.cx(t), this.cy(t), r);
      g.lineStyle(2, NEON.pink, 1).strokeCircle(this.cx(t), this.cy(t), r);
      g.fillStyle(NEON.pink, 0.8).fillCircle(this.cx(t), this.cy(t), r * 0.35);
    }
  }

  private makePieces(): void {
    const scale = this.cell / TEX;
    this.crates = this.level.start.crates.map((cell) => {
      const glow = this.add.image(0, 0, 'crates-glow').setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
      const body = this.add.image(0, 0, 'crates-crate').setTint(NEON.orange);
      const box = this.add.container(0, 0, [glow, body]);
      glow.setScale(scale);
      body.setScale(scale);
      const view: CrateView = { cell, box, body, glow, look: 'plain' };
      this.placeCrate(view, cell);
      return view;
    });
    this.robot = this.add.image(this.cx(this.level.start.player), this.cy(this.level.start.player), 'crates-robot').setTint(NEON.cyan).setScale(scale * 0.9);
    this.hintArrow = this.add.graphics().setDepth(20).setVisible(false);
  }

  private makeHud(): void {
    const def = this.custom ? { name: 'Pasted', par: 0 } : LEVELS[this.index];
    if (this.daily) dailyHudLabel(this, 40, 20, GAME_ID, this.daily);
    else {
      this.add.text(40, 20, this.custom ? 'CUSTOM LEVEL' : `LEVEL ${this.index + 1} / ${LEVELS.length}`, HUD_LABEL_STYLE);
      this.add.text(40, 36, def.name.toUpperCase(), { ...HUD_STYLE, fontSize: '14px', color: hex(NEON.orange) });
    }
    this.add.text(330, 20, 'MOVES', HUD_LABEL_STYLE);
    this.movesText = this.add.text(330, 36, '0', HUD_STYLE);
    this.add.text(450, 20, 'PUSHES', HUD_LABEL_STYLE);
    this.pushesText = this.add.text(450, 36, '0', HUD_STYLE);
    this.add.text(WIDTH - 150, 20, this.custom ? 'NO PAR' : this.dailyLevel ? 'PAR' : `PAR ${def.par}`, HUD_LABEL_STYLE);
    this.bestText = this.add.text(WIDTH - 150, 36, '', HUD_STYLE);
    const own = ownHelp(GAME_ID, EXTRA_CONTROLS);
    const keys = `UNDO ${own.key('undo', 'Z / BACKSPACE')}    HINT ${own.key('hint', 'H')}    RESTART ${own.key('restart', 'R')}`.toUpperCase();
    const help = isTouchDevice() ? 'SWIPE TO MOVE' : `${keys}    PAUSE ${keyLabel('pause')}`;
    this.add.text(WIDTH / 2, HEIGHT - 30, help, HUD_LABEL_STYLE).setOrigin(0.5);
    this.thinkingText = this.add.text(WIDTH / 2, BOARD.y - 16, 'THINKING...', { ...HUD_LABEL_STYLE, color: hex(NEON.yellow) }).setOrigin(0.5).setVisible(false);
  }

  private refreshHud(): void {
    this.movesText.setText(String(this.puzzle.moves));
    this.pushesText.setText(String(this.puzzle.pushes));
    if (this.dailyLevel) {
      this.bestText.setText(String(this.dailyLevel.par));
      return;
    }
    const best = this.custom ? this.customBests[this.custom.id] : this.progress[LEVELS[this.index].name];
    this.bestText.setText(best === undefined ? 'BEST -' : `BEST ${best}`);
  }
}
