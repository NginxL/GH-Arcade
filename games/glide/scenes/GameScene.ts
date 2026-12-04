import Phaser from 'phaser';
import { Cave, gateTop, speedAtDistance, START_Y } from '../cave';
import {
  END_DELAY_MS,
  ENGINE_TICK_MS,
  GAME_ID,
  GLIDER_RADIUS,
  HEIGHT,
  HOVER_DISTANCE,
  HUD_REFRESH_MS,
  MAX_MULTIPLIER,
  MAX_VY,
  ORB_REACH,
  ORBS_PER_STEP,
  PLAYER_X,
  SEGMENT,
  WIDTH,
} from '../config';
import { type Glider, hitsAnyObstacle, hitsTunnel, metresFlown, missOrb, multiplierFor, newTally, orbOutcome, runScore, stepGlider, type Tally, takeOrb } from '../rules';
import { getHighScore, trophiesFor } from '../../../shared/achievements';
import { ArcadeControls } from '../../../shared/controls';
import { frameSeconds } from '../../../shared/frame';
import { PauseController } from '../../../shared/pause';
import { dailyOutcome, type DailyRun, dailyRunFrom } from '../../../shared/rng';
import { endRun, SCENE } from '../../../shared/scenes';
import { noise, tone } from '../../../shared/sfx';
import { bakeTexture } from '../../../shared/stamps';
import { addGlow, burstEmitter, dailyHudLabel, floatText, hex, HUD_LABEL_STYLE, HUD_STYLE, impact, NEON, neonText, reducedMotion, sparkTexture } from '../../../shared/ui';
import type { TROPHIES } from '../trophies';

const { addCounter, reach } = trophiesFor<typeof TROPHIES>();

/** Fill of the rock above the ceiling and below the floor. */
const ROCK = 0x150a2c;
const SHIP_W = 36;
const SHIP_H = 24;

/** A speck or crystal of the backdrop. `depth` is how fast it scrolls against the cavern (0 = fixed). */
interface Mote {
  x: number;
  y: number;
  size: number;
  depth: number;
}

/** Ceiling, then floor. */
const SIDES = [-1, 1] as const;

/** The backdrop repeats over this width, a little wider than the screen so nothing pops in. */
const BACKDROP_W = WIDTH + 120;

/**
 * Neon Glide: hold to thrust up, let go to sink, and thread an endless cavern. The cavern and the
 * rules live in cave.ts and rules.ts; this scene owns input, drawing and sound.
 */
export class GameScene extends Phaser.Scene {
  /** The daily challenge being played, or null in a normal game. */
  private daily: DailyRun | null = null;
  private cave!: Cave;
  /** Distance flown, in pixels. The screen's left edge is at this world x, the glider at scroll + PLAYER_X. */
  private scroll = 0;
  private glider: Glider = { y: START_Y, vy: 0 };
  private tally: Tally = newTally();
  private alive = true;
  /** True at the start of a run while the glider holds level, waiting for the first thrust. */
  private hovering = true;
  private thrusting = false;
  private elapsed = 0;
  private hudAt = -Infinity;
  private engineAt = 0;
  private shownMultiplier = 1;

  private motes: Mote[] = [];
  private gfx!: Phaser.GameObjects.Graphics;
  private fg!: Phaser.GameObjects.Graphics;
  private ship!: Phaser.GameObjects.Image;
  private burst!: Phaser.GameObjects.Particles.ParticleEmitter;
  private trail!: Phaser.GameObjects.Particles.ParticleEmitter;
  private scoreText!: Phaser.GameObjects.Text;
  private distText!: Phaser.GameObjects.Text;
  private multText!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;
  private controls!: ArcadeControls;
  private pause!: PauseController;

  constructor() {
    super(SCENE.game);
  }

  init(data: { daily?: boolean } = {}): void {
    // Daily: the cavern is seeded from the date, so everyone flies the same one today.
    this.daily = dailyRunFrom(data, GAME_ID);
    this.cave = new Cave(this.daily ? this.daily.rng('cave').next : Math.random);
    this.scroll = 0;
    this.glider = { y: START_Y, vy: 0 };
    this.tally = newTally();
    this.alive = true;
    this.hovering = true;
    this.thrusting = false;
    this.elapsed = 0;
    this.hudAt = -Infinity;
    this.engineAt = 0;
    this.shownMultiplier = 1;
  }

