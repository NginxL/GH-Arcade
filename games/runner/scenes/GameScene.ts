import Phaser from 'phaser';
import {
  ACCELERATION,
  COIN_POINTS,
  COIN_STREAK_MS,
  COYOTE_MS,
  DIVE_VELOCITY,
  DOUBLE_JUMP_VELOCITY,
  GAME_ID,
  GRAVITY,
  GROUND_Y,
  HEIGHT,
  HUD_REFRESH_MS,
  JUMP_BUFFER_MS,
  JUMP_CUT,
  JUMP_VELOCITY,
  MAX_SPEED,
  PLAYER_H,
  PLAYER_W,
  PLAYER_X,
  SLIDE_H,
  START_SPEED,
  TOUCH_SLIDE_MS,
  WIDTH,
} from '../config';
import { nextPlacement, type Piece, speedAtDistance } from '../patterns';
import {
  type Block,
  type Coin,
  type Drone,
  DRONE_BOTTOM,
  DRONE_H,
  droneOverhead,
  type Gap,
  gapUnder,
  hitsGapWall,
  hitsObstacle,
  landsOnGround,
  metresRun,
  playerBox,
  runScore,
  touchesCoin,
  undoesHop,
} from '../rules';
import { getHighScore, trophiesFor } from '../../../shared/achievements';
import { ArcadeControls } from '../../../shared/controls';
import { frameSeconds } from '../../../shared/frame';
import { PauseController } from '../../../shared/pause';
import { dailyOutcome, type DailyRun, dailyRunFrom, type Rng } from '../../../shared/rng';
import { endRun, SCENE } from '../../../shared/scenes';
import { helpKeys } from '../../../shared/settings';
import { noise, tone } from '../../../shared/sfx';
import { bakeTexture, StampLayer } from '../../../shared/stamps';
import { isTouchDevice } from '../../../shared/touch';
import { burstEmitter, dailyHudLabel, fadeInScene, floatText, hex, HUD_LABEL_STYLE, HUD_STYLE, impact, NEON, neonText, reducedMotion, sparkTexture } from '../../../shared/ui';
import type { TROPHIES } from '../trophies';

const { addCounter, reach } = trophiesFor<typeof TROPHIES>();

const sunFrom = Phaser.Display.Color.ValueToColor(NEON.yellow);
const sunTo = Phaser.Display.Color.ValueToColor(NEON.pink);
const SUN_BAND_COLORS = Array.from({ length: 12 }, (_, i) => {
  const color = Phaser.Display.Color.Interpolate.ColorWithColor(sunFrom, sunTo, 11, i);
  return Phaser.Display.Color.GetColor(color.r, color.g, color.b);
});

/** Room around a drone texture for its glow, which spills 4 px past the drone. */
const DRONE_PAD = 4;
/** Width of the runner's body while sliding. */
const SLIDE_W = PLAYER_H * 0.9;

interface Building {
  x: number;
  w: number;
  h: number;
  windows: number[];
}

export class GameScene extends Phaser.Scene {
  /** Distance scrolled so far, in world pixels. Screen x = worldX - distance + PLAYER_X. */
  private distance = 0;
  private speed = START_SPEED;
  private nextPatternAt = 0;
  /** The daily challenge being played, or null in a normal game. */
  private daily: DailyRun | null = null;
  /** Daily challenge only: the seeded generator the course is laid out from. */
  private courseRng: Rng | null = null;
  private blocks: Block[] = [];
  private drones: Drone[] = [];
  private gaps: Gap[] = [];
  private coins: Coin[] = [];
  private coinsTaken = 0;
  /** Points from coins picked up in quick succession, shown as one "+N" popup when the streak ends. */
  private coinStreak = { points: 0, x: 0, y: 0, at: 0 };
  private hudAt = -Infinity;

  private y = GROUND_Y;
  private vy = 0;
  private grounded = true;
  private jumpsLeft = 2;
  private coyote = 0;
  private jumpBuffer = 0;
  private jumpHeld = false;
  private sliding = false;
  private touchSlide = 0;
  private alive = true;
  private runPhase = 0;
  private elapsed = 0;

