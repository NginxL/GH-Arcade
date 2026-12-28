import Phaser from 'phaser';
import { haloTexture,markTexture, padTexture, rimTexture } from '../art';
import { loadBests, recordModeScore, runDetail, shownBest } from '../best';
import {
  CENTER_X,
  CENTER_Y,
  CLEAR_PAUSE_MS,
  CORE_RADIUS,
  GAME_ID,
  GAME_OVER_DELAY_MS,
  HEIGHT,
  type ModeName,
  type ModeRules,
  MODES,
  PAD_COUNT,
  PAD_FADE_MS,
  PAD_OFFSET,
  PADS,
  PRESS_LIT_MS,
  RING_RADIUS,
  WIDTH,
} from '../config';
import { countsForModeBest, newTally, REPLAY_WAIT_MS, type RunTally, scoreClear, scoreStep } from '../flow';
import { beginInput, nextRound, press, type RunState, startRun, type Step, timeout } from '../judge';
import { padAt, padCenter } from '../layout';
import { sequenceForRound } from '../sequence';
import { litMs, perfectBudgetMs, playbackAt, stepMs } from '../timing';
import { getHighScore, trophiesFor } from '../../../shared/achievements';
import { ArcadeControls } from '../../../shared/controls';
import { frameMs } from '../../../shared/frame';
import { PauseController } from '../../../shared/pause';
import { dailyOutcome, type DailyRun, dailyRunFrom } from '../../../shared/rng';
import { endRun, SCENE, TURN_COLORS } from '../../../shared/scenes';
import { noise, playNotes, tone } from '../../../shared/sfx';
import { dailyAllowed, type Turn, turnFrom, turnHudLines, type TurnData, TURNS_START } from '../../../shared/turns';
import { addGlow, burstEmitter, dailyHudLabel, drawGrid, fadeInScene, floatText, hex, HUD_LABEL_STYLE, hudText, impact, NEON, neonText, reducedMotion } from '../../../shared/ui';
import type { TROPHIES } from '../trophies';

const { addCounter, reach } = trophiesFor<typeof TROPHIES>();

export interface EchoGameData extends TurnData {
  mode?: ModeName;
  /** Play today's daily challenge: Classic rules on a sequence seeded from the date. */
  daily?: boolean;
}

/** One note per pad (up, right, down, left): E5, C#5, A4, E4, the notes of an A major chord. */
const NOTES = [659.25, 554.37, 440, 329.63];
/** Fill alpha of a pad at rest; a lit pad is fully opaque. */
const IDLE_FILL = 0.16;
const STATUS_Y = 64;
const PIPS_Y = 578;

interface PadView {
  color: number;
  fill: Phaser.GameObjects.Image;
  rim: Phaser.GameObjects.Image;
  halo: Phaser.GameObjects.Image;
  mark: Phaser.GameObjects.Image;
  /** Milliseconds the pad stays fully lit, and how lit it is now (1 lit, 0 at rest). */
  hold: number;
  lit: number;
}

export class GameScene extends Phaser.Scene {
  private mode: ModeName = 'classic';
  private rules: ModeRules = MODES.classic;
  /** The daily challenge being played, or null in a normal game. */
  private daily: DailyRun | null = null;
  /** Whose run this is in the two-player TURNS mode, or null in a one-player game. */
  private turn: Turn | null = null;
  /** Where sequences come from: seeded in a daily run, so everyone gets the same one. */
  private random: () => number = Math.random;
  private run!: RunState;
  /** The score and the counts of cleared and perfect rounds. */
  private tally: RunTally = newTally();
  private over = false;

  /** Milliseconds into the current playback; below zero while a miss message is still up. */
  private playTime = 0;
  /** The last step of the playback that has been lit, or -1. */
  private playIndex = -1;
  /** Playback time per step this round. */
  private step = 0;
  /** Milliseconds the player has left for the press they are on. */
  private stepLeft = 0;
  /** Milliseconds since the player's turn began, for the perfect bonus. */
  private inputTime = 0;
  /** Milliseconds left of the pause after a cleared round. */
  private clearWait = 0;
  /** Steps shown as filled in the progress row. */
  private shown = 0;
  private corePulse = 0;
  private coreColor = 0;
  private statusKey = '';