  create(): void {
    this.cameras.main.fadeIn(250, 5, 5, 13);
    this.motes = this.makeBackdrop();
    // Explicit depths: the cavern, then orbs and the engine flame, then the glider and its sparks.
    this.gfx = this.add.graphics().setDepth(-4);
    this.fg = this.add.graphics().setDepth(-2);
    this.trail = this.add
      .particles(0, 0, sparkTexture(this), {
        lifespan: 340,
        speedX: { min: -230, max: -130 },
        speedY: { min: 40, max: 130 },
        scale: { start: 0.9, end: 0 },
        alpha: { start: 0.6, end: 0 },
        tint: NEON.orange,
        frequency: 26,
        blendMode: Phaser.BlendModes.ADD,
        emitting: false,
      })
      .setDepth(1);
    this.ship = this.add.image(PLAYER_X, START_Y, this.shipTexture()).setDepth(2);
    addGlow(this.ship, NEON.cyan, 4);
    this.burst = burstEmitter(this, 300, 650);

    this.scoreText = this.add.text(WIDTH / 2, 22, '0', HUD_STYLE).setOrigin(0.5).setDepth(100);
    this.distText = this.add.text(20, 22, '0m', { ...HUD_STYLE, fontSize: '12px' }).setOrigin(0, 0.5).setDepth(100);
    this.multText = this.add.text(WIDTH - 20, 20, 'x1', { ...HUD_STYLE, color: hex(NEON.yellow) }).setOrigin(1, 0.5).setDepth(100);
    // Under the score: the best score once there is one, or the daily challenge's label.
    const best = getHighScore(GAME_ID);
    if (this.daily) dailyHudLabel(this, WIDTH / 2, 38, GAME_ID, this.daily, { align: 'center', depth: 100 });
    else if (best > 0) this.add.text(WIDTH / 2, 44, `BEST ${best.toLocaleString()}`, HUD_LABEL_STYLE).setOrigin(0.5).setDepth(100);
    this.hint = neonText(this, WIDTH / 2, START_Y - 96, 'HOLD TO THRUST   RELEASE TO SINK', 12, NEON.white).setDepth(100);
    this.tweens.add({ targets: this.hint, alpha: 0, delay: 2600, duration: 800 });

    this.controls = new ArcadeControls(this);
    this.pause = new PauseController(this, this.controls, { canPause: () => this.alive });
    this.cave.extendTo(WIDTH + SEGMENT * 2);
    this.render();
  }

  /** The glider, nose to the right, baked once. */
  private shipTexture(): string {
    return bakeTexture(this, 'glide-ship', SHIP_W, SHIP_H, (g) => {
      const my = SHIP_H / 2;
      // Swept wing behind, hull on top, a dark canopy.
      g.fillStyle(NEON.purple, 1).fillTriangle(2, 1, 20, my, 2, SHIP_H - 1);
      g.fillStyle(NEON.cyan, 1).fillTriangle(6, my - 6, SHIP_W - 1, my, 6, my + 6);
      g.fillStyle(NEON.white, 1).fillTriangle(22, my - 2, SHIP_W - 1, my, 22, my + 2);
      g.fillStyle(NEON.bg, 1).fillTriangle(14, my - 3, 23, my, 14, my + 3);
    });
  }

  /** Dust and crystals behind the cavern, at three depths. Decoration only, so plain Math.random. */
  private makeBackdrop(): Mote[] {
    const motes: Mote[] = [];
    for (let i = 0; i < 46; i++) {
      const depth = i % 3 === 0 ? 0.42 : i % 3 === 1 ? 0.22 : 0.1;
      motes.push({
        x: Math.random() * BACKDROP_W,
        y: 20 + Math.random() * (HEIGHT - 40),
        size: depth > 0.4 ? 5 + Math.random() * 9 : 1 + Math.random() * 1.5,
        depth,
      });
    }
    return motes;
  }

  // ---------------------------------------------------------------- loop

  update(_time: number, deltaMs: number): void {
    if (this.pause.isPaused) return;
    const dt = frameSeconds(deltaMs);
    this.elapsed += dt * 1000;
    if (this.alive) this.fly(dt);
    this.render();
  }