  private far: Building[] = [];
  private mid: Building[] = [];
  private gfx!: Phaser.GameObjects.Graphics;
  /** Drones and the runner's body are baked textures: a Graphics would rebuild their rounded rects every frame. */
  private droneLayer!: StampLayer;
  /** Coins and the runner's legs, above the drones. */
  private fg!: Phaser.GameObjects.Graphics;
  private runnerLayer!: StampLayer;
  private burst!: Phaser.GameObjects.Particles.ParticleEmitter;
  private trail!: Phaser.GameObjects.Particles.ParticleEmitter;
  private distText!: Phaser.GameObjects.Text;
  private coinText!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;
  private controls!: ArcadeControls;
  private pause!: PauseController;
  private pointerStartY: number | null = null;
  /** When the current touch began (on the run's clock) and whether the runner was on the ground then. */
  private touchAt = 0;
  private touchOnGround = false;

  constructor() {
    super(SCENE.game);
  }

  init(data: { daily?: boolean } = {}): void {
    // Daily challenge: the course is seeded from the date, so everyone runs the same one today.
    this.daily = dailyRunFrom(data, GAME_ID);
    this.courseRng = this.daily?.rng() ?? null;
    this.distance = 0;
    this.speed = START_SPEED;
    this.nextPatternAt = WIDTH;
    this.blocks = [];
    this.drones = [];
    this.gaps = [];
    this.coins = [];
    this.coinsTaken = 0;
    this.coinStreak = { points: 0, x: 0, y: 0, at: 0 };
    this.hudAt = -Infinity;
    this.y = GROUND_Y;
    this.vy = 0;
    this.grounded = true;
    this.jumpsLeft = 2;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.jumpHeld = false;
    this.sliding = false;
    this.touchSlide = 0;
    this.alive = true;
    this.elapsed = 0;
  }