  private pads: PadView[] = [];
  private coreG!: Phaser.GameObjects.Graphics;
  private pipsG!: Phaser.GameObjects.Graphics;
  private livesG!: Phaser.GameObjects.Graphics;
  private scoreText!: Phaser.GameObjects.Text;
  private roundText!: Phaser.GameObjects.Text;
  private statusText!: Phaser.GameObjects.Text;
  private burst!: Phaser.GameObjects.Particles.ParticleEmitter;
  private controls!: ArcadeControls;
  private pause!: PauseController;

  constructor() {
    super(SCENE.game);
  }

  /** Scenes are reused between runs, so every run's state is reset here. */
  init(data: EchoGameData = {}): void {
    this.turn = turnFrom(data);
    this.daily = dailyAllowed(data) ? dailyRunFrom(data, GAME_ID) : null;
    // The daily is always Classic, so the day's result means the same for everyone.
    this.mode = !this.daily && data.mode === 'blitz' ? 'blitz' : 'classic';
    this.rules = MODES[this.mode];
    this.random = this.daily ? this.daily.rng('sequence').next : Math.random;
    this.run = startRun(this.rules.lives, sequenceForRound(this.rules, 1, [], this.random));
    this.tally = newTally();
    this.over = false;
    this.playTime = 0;
    this.playIndex = -1;
    this.step = stepMs(this.rules, 1);
    this.stepLeft = 0;
    this.inputTime = 0;
    this.clearWait = 0;
    this.shown = 0;
    this.corePulse = 0;
    this.coreColor = NEON.purple;
    this.statusKey = '';
    this.pads = [];
  }