  /** True while any finger or mouse button is down: a second finger lifting must not cut the thrust of the first. */
  private pointerHeld(): boolean {
    return this.input.manager.pointers.some((p) => p.isDown);
  }

  private fly(dt: number): void {
    const c = this.controls;
    const thrust = c.isDown('action') || c.isDown('up') || this.pointerHeld();
    if (this.hovering && (thrust || this.scroll > HOVER_DISTANCE)) this.hovering = false;
    this.setThrusting(thrust);

    // Speed follows the distance flown, so a Daily cavern plays the same at any frame rate.
    this.scroll += speedAtDistance(this.scroll) * dt;
    this.cave.extendTo(this.scroll + WIDTH + SEGMENT * 2);
    this.cave.trimBefore(this.scroll - SEGMENT * 2);
    if (!this.hovering) stepGlider(this.glider, thrust, dt);

    const x = this.scroll + PLAYER_X;
    const y = this.glider.y;
    this.collectOrbs(x, y);
    if (hitsTunnel(this.cave, x, y, GLIDER_RADIUS) || hitsAnyObstacle(this.cave.obstacles, x, y, GLIDER_RADIUS, this.scroll)) {
      this.crash();
      return;
    }

    if (thrust && this.elapsed - this.engineAt >= ENGINE_TICK_MS) {
      this.engineAt = this.elapsed;
      noise(0.06, 0.012);
      tone({ freq: 92, toFreq: 70, duration: 0.07, type: 'sawtooth', volume: 0.018 });
    }
    this.ship.setPosition(PLAYER_X, y).setRotation((this.glider.vy / MAX_VY) * 0.55);
    this.trail.setPosition(PLAYER_X - 12, y + 5);
    this.updateHud();
  }

  /** Starts or stops the spark trail when the thrust changes. */
  private setThrusting(on: boolean): void {
    if (on === this.thrusting) return;
    this.thrusting = on;
    if (on && !reducedMotion()) this.trail.start();
    else this.trail.stop();
  }

  private collectOrbs(x: number, y: number): void {
    for (const orb of this.cave.orbs) {
      // Orbs are in order of x: the rest are still ahead.
      if (orb.x > x + ORB_REACH) break;
      if (orb.state !== 'live') continue;
      const outcome = orbOutcome(orb, x, y);
      if (outcome === 'live') continue;
      orb.state = outcome;
      if (outcome === 'taken') this.onOrbTaken(orb.x - this.scroll, orb.y);
      else if (missOrb(this.tally)) {
        tone({ freq: 240, toFreq: 120, duration: 0.18, type: 'triangle', volume: 0.05 });
        this.hudAt = -Infinity;
      }
    }
  }

  private onOrbTaken(sx: number, sy: number): void {
    takeOrb(this.tally);
    const multiplier = multiplierFor(this.tally.streak);
    addCounter('glide.orbs');
    reach('glide.x5', multiplier);
    this.burst.setParticleTint(NEON.yellow);
    this.burst.explode(6, sx, sy);
    // The pickup note climbs through the streak and jumps with each multiplier step.
    const step = (multiplier - 1) * 3 + (multiplier < MAX_MULTIPLIER ? this.tally.streak % ORBS_PER_STEP : ORBS_PER_STEP - 1) * 0.5;
    const freq = 660 * 2 ** (step / 12);
    tone({ freq, toFreq: freq * 1.5, duration: 0.07, type: 'square', volume: 0.035 });
    if (multiplier > this.shownMultiplier) {
      floatText(this, PLAYER_X + 30, this.glider.y - 26, `x${multiplier}`, NEON.yellow, 16);
      tone({ freq: freq * 2, duration: 0.14, type: 'triangle', volume: 0.05 });
    }
    this.hudAt = -Infinity;
  }

  private get score(): number {
    return runScore(this.scroll, this.tally.bonus);
  }