  create(): void {
    fadeInScene(this);
    this.far = this.makeSkyline(18, 60, 180);
    this.mid = this.makeSkyline(12, 90, 260);
    // Explicit depths, because the layers' Images are made after these Graphics: the scene and
    // obstacles, then drones, then coins and legs, then the runner's body.
    this.gfx = this.add.graphics().setDepth(-4);
    this.droneLayer = new StampLayer(this, -3);
    this.fg = this.add.graphics().setDepth(-2);
    this.runnerLayer = new StampLayer(this, -1);
    this.burst = burstEmitter(this, 280, 600);
    this.trail = this.add
      .particles(0, 0, sparkTexture(this), {
        lifespan: 300,
        speedX: { min: -260, max: -140 },
        speedY: { min: -20, max: 20 },
        scale: { start: 0.8, end: 0 },
        alpha: { start: 0.5, end: 0 },
        tint: NEON.cyan,
        frequency: 30,
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(5);

    const style = HUD_STYLE;
    this.distText = this.add.text(WIDTH / 2, 24, '0m', style).setOrigin(0.5).setDepth(100);
    this.coinText = this.add.text(WIDTH - 20, 24, '0', { ...style, fontSize: '12px', color: hex(NEON.yellow) }).setOrigin(1, 0.5).setDepth(100);
    // Under the distance: the best score, or the daily challenge's label.
    if (this.daily) dailyHudLabel(this, WIDTH / 2, 43, GAME_ID, this.daily, { align: 'center', depth: 100 });
    else this.add.text(WIDTH / 2, 48, `BEST ${getHighScore(GAME_ID).toLocaleString()}`, HUD_LABEL_STYLE).setOrigin(0.5).setDepth(100);
    const hint = isTouchDevice()
      ? 'TAP TO JUMP   SWIPE DOWN TO SLIDE'
      : `TAP / ${helpKeys('action', 'SPACE').toUpperCase()} TO JUMP   SWIPE DOWN / ${helpKeys(['down', 'alt'], '↓').toUpperCase()} TO SLIDE`;
    this.hint = neonText(this, WIDTH / 2, 200, hint, 12, NEON.white).setDepth(100);
    this.tweens.add({ targets: this.hint, alpha: 0, delay: 2500, duration: 800 });

    this.controls = new ArcadeControls(this);
    this.pause = new PauseController(this, this.controls, { canPause: () => this.alive });
    this.bindTouch();
  }

  private makeSkyline(count: number, minH: number, maxH: number): Building[] {
    const out: Building[] = [];
    let x = 0;
    for (let i = 0; i < count; i++) {
      const w = Phaser.Math.Between(50, 110);
      const h = Phaser.Math.Between(minH, maxH);
      out.push({ x, w, h, windows: Array.from({ length: 12 }, () => (Math.random() < 0.35 ? 1 : 0)) });
      x += w + Phaser.Math.Between(4, 20);
    }
    return out;
  }

  private bindTouch(): void {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.pause.isPaused) return;
      this.pointerStartY = p.y;
      this.touchAt = this.elapsed;
      this.touchOnGround = this.grounded || this.coyote > 0;
      this.queueJump();
      this.jumpHeld = true;
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (this.pointerStartY === null || !p.isDown) return;
      if (p.y - this.pointerStartY > 40) {
        this.pointerStartY = null;
        this.jumpHeld = false;
        this.touchSlide = TOUCH_SLIDE_MS;
        // A quick swipe meant "slide", not "jump then slide": put the runner back on the ground.
        if (!this.grounded && undoesHop(this.elapsed - this.touchAt, this.touchOnGround, this.jumpsLeft, gapUnder(this.distance, this.gaps))) {
          this.y = GROUND_Y;
          this.vy = 0;
          this.grounded = true;
          this.jumpsLeft = 2;
        }
        this.jumpBuffer = 0;
        this.dive();
      }
    });
    const release = () => {
      this.pointerStartY = null;
      this.jumpHeld = false;
    };
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);
  }

  // ---------------------------------------------------------------- input

  private queueJump(): void {
    this.jumpBuffer = JUMP_BUFFER_MS;
  }

  private tryJump(): void {
    if (this.jumpBuffer <= 0 || !this.alive) return;
    const canGroundJump = this.grounded || this.coyote > 0;
    if (canGroundJump) {
      this.vy = -JUMP_VELOCITY;
      this.jumpsLeft = 1;
      this.jumpBuffer = 0;
      this.grounded = false;
      this.coyote = 0;
      this.sliding = false;
      this.touchSlide = 0;
      this.burst.setParticleTint(NEON.purple);
      this.burst.explode(6, PLAYER_X, GROUND_Y);
      tone({ freq: 330, toFreq: 660, duration: 0.1, type: 'triangle', volume: 0.07 });
    } else if (this.jumpsLeft > 0) {
      this.vy = -DOUBLE_JUMP_VELOCITY;
      this.jumpsLeft = 0;
      this.jumpBuffer = 0;
      this.burst.setParticleTint(NEON.cyan);
      this.burst.explode(10, PLAYER_X, this.y - PLAYER_H / 2);
      tone({ freq: 520, toFreq: 1040, duration: 0.1, type: 'triangle', volume: 0.07 });
    }
  }

  private dive(): void {
    if (!this.grounded && this.vy < DIVE_VELOCITY) {
      this.vy = DIVE_VELOCITY;
      noise(0.08, 0.04);
    }
  }

  // ---------------------------------------------------------------- loop

  update(_time: number, deltaMs: number): void {
    if (this.pause.isPaused) return;
    const dt = frameSeconds(deltaMs);
    this.elapsed += deltaMs;
    if (this.alive) {
      const c = this.controls;
      if (c.justPressed('action') || c.justPressed('up')) this.queueJump();
      const holdingJump = c.isDown('action') || c.isDown('up') || this.jumpHeld;
      const wantsSlide = c.isDown('down') || c.isDown('alt') || this.touchSlide > 0;
      if ((c.justPressed('down') || c.justPressed('alt')) && !this.grounded) this.dive();

      this.speed = Math.min(MAX_SPEED, this.speed + ACCELERATION * dt);
      this.distance += this.speed * dt;
      this.spawnPatterns();

      this.jumpBuffer -= deltaMs;
      this.coyote -= deltaMs;
      this.touchSlide -= deltaMs;
      this.tryJump();

      // Variable jump height: let go early for a short hop.
      if (!holdingJump && this.vy < 0) this.vy *= Math.pow(JUMP_CUT, dt * 12);
      this.vy += GRAVITY * dt;
      const prevY = this.y;
      this.y += this.vy * dt;

      const overGap = gapUnder(this.distance, this.gaps);
      if (landsOnGround(overGap, prevY, this.y, this.vy)) {
        if (!this.grounded) this.land();
        this.y = GROUND_Y;
        this.vy = 0;
        this.grounded = true;
        this.jumpsLeft = 2;
        this.coyote = COYOTE_MS;
      } else if (this.grounded && (overGap || this.y < GROUND_Y)) {
        this.grounded = false;
      }
      // Stay ducked while a drone is still overhead, so letting go a moment early isn't fatal.
      this.sliding = this.grounded && (wantsSlide || (this.sliding && droneOverhead(this.distance, this.drones)));
      if (this.sliding && Math.floor(this.elapsed / 90) !== Math.floor((this.elapsed - deltaMs) / 90)) noise(0.05, 0.015);

      this.collectCoins();
      const hit = hitsObstacle(playerBox(this.distance, this.y, this.sliding), this.blocks, this.drones);
      if (this.y > HEIGHT + 60 || hitsGapWall(overGap, this.y) || hit) this.die();
      this.runPhase += dt * (this.speed / 40);
      this.trail.setPosition(PLAYER_X - 8, this.y - (this.sliding ? SLIDE_H : PLAYER_H) / 2);
      this.updateHud();
    }
    this.cull();
    this.render();
  }

  private land(): void {
    this.burst.setParticleTint(NEON.purple);
    this.burst.explode(8, PLAYER_X, GROUND_Y);
    tone({ freq: 160, duration: 0.05, type: 'square', volume: 0.04 });
  }

  /** Lays out the next pattern once the previous one has scrolled far enough. */
  private spawnPatterns(): void {
    const ahead = WIDTH + 200;
    while (this.nextPatternAt < this.distance + ahead) {
      const start = this.nextPatternAt;
      // A daily course is the same for everyone: it uses the seeded generator, and the speed the
      // runner has when a pattern comes up is worked out from where the pattern starts instead of
      // read from this run (which varies a little with the frame rate).
      const { pattern, stretch, gap } = this.courseRng
        ? nextPlacement(speedAtDistance(start - ahead), this.courseRng.next)
        : nextPlacement(this.speed);
      for (const piece of pattern.pieces) this.place(piece, start + piece.x * stretch);
      this.nextPatternAt = start + pattern.length * stretch + gap;
    }
  }

  private place(p: Piece, x: number): void {
    switch (p.kind) {
      case 'block':
        this.blocks.push({ x, w: p.w, h: p.h });
        break;
      case 'drone':
        this.drones.push({ x, w: p.w });
        break;
      case 'gap':
        this.gaps.push({ x, w: p.w });
        break;
      case 'coins':
        for (let i = 0; i < p.count; i++) {
          const t = p.count === 1 ? 0.5 : i / (p.count - 1);
          const lift = p.arc ? Math.sin(t * Math.PI) * p.arc : 0;
          this.coins.push({ x: x + i * 34, y: GROUND_Y - p.y - lift, taken: false });
        }
        break;
    }
  }

  private collectCoins(): void {
    const p = playerBox(this.distance, this.y, this.sliding);
    for (const c of this.coins) {
      if (c.taken) continue;
      if (touchesCoin(p, c)) {
        c.taken = true;
        this.coinsTaken++;
        addCounter('runner.coins');
        reach('runner.coins', this.coinsTaken);
        const sx = c.x - this.distance + PLAYER_X;
        this.burst.setParticleTint(NEON.yellow);
        this.burst.explode(6, sx, c.y);
        this.coinStreak = { points: this.coinStreak.points + COIN_POINTS, x: sx, y: c.y - 12, at: this.elapsed };
        tone({ freq: 1320, toFreq: 1760, duration: 0.06, type: 'square', volume: 0.035 });
      }
    }
    // One popup for a whole row of coins instead of a new Text object per coin.
    if (this.coinStreak.points > 0 && this.elapsed - this.coinStreak.at > COIN_STREAK_MS) {
      floatText(this, this.coinStreak.x, this.coinStreak.y, `+${this.coinStreak.points}`, NEON.yellow, 10);
      this.coinStreak.points = 0;
    }
  }

  private cull(): void {
    const behind = this.distance - PLAYER_X - 200;
    this.blocks = this.blocks.filter((b) => b.x + b.w > behind);
    this.drones = this.drones.filter((d) => d.x + d.w > behind);
    this.gaps = this.gaps.filter((g) => g.x + g.w > behind);
    this.coins = this.coins.filter((c) => c.x > behind && !c.taken);
  }

  private get score(): number {
    return runScore(this.distance, this.coinsTaken);
  }

  private die(): void {
    this.alive = false;
    this.trail.stop();
    this.burst.setParticleTint(NEON.cyan);
    this.burst.explode(40, PLAYER_X, Math.min(this.y, GROUND_Y) - PLAYER_H / 2);
    impact(this, this.controls, 300, 0.012);
    if (!reducedMotion()) this.cameras.main.flash(180, 255, 46, 151);
    noise(0.5, 0.12);
    tone({ freq: 400, toFreq: 50, duration: 0.7, type: 'sawtooth', volume: 0.08 });
    const metres = metresRun(this.distance);
    endRun(this, { gameId: GAME_ID, score: this.score, detail: `${metres}m   ${this.coinsTaken} COINS`, ...dailyOutcome(this.daily) }, 1300);
  }

  // ---------------------------------------------------------------- render

  private render(): void {
    const g = this.gfx.clear();
    const d = this.distance;

    // Sky gradient bands and a striped synthwave sun.
    g.fillStyle(0x1a0830, 1).fillRect(0, 0, WIDTH, GROUND_Y);
    g.fillStyle(0x2a0c3e, 1).fillRect(0, GROUND_Y - 240, WIDTH, 240);
    const sunX = WIDTH * 0.68;
    const sunY = GROUND_Y - 150;
    for (let i = 0; i < 12; i++) {
      const yy = sunY - 110 + i * 18;
      if (i > 5 && i % 2 === 1) continue;
      const half = Math.sqrt(Math.max(0, 110 * 110 - (yy + 7 - sunY) ** 2));
      g.fillStyle(SUN_BAND_COLORS[i], 0.85).fillRect(sunX - half, yy, half * 2, 14);
    }

    this.drawSkyline(g, this.far, d * 0.12, 0x2b1250, false);
    this.drawSkyline(g, this.mid, d * 0.35, 0x140828, true);

    // Ground with scrolling perspective grid, and gaps cut out of it.
    g.fillStyle(0x0b0418, 1).fillRect(0, GROUND_Y, WIDTH, HEIGHT - GROUND_Y);
    g.lineStyle(1, NEON.pink, 0.35);
    for (let i = 0; i < 6; i++) {
      const yy = GROUND_Y + ((i * i * 4 + (d * 0.05) % 4) | 0) + i * 8;
      if (yy < HEIGHT) g.lineBetween(0, yy, WIDTH, yy);
    }
    const spacing = 60;
    const offset = d % spacing;
    for (let x = -offset - spacing * 6; x < WIDTH + spacing * 6; x += spacing) {
      const vanishX = WIDTH / 2 + (x - WIDTH / 2) * 0.15;
      g.lineBetween(vanishX, GROUND_Y, x + (x - WIDTH / 2) * 1.5, HEIGHT);
    }
    for (const gap of this.gaps) {
      const sx = gap.x - d + PLAYER_X;
      g.fillStyle(0x05050d, 1).fillRect(sx, GROUND_Y - 1, gap.w, HEIGHT - GROUND_Y + 1);
      g.lineStyle(2, NEON.pink, 0.9).lineBetween(sx, GROUND_Y, sx, HEIGHT).lineBetween(sx + gap.w, GROUND_Y, sx + gap.w, HEIGHT);
    }
    g.lineStyle(6, NEON.pink, 0.15).lineBetween(0, GROUND_Y, WIDTH, GROUND_Y);
    g.lineStyle(2, NEON.pink, 1);
    // Draw the floor edge in segments so the gaps stay open.
    let cursor = 0;
    for (const gap of [...this.gaps].sort((a, b) => a.x - b.x)) {
      const sx = gap.x - d + PLAYER_X;
      if (sx > cursor) g.lineBetween(cursor, GROUND_Y, Math.min(sx, WIDTH), GROUND_Y);
      cursor = Math.max(cursor, sx + gap.w);
    }
    if (cursor < WIDTH) g.lineBetween(cursor, GROUND_Y, WIDTH, GROUND_Y);

    for (const b of this.blocks) {
      const sx = b.x - d + PLAYER_X;
      g.fillStyle(NEON.orange, 0.15).fillRect(sx - 4, GROUND_Y - b.h - 4, b.w + 8, b.h + 4);
      g.fillStyle(0x2a0e05, 1).fillRect(sx, GROUND_Y - b.h, b.w, b.h);
      g.lineStyle(2, NEON.orange, 1).strokeRect(sx, GROUND_Y - b.h, b.w, b.h);
      g.lineBetween(sx, GROUND_Y - b.h, sx + b.w, GROUND_Y);
    }

    // Blinking warning lights.
    const lights = Math.floor(this.elapsed / 200) % 2 === 0;
    this.droneLayer.begin();
    for (const dr of this.drones) {
      const sx = dr.x - d + PLAYER_X;
      const bob = Math.sin(this.elapsed / 150 + dr.x) * 2;
      const top = DRONE_BOTTOM - DRONE_H + bob;
      this.droneLayer.stamp(this.droneTexture(dr.w, lights), sx - DRONE_PAD, top - DRONE_PAD);
      // Thin laser under the drone to show the danger zone.
      g.lineStyle(1, NEON.green, 0.35).lineBetween(sx + 6, DRONE_BOTTOM + bob + 3, sx + dr.w - 6, DRONE_BOTTOM + bob + 3);
    }
    this.droneLayer.end();

    const fg = this.fg.clear();
    for (const c of this.coins) {
      const sx = c.x - d + PLAYER_X;
      const squash = Math.abs(Math.sin(this.elapsed / 180 + c.x * 0.05));
      fg.fillStyle(NEON.yellow, 0.2).fillCircle(sx, c.y, 11);
      fg.fillStyle(NEON.yellow, 1).fillEllipse(sx, c.y, 4 + 10 * squash, 14);
    }

    this.runnerLayer.begin();
    if (this.alive) this.drawRunner(fg);
    this.runnerLayer.end();
  }

  /** A drone of width `w`, with its warning lights on or off, baked once. */
  private droneTexture(w: number, lights: boolean): string {
    return bakeTexture(this, `runner-drone-${w}-${lights ? 'on' : 'off'}`, w + DRONE_PAD * 2, DRONE_H + DRONE_PAD * 2, (g) => {
      const o = DRONE_PAD;
      g.fillStyle(NEON.green, 0.15).fillRoundedRect(0, 0, w + 8, DRONE_H + 8, 8);
      g.fillStyle(0x062a14, 1).fillRoundedRect(o, o, w, DRONE_H, 6);
      g.lineStyle(2, NEON.green, 1).strokeRoundedRect(o, o, w, DRONE_H, 6);
      if (lights) g.fillStyle(NEON.pink, 1).fillCircle(o + 10, o + DRONE_H / 2, 3).fillCircle(o + w - 10, o + DRONE_H / 2, 3);
    });
  }

  private drawSkyline(g: Phaser.GameObjects.Graphics, buildings: Building[], scroll: number, color: number, windows: boolean): void {
    const total = buildings.reduce((sum, b) => Math.max(sum, b.x + b.w), 0) + 20;
    for (const b of buildings) {
      const x = ((b.x - scroll) % total + total) % total - 60;
      g.fillStyle(color, 1).fillRect(x, GROUND_Y - b.h, b.w, b.h);
      if (windows) {
        g.lineStyle(1, NEON.purple, 0.5).strokeRect(x, GROUND_Y - b.h, b.w, b.h);
        b.windows.forEach((on, i) => {
          if (!on) return;
          const wx = x + 8 + (i % 3) * ((b.w - 16) / 3);
          const wy = GROUND_Y - b.h + 12 + Math.floor(i / 3) * 22;
          if (wy < GROUND_Y - 10) g.fillStyle(i % 2 ? NEON.cyan : NEON.pink, 0.55).fillRect(wx, wy, 8, 10);
        });
      }
    }
  }

  /** The runner: legs on `g`, and the body from a texture baked once, on the layer above. */
  private drawRunner(g: Phaser.GameObjects.Graphics): void {
    const x = PLAYER_X;
    const y = this.y;
    if (this.sliding) {
      const w = SLIDE_W;
      const key = bakeTexture(this, 'runner-slide', Math.ceil(w + 8), SLIDE_H + 8, (t) => {
        t.fillStyle(NEON.cyan, 0.18).fillRoundedRect(0, 0, w + 8, SLIDE_H + 8, 10);
        t.fillStyle(NEON.cyan, 1).fillRoundedRect(4, 4, w, SLIDE_H, 9);
        t.fillStyle(NEON.bg, 1).fillRoundedRect(w - 10, 9, 10, 6, 2);
      });
      this.runnerLayer.stamp(key, x - w / 2 - 4, y - SLIDE_H - 4);
      return;
    }
    const top = y - PLAYER_H;
    // Legs scissor while running; tucked in the air.
    const swing = this.grounded ? Math.sin(this.runPhase) * 9 : 5;
    g.lineStyle(5, NEON.purple, 1);
    g.lineBetween(x - 4, y - 16, x - 4 + swing, y);
    g.lineBetween(x + 4, y - 16, x + 4 - swing, y);
    const key = bakeTexture(this, 'runner-stand', PLAYER_W + 8, PLAYER_H - 10, (t) => {
      const cx = PLAYER_W / 2 + 4;
      t.fillStyle(NEON.cyan, 0.18).fillRoundedRect(0, 0, PLAYER_W + 8, PLAYER_H - 10, 12);
      t.fillStyle(NEON.cyan, 1).fillRoundedRect(4, 4, PLAYER_W, PLAYER_H - 16, 10);
      // Visor.
      t.fillStyle(NEON.bg, 1).fillRoundedRect(cx + 1, 11, 11, 7, 2);
      t.fillStyle(NEON.pink, 1).fillRect(cx + 3, 13, 7, 3);
    });
    this.runnerLayer.stamp(key, x - PLAYER_W / 2 - 4, top - 4);
  }

  private updateHud(): void {
    const metres = metresRun(this.distance);
    reach('runner.1k', metres);
    reach('runner.3k', metres);
    // Changing a Text redraws and re-uploads its canvas, and the distance changes most frames at
    // speed, so the HUD refreshes a few times a second instead.
    if (this.elapsed - this.hudAt < HUD_REFRESH_MS) return;
    this.hudAt = this.elapsed;
    this.distText.setText(`${metres}m`);
    this.coinText.setText(`COINS ${this.coinsTaken}`);
  }
}