  create(): void {
    fadeInScene(this);
    this.drawBackdrop();
    this.createPads();
    this.coreG = this.add.graphics().setDepth(3);
    this.pipsG = this.add.graphics().setDepth(3);
    this.livesG = this.add.graphics().setDepth(3);
    this.burst = burstEmitter(this, 240, 600);
    this.createHud();

    this.controls = new ArcadeControls(this);
    this.pause = new PauseController(this, this.controls, {
      canPause: () => !this.over,
      restartData: this.turn ? { mode: this.mode, ...TURNS_START } : { mode: this.mode, daily: this.daily !== null },
    });
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      // A tap on the pause menu (including the one that resumes) is not a press of a pad.
      if (this.pause.isPaused || this.over) return;
      const pad = padAt(p.x, p.y);
      if (pad !== null) this.pressPad(pad);
    });

    this.startPlayback();
    this.drawLives();
    this.drawCore();
  }

  // ---------------------------------------------------------------- setup

  private drawBackdrop(): void {
    drawGrid(this, WIDTH, HEIGHT, 40);
    const g = this.add.graphics().setDepth(-9);
    // Diamonds echoing outwards from the pads.
    for (let i = 0; i < 4; i++) {
      const r = PAD_OFFSET + 96 + i * 44;
      g.lineStyle(1, NEON.purple, 0.2 - i * 0.04);
      g.lineBetween(CENTER_X, CENTER_Y - r, CENTER_X + r, CENTER_Y);
      g.lineBetween(CENTER_X + r, CENTER_Y, CENTER_X, CENTER_Y + r);
      g.lineBetween(CENTER_X, CENTER_Y + r, CENTER_X - r, CENTER_Y);
      g.lineBetween(CENTER_X - r, CENTER_Y, CENTER_X, CENTER_Y - r);
    }
    // A spoke from the core to each pad.
    g.lineStyle(2, NEON.muted, 0.25);
    for (let pad = 0; pad < PAD_COUNT; pad++) {
      const c = padCenter(pad);
      g.lineBetween(CENTER_X, CENTER_Y, c.x, c.y);
    }
  }

  private createPads(): void {
    const colors = [NEON.cyan, NEON.pink, NEON.yellow, NEON.green];
    for (let pad = 0; pad < PAD_COUNT; pad++) {
      const { x, y } = padCenter(pad);
      const color = colors[pad];
      const halo = this.add.image(x, y, haloTexture(this)).setTint(color).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD).setDepth(0);
      const fill = this.add.image(x, y, padTexture(this)).setTint(color).setAlpha(IDLE_FILL).setDepth(1);
      const rim = this.add.image(x, y, rimTexture(this)).setTint(color).setDepth(2);
      addGlow(rim, color, 3);
      const mark = this.add.image(x, y, markTexture(this, pad)).setTint(color).setAlpha(0.9).setDepth(2);
      this.pads.push({ color, fill, rim, halo, mark, hold: 0, lit: 0 });
    }
  }

  private createHud(): void {
    this.add.text(20, 12, 'SCORE', HUD_LABEL_STYLE);
    this.scoreText = hudText(this, 20, 28, '0');
    this.add.text(WIDTH - 20, 12, 'LIVES', HUD_LABEL_STYLE).setOrigin(1, 0);

    const turn = this.turn;
    if (this.daily) dailyHudLabel(this, CENTER_X, 12, GAME_ID, this.daily, { align: 'center' });
    else if (turn) {
      turnHudLines(turn).forEach((line, i) =>
        this.add.text(CENTER_X, 12 + i * 16, line, { ...HUD_LABEL_STYLE, color: i === 0 ? hex(TURN_COLORS[turn.player]) : HUD_LABEL_STYLE.color }).setOrigin(0.5, 0),
      );
    } else {
      this.add.text(CENTER_X, 12, this.rules.label, { ...HUD_LABEL_STYLE, color: hex(NEON.yellow) }).setOrigin(0.5, 0);
      // The mode's own best: Blitz pays double, so the arcade's single best could be out of a mode's reach.
      const best = shownBest(loadBests(), this.mode, getHighScore(GAME_ID));
      if (best > 0) this.add.text(CENTER_X, 28, `BEST ${best.toLocaleString()}`, HUD_LABEL_STYLE).setOrigin(0.5, 0);
    }

    this.statusText = neonText(this, CENTER_X, STATUS_Y, '', 16, NEON.white).setDepth(4);
    this.add.text(CENTER_X, CENTER_Y - 20, 'ROUND', HUD_LABEL_STYLE).setOrigin(0.5).setDepth(4);
    this.roundText = hudText(this, CENTER_X, CENTER_Y + 8, '1', 26).setOrigin(0.5).setDepth(4);
  }

  // ---------------------------------------------------------------- loop

  update(_time: number, rawDelta: number): void {
    if (this.pause.isPaused) return;
    // Everything is timed from capped frame time added up here, so a pause or a stalled tab holds
    // the playback and the timers exactly where they were.
    const dt = frameMs(rawDelta);
    if (!this.over) {
      PADS.forEach((name, pad) => {
        if (this.controls.justPressed(name)) this.pressPad(pad);
      });
      this.advance(dt);
    }
    this.updatePads(dt);
    this.corePulse = Math.max(0, this.corePulse - dt / 260);
    this.drawCore();
  }

  private advance(dt: number): void {
    const sequence = this.run.sequence;
    if (this.run.phase === 'watch') {
      this.playTime += dt;
      if (this.playTime >= 0) this.setStatus('watch', 'WATCH', NEON.orange);
      const at = playbackAt(this.playTime, this.step, sequence.length);
      while (this.playIndex < Math.min(at.index, sequence.length - 1)) {
        this.playIndex++;
        this.playStep(this.playIndex);
      }
      if (at.done) this.beginTurn();
    } else if (this.run.phase === 'input') {
      this.inputTime += dt;
      this.stepLeft -= dt;
      if (this.stepLeft <= 0) this.resolve(timeout(this.run));
    } else if (this.run.phase === 'cleared') {
      this.clearWait -= dt;
      if (this.clearWait <= 0) this.startNextRound();
    }
  }

  /** Starts the current round's playback, after `wait` extra milliseconds (a miss message staying up). */
  private startPlayback(wait = 0): void {
    this.step = stepMs(this.rules, this.run.round);
    this.playTime = -wait;
    this.playIndex = -1;
    this.shown = 0;
    this.roundText.setText(String(this.run.round));
    this.drawPips();
    for (const pad of this.pads) pad.rim.setAlpha(0.5);
  }

  private playStep(index: number): void {
    const pad = this.run.sequence[index];
    const lit = litMs(this.step);
    this.flashPad(pad, lit);
    this.playNote(pad, lit / 1000);
    this.corePulse = 1;
    this.coreColor = this.pads[pad].color;
    this.shown = index + 1;
    this.drawPips();
  }

  private beginTurn(): void {
    this.run = beginInput(this.run);
    this.stepLeft = this.rules.inputMs;
    this.inputTime = 0;
    this.shown = 0;
    this.coreColor = NEON.white;
    this.setStatus('turn', 'YOUR TURN', NEON.white);
    this.drawPips();
    for (const pad of this.pads) pad.rim.setAlpha(1);
  }

  private startNextRound(): void {
    const sequence = sequenceForRound(this.rules, this.run.round + 1, this.run.sequence, this.random);
    this.run = nextRound(this.run, sequence);
    reach('echo.round', this.run.round);
    this.coreColor = NEON.purple;
    this.startPlayback();
  }

  // ---------------------------------------------------------------- input

  private pressPad(pad: number): void {
    // Not the player's turn (playback, the pause after a round, game over): the pads stay quiet.
    if (this.over || this.pause.isPaused || this.run.phase !== 'input') return;
    this.flashPad(pad, PRESS_LIT_MS);
    this.resolve(press(this.run, pad), pad);
  }

  private resolve({ state, outcome }: Step, pad?: number): void {
    const before = this.run;
    this.run = state;
    if (outcome.kind === 'ignored') return;
    if (outcome.kind === 'miss') {
      this.missed(outcome.reason, outcome.expected, outcome.over);
      return;
    }

    if (pad !== undefined) this.playNote(pad, 0.22);
    this.tally = scoreStep(this.tally, this.rules, before.round);
    addCounter('echo.steps');
    this.shown = outcome.index + 1;
    this.stepLeft = this.rules.inputMs;
    if (outcome.kind === 'clear') this.roundCleared(before, outcome.clean);
    this.scoreText.setText(this.tally.score.toLocaleString());
    this.drawPips();
  }

  private roundCleared(round: RunState, clean: boolean): void {
    const length = round.sequence.length;
    const { tally, bonus, perfect, extra } = scoreClear(this.tally, this.rules, round.round, length, clean, this.inputTime);
    this.tally = tally;
    if (this.mode === 'blitz') reach('echo.blitz', tally.cleared);
    floatText(this, CENTER_X, CENTER_Y + RING_RADIUS + 24, `+${bonus}`, NEON.green, 12);
    if (perfect) {
      reach('echo.perfect', tally.perfects);
      floatText(this, CENTER_X, STATUS_Y + 34, `+${extra}`, NEON.yellow, 14);
      this.setStatus('perfect', 'PERFECT!', NEON.yellow);
    } else {
      this.setStatus('clear', 'ROUND CLEAR', NEON.green);
    }
    this.clearWait = CLEAR_PAUSE_MS;
    this.coreColor = perfect ? NEON.yellow : NEON.green;
    this.corePulse = 1;
    for (const pad of this.pads) pad.rim.setAlpha(0.5);

    // A rising arpeggio, one note higher for a perfect round.
    const notes = perfect ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [523.25, 659.25, 783.99, 1046.5];
    playNotes(this, notes, { stepMs: 75, delayMs: 90, duration: 0.14, type: 'triangle', volume: 0.09 });
    if (!reducedMotion()) {
      this.burst.setParticleTint(this.coreColor);
      this.burst.explode(perfect ? 36 : 16, CENTER_X, CENTER_Y);
    }
  }

  private missed(reason: 'wrong' | 'timeout', expected: number, over: boolean): void {
    // A sour buzz, well below any pad's note.
    tone({ freq: 116, toFreq: 70, duration: 0.5, type: 'sawtooth', volume: 0.11 });
    noise(0.18, 0.05);
    impact(this, this.controls, 240, 0.009);
    this.coreColor = NEON.pink;
    this.corePulse = 1;
    this.shown = 0;
    this.drawLives();
    this.drawPips();
    for (const pad of this.pads) pad.rim.setAlpha(0.5);
    const what = reason === 'timeout' ? 'TOO SLOW' : 'WRONG PAD';

    if (!over) {
      this.setStatus('miss', what, NEON.pink);
      // The message stays up for a moment, then the same round plays again.
      this.startPlayback(REPLAY_WAIT_MS);
      return;
    }
    this.over = true;
    this.setStatus('over', `${what}   GAME OVER`, NEON.pink);
    // Show which pad it should have been.
    this.time.delayedCall(450, () => {
      this.flashPad(expected, 650);
      this.playNote(expected, 0.4);
    });
    // A daily run is recorded as the day's result by the game-over screen, not as a Classic best.
    const { score, perfects } = this.tally;
    const newBest = !this.turn && countsForModeBest(this.daily !== null) && recordModeScore(this.mode, score, getHighScore(GAME_ID));
    const detail = runDetail(this.rules.label, newBest, this.run.round, perfects);
    endRun(this, { gameId: GAME_ID, score, detail, ...dailyOutcome(this.daily) }, GAME_OVER_DELAY_MS);
  }

  // ---------------------------------------------------------------- feedback

  private flashPad(pad: number, ms: number): void {
    const view = this.pads[pad];
    view.hold = ms;
    view.lit = 1;
  }

  private playNote(pad: number, seconds: number): void {
    tone({ freq: NOTES[pad], duration: Phaser.Math.Clamp(seconds, 0.12, 0.4), type: 'triangle', volume: 0.13 });
  }

  /** The flash is how the game is played with the sound off, so it stays under reduced motion; only the swell goes. */
  private updatePads(dt: number): void {
    const swell = !reducedMotion();
    for (const pad of this.pads) {
      if (pad.hold > 0) pad.hold -= dt;
      else if (pad.lit > 0) pad.lit = Math.max(0, pad.lit - dt / PAD_FADE_MS);
      pad.fill.setAlpha(IDLE_FILL + (1 - IDLE_FILL) * pad.lit);
      pad.halo.setAlpha(pad.lit);
      // The mark is the pad's color on the dark pad, and dark on the lit one.
      pad.mark.setTint(pad.lit > 0.4 ? NEON.bg : pad.color);
      if (swell) {
        const scale = 1 + pad.lit * 0.05;
        pad.fill.setScale(scale);
        pad.rim.setScale(scale);
        pad.mark.setScale(scale);
        pad.halo.setScale(scale);
      }
    }
  }

  private setStatus(key: string, text: string, color: number): void {
    if (this.statusKey === key) return;
    this.statusKey = key;
    const c = hex(color);
    this.statusText.setText(text).setColor(c).setShadow(0, 0, c, 12, false, true);
  }

  /** The core: the round number inside, and around it the ring that drains while a press is awaited. */
  private drawCore(): void {
    const g = this.coreG.clear();
    const pulse = reducedMotion() ? 0 : this.corePulse;
    const radius = CORE_RADIUS + pulse * 5;
    g.fillStyle(NEON.bg, 1).fillCircle(CENTER_X, CENTER_Y, radius);
    g.fillStyle(this.coreColor, 0.1 + pulse * 0.22).fillCircle(CENTER_X, CENTER_Y, radius);
    g.lineStyle(3, this.coreColor, 0.9).strokeCircle(CENTER_X, CENTER_Y, radius);
    g.lineStyle(6, NEON.muted, 0.16).strokeCircle(CENTER_X, CENTER_Y, RING_RADIUS);
    if (this.over || this.run.phase !== 'input') return;

    const top = -Math.PI / 2;
    const left = Phaser.Math.Clamp(this.stepLeft / this.rules.inputMs, 0, 1);
    if (left > 0) {
      g.lineStyle(6, left < 0.3 ? NEON.pink : NEON.white, 0.95).beginPath();
      g.arc(CENTER_X, CENTER_Y, RING_RADIUS, top, top + left * Math.PI * 2).strokePath();
    }
    // A thin outer arc for as long as the perfect bonus can still be earned this round.
    const brisk = this.run.clean ? Phaser.Math.Clamp(1 - this.inputTime / perfectBudgetMs(this.run.sequence.length), 0, 1) : 0;
    if (brisk > 0) {
      g.lineStyle(2, NEON.yellow, 0.9).beginPath();
      g.arc(CENTER_X, CENTER_Y, RING_RADIUS + 8, top, top + brisk * Math.PI * 2).strokePath();
    }
  }

  /** One pip per step of the sequence, filled as the steps are played back and then repeated. */
  private drawPips(): void {
    const g = this.pipsG.clear();
    const count = this.run.sequence.length;
    const spacing = Math.min(20, 480 / count);
    const radius = Math.max(1.5, Math.min(5, spacing / 2 - 1.5));
    const color = this.run.phase === 'watch' ? NEON.white : NEON.green;
    const x0 = CENTER_X - ((count - 1) * spacing) / 2;
    for (let i = 0; i < count; i++) {
      if (i < this.shown) g.fillStyle(color, 1).fillCircle(x0 + i * spacing, PIPS_Y, radius);
      else g.fillStyle(NEON.muted, 0.35).fillCircle(x0 + i * spacing, PIPS_Y, radius);
    }
  }

  private drawLives(): void {
    const g = this.livesG.clear();
    for (let i = 0; i < this.rules.lives; i++) {
      const x = WIDTH - 28 - i * 22;
      if (i < this.run.lives) g.fillStyle(NEON.pink, 1).fillCircle(x, 38, 7);
      else g.lineStyle(2, NEON.pink, 0.5).strokeCircle(x, 38, 6);
    }
  }
}