  private crash(): void {
    this.alive = false;
    this.thrusting = false;
    this.trail.stop();
    this.ship.setVisible(false);
    this.burst.setParticleTint(NEON.cyan);
    this.burst.explode(28, PLAYER_X, this.glider.y);
    this.burst.setParticleTint(NEON.pink);
    this.burst.explode(16, PLAYER_X, this.glider.y);
    impact(this, this.controls, 300, 0.012);
    if (!reducedMotion()) this.cameras.main.flash(180, 255, 46, 151);
    noise(0.5, 0.12);
    tone({ freq: 380, toFreq: 45, duration: 0.7, type: 'sawtooth', volume: 0.08 });
    this.hudAt = -Infinity;
    this.updateHud();
    const metres = metresFlown(this.scroll);
    const detail = `${metres}m   ${this.tally.orbs} ORBS   BEST x${this.tally.bestMultiplier}`;
    endRun(this, { gameId: GAME_ID, score: this.score, detail, ...dailyOutcome(this.daily) }, END_DELAY_MS);
  }

  private updateHud(): void {
    const metres = metresFlown(this.scroll);
    reach('glide.1k', metres);
    reach('glide.3k', metres);
    // Changing a Text redraws and re-uploads its canvas, so the HUD refreshes a few times a second.
    if (this.elapsed - this.hudAt < HUD_REFRESH_MS) return;
    this.hudAt = this.elapsed;
    this.scoreText.setText(this.score.toLocaleString());
    this.distText.setText(`${metres}m`);
    const multiplier = multiplierFor(this.tally.streak);
    if (multiplier !== this.shownMultiplier) {
      this.shownMultiplier = multiplier;
      this.multText.setText(`x${multiplier}`);
    }
  }

  // ---------------------------------------------------------------- render

  private render(): void {
    const g = this.gfx.clear();
    const fg = this.fg.clear();
    const scroll = this.scroll;
    const still = reducedMotion();
    const time = still ? 0 : this.elapsed;

    // Backdrop: dust and crystals drifting slower than the cavern (fixed under reduced motion).
    for (const m of this.motes) {
      const shift = still ? 0 : scroll * m.depth;
      const x = ((((m.x - shift) % BACKDROP_W) + BACKDROP_W) % BACKDROP_W) - 60;
      if (m.depth > 0.4) {
        g.fillStyle(NEON.purple, 0.16).fillTriangle(x, m.y - m.size * 1.6, x + m.size, m.y, x - m.size, m.y);
        g.fillTriangle(x, m.y + m.size * 1.6, x + m.size, m.y, x - m.size, m.y);
      } else {
        g.fillStyle(m.depth > 0.2 ? NEON.cyan : NEON.white, m.depth > 0.2 ? 0.3 : 0.22).fillRect(x, m.y, m.size, m.size);
      }
    }

    // The cavern: only the nodes on screen, one past each edge.
    const first = Math.floor(scroll / SEGMENT);
    const last = Math.ceil((scroll + WIDTH) / SEGMENT);
    const cave = this.cave;
    g.fillStyle(ROCK, 1).beginPath().moveTo(first * SEGMENT - scroll, 0);
    for (let i = first; i <= last; i++) {
      const n = cave.nodeAt(i);
      g.lineTo(i * SEGMENT - scroll, n.c - n.h);
    }
    g.lineTo(last * SEGMENT - scroll, 0).closePath().fillPath();
    g.beginPath().moveTo(first * SEGMENT - scroll, HEIGHT);
    for (let i = first; i <= last; i++) {
      const n = cave.nodeAt(i);
      g.lineTo(i * SEGMENT - scroll, n.c + n.h);
    }
    g.lineTo(last * SEGMENT - scroll, HEIGHT).closePath().fillPath();
    // Strata inside the rock, then each wall's edge: a wide soft line under a thin bright one.
    this.strokeWalls(g, first, last, 26, 1, NEON.purple, 0.16);
    this.strokeWalls(g, first, last, 11, 1, NEON.purple, 0.3);
    this.strokeWalls(g, first, last, 0, 7, NEON.pink, 0.16);
    this.strokeWalls(g, first, last, 0, 2, NEON.pink, 1);

    for (const o of cave.obstacles) {
      const sx = o.x - scroll;
      if (sx < -SEGMENT || sx > WIDTH + SEGMENT) continue;
      if (o.kind === 'spike') {
        // The base sinks a little into the rock so no seam shows along the wall.
        const into = o.tipY > o.leftY ? -6 : 6;
        g.fillStyle(ROCK, 1).fillTriangle(sx - o.halfW, o.leftY + into, sx + o.halfW, o.rightY + into, sx, o.tipY);
        g.lineStyle(7, NEON.pink, 0.16).lineBetween(sx - o.halfW, o.leftY, sx, o.tipY).lineBetween(sx, o.tipY, sx + o.halfW, o.rightY);
        g.lineStyle(2, NEON.pink, 1).lineBetween(sx - o.halfW, o.leftY, sx, o.tipY).lineBetween(sx, o.tipY, sx + o.halfW, o.rightY);
      } else if (o.kind === 'block') {
        const w = o.halfW * 2;
        const h = o.bottom - o.top;
        g.fillStyle(NEON.orange, 0.15).fillRect(sx - o.halfW - 4, o.top - 4, w + 8, h + 8);
        g.fillStyle(0x2a0e05, 1).fillRect(sx - o.halfW, o.top, w, h);
        g.lineStyle(2, NEON.orange, 1).strokeRect(sx - o.halfW, o.top, w, h);
        g.lineBetween(sx - o.halfW, o.top, sx + o.halfW, o.bottom);
      } else {
        const top = gateTop(o, scroll);
        const w = o.halfW * 2;
        // The rail it slides on shows where it can reach.
        g.lineStyle(2, NEON.green, 0.22).lineBetween(sx, o.minTop, sx, o.maxTop + o.height);
        g.fillStyle(NEON.green, 0.15).fillRect(sx - o.halfW - 4, top - 4, w + 8, o.height + 8);
        g.fillStyle(0x062a14, 1).fillRect(sx - o.halfW, top, w, o.height);
        g.lineStyle(2, NEON.green, 1).strokeRect(sx - o.halfW, top, w, o.height);
        g.fillStyle(NEON.green, 1).fillRect(sx - 3, top + o.height / 2 - 3, 6, 6);
      }
    }

    for (const orb of cave.orbs) {
      if (orb.state !== 'live') continue;
      const sx = orb.x - scroll;
      if (sx > WIDTH + 20) break;
      if (sx < -20) continue;
      const pulse = Math.sin(time / 160 + orb.x * 0.04);
      fg.fillStyle(NEON.yellow, 0.2).fillCircle(sx, orb.y, 10 + pulse * 1.5);
      fg.fillStyle(NEON.yellow, 1).fillCircle(sx, orb.y, 4.5);
    }

    if (this.alive && this.thrusting) {
      // Engine flame under the tail, pushing the glider up.
      const y = this.glider.y;
      const len = still ? 16 : 12 + Math.random() * 10;
      fg.fillStyle(NEON.orange, 0.85).fillTriangle(PLAYER_X - 16, y + 2, PLAYER_X - 6, y + 4, PLAYER_X - 16, y + 4 + len);
      fg.fillStyle(NEON.yellow, 0.9).fillTriangle(PLAYER_X - 14, y + 3, PLAYER_X - 9, y + 4, PLAYER_X - 14, y + 4 + len * 0.55);
    }

    // Pips under the multiplier: orbs in a row toward the next step.
    const multiplier = multiplierFor(this.tally.streak);
    const lit = multiplier >= MAX_MULTIPLIER ? ORBS_PER_STEP : this.tally.streak % ORBS_PER_STEP;
    for (let i = 0; i < ORBS_PER_STEP; i++) {
      fg.fillStyle(NEON.yellow, i < lit ? 1 : 0.2).fillRect(WIDTH - 20 - (ORBS_PER_STEP - i) * 9 + 3, 34, 6, 4);
    }
  }

  /**
   * Strokes the ceiling and the floor over the nodes `first` to `last`, each pushed `inset` pixels
   * into its rock.
   */
  private strokeWalls(g: Phaser.GameObjects.Graphics, first: number, last: number, inset: number, width: number, color: number, alpha: number): void {
    const scroll = this.scroll;
    g.lineStyle(width, color, alpha);
    for (const side of SIDES) {
      g.beginPath();
      for (let i = first; i <= last; i++) {
        const n = this.cave.nodeAt(i);
        const y = n.c + side * (n.h + inset);
        if (i === first) g.moveTo(i * SEGMENT - scroll, y);
        else g.lineTo(i * SEGMENT - scroll, y);
      }
      g.strokePath();
    }
  }
}
