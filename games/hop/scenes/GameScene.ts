import Phaser from 'phaser';
import {
  CELL,
  DOCK_COLS,
  DOCK_WIDTH,
  GAME_ID,
  GRID_X,
  GRID_Y,
  HEIGHT,
  HOP_MS,
  POINTS_FULL_HOUSE,
  POINTS_STEP,
  START_COL,
  START_LIVES,
  START_ROW,
  TIME_LIMIT,
  WIDTH,
} from '../config';
import {
  buildLanes,
  DIRS,
  type DirName,
  dockAt,
  dockCentre,
  dockPoints,
  freeDocks,
  GRID_W,
  hazardAt,
  hopTarget,
  type Item,
  type Lane,
  moveLanes,
  orbWait,
  submerged,
  sweptAway,
} from '../rules';
import { trophiesFor } from '../../../shared/achievements';
import { ArcadeControls } from '../../../shared/controls';
import { frameSeconds } from '../../../shared/frame';
import { PauseController } from '../../../shared/pause';
import { dailyOutcome, type DailyRun, dailyRunFrom, type Rng } from '../../../shared/rng';
import { endRun, SCENE } from '../../../shared/scenes';
import { noise, tone } from '../../../shared/sfx';
import { bakeTexture, StampLayer } from '../../../shared/stamps';
import { onSwipe } from '../../../shared/touch';
import { burstEmitter, dailyHudLabel, floatText, HUD_STYLE, NEON, showBanner, impact } from '../../../shared/ui';
import type { TROPHIES } from '../trophies';

const { reach, unlock } = trophiesFor<typeof TROPHIES>();

const rowY = (row: number) => GRID_Y + row * CELL;
/** Half the side of the bonus orb's texture: its 14 px glow and a spare pixel. */
const ORB_HALF = 15;

export class GameScene extends Phaser.Scene {
  private lanes: Lane[] = [];
  private docks: boolean[] = [];
  private orbDock = -1;
  private orbUntil = 0;
  /** The daily challenge being played, or null in a normal game. */
  private daily: DailyRun | null = null;
  /** Daily challenge only: the seeded orb schedule, and when (in `elapsed` ms) the next orb is due. */
  private orbRng: Rng | null = null;
  private nextOrbAt = 0;

  /** Player position: x in pixels within the grid (floats while riding), row on the grid. */
  private px = 0;
  private row = START_ROW;
  private hop: { fromX: number; fromRow: number; t: number } | null = null;
  private facing: DirName = 'up';
  private queued: DirName | null = null;
  private alive = true;
  private furthest = START_ROW;

  private score = 0;
  private lives = START_LIVES;
  private level = 1;
  private timeLeft = TIME_LIMIT;
  private elapsed = 0;
  private over = false;
  private busy = false;

  /** Lane backgrounds and docks, under the items. */
  private laneGfx!: Phaser.GameObjects.Graphics;
  /** Logs, turtles, vehicles, docked hoppers and the bonus orb, as Images of baked textures. */
  private items!: StampLayer;
  /** The edge mask and timer bar, above the items. */
  private gfx!: Phaser.GameObjects.Graphics;
  /** The hopper and the lives, as Images of baked textures, above the edge mask. */
  private top!: StampLayer;
  private burst!: Phaser.GameObjects.Particles.ParticleEmitter;
  private scoreText!: Phaser.GameObjects.Text;
  private levelText!: Phaser.GameObjects.Text;
  private controls!: ArcadeControls;
  private pause!: PauseController;

  constructor() {
    super(SCENE.game);
  }

  init(data: { daily?: boolean } = {}): void {
    // Daily challenge: lanes and bonus orbs are seeded from the date, so everyone gets the same game today.
    this.daily = dailyRunFrom(data, GAME_ID);
    this.orbRng = this.daily?.rng('orbs') ?? null;
    this.nextOrbAt = this.orbRng ? orbWait(this.orbRng.next) : 0;
    this.score = 0;
    this.lives = START_LIVES;
    this.level = 1;
    this.elapsed = 0;
    this.over = false;
    this.busy = false;
    this.orbDock = -1;
  }

  create(): void {
    this.cameras.main.fadeIn(250, 5, 5, 13);
    // Explicit depths, because the item Images are made after these Graphics.
    this.laneGfx = this.add.graphics().setDepth(-3);
    this.items = new StampLayer(this, -2);
    this.gfx = this.add.graphics().setDepth(-1);
    this.top = new StampLayer(this, -0.5);
    this.burst = burstEmitter(this, 240, 600);
    const style = HUD_STYLE;
    this.scoreText = this.add.text(WIDTH / 2, 24, '0', style).setOrigin(0.5).setDepth(10);
    this.levelText = this.add.text(WIDTH - 20, 24, '', { ...style, fontSize: '12px' }).setOrigin(1, 0.5).setDepth(10);
    if (this.daily) dailyHudLabel(this, 20, 10, GAME_ID, this.daily, { depth: 10 });

    this.controls = new ArcadeControls(this);
    this.pause = new PauseController(this, this.controls, { canPause: () => !this.over });
    // Swipe to hop in that direction; a tap hops forward. A touch that starts on the pause menu is not a hop.
    onSwipe(this, (d) => this.tryHop(d === 'tap' ? 'up' : d), { threshold: 20, ignore: () => this.pause.isPaused });

    this.startLevel();
  }

  private startLevel(): void {
    // Each level has its own sequence, so its layout does not depend on anything that happened before it.
    this.lanes = buildLanes(this.level, this.daily?.rng(`lanes:${this.level}`).next);
    this.docks = DOCK_COLS.map(() => false);
    this.levelText.setText(`LV ${this.level}`);
    this.resetHopper();
    showBanner(this, `LEVEL ${this.level}`, NEON.cyan, HEIGHT / 2);
  }

  private resetHopper(): void {
    this.px = START_COL * CELL + CELL / 2;
    this.row = START_ROW;
    this.hop = null;
    this.queued = null;
    this.facing = 'up';
    this.alive = true;
    this.busy = false;
    this.furthest = START_ROW;
    this.timeLeft = TIME_LIMIT;
  }

  // ---------------------------------------------------------------- input

  private tryHop(dir: DirName): void {
    if (!this.alive || this.over || this.busy || this.pause.isPaused) return;
    if (this.hop) {
      this.queued = dir;
      return;
    }
    const target = hopTarget(this.px, this.row, dir);
    if (!target) return;
    const dy = DIRS[dir][1];
    this.facing = dir;
    this.hop = { fromX: this.px, fromRow: this.row, t: 0 };
    this.px = target.px;
    this.row = target.row;
    tone({ freq: dy < 0 ? 520 : 420, toFreq: dy < 0 ? 760 : 560, duration: 0.05, type: 'triangle', volume: 0.05 });
    if (this.row < this.furthest) {
      this.furthest = this.row;
      this.addScore(POINTS_STEP);
    }
  }

  // ---------------------------------------------------------------- loop

  update(_time: number, deltaMs: number): void {
    if (this.pause.isPaused) return;
    const dt = frameSeconds(deltaMs);
    this.elapsed += deltaMs;
    for (const name of Object.keys(DIRS) as DirName[]) if (this.controls.justPressed(name)) this.tryHop(name);
    if (this.controls.justPressed('action')) this.tryHop('up');

    moveLanes(this.lanes, dt);
    if (this.orbDock >= 0 && this.elapsed > this.orbUntil) this.orbDock = -1;
    if (this.orbDock < 0 && (this.orbRng ? this.elapsed >= this.nextOrbAt : Math.random() < dt / 9)) this.placeOrb();

    if (this.alive && !this.busy && !this.over) {
      if (this.hop) {
        this.hop.t += deltaMs / HOP_MS;
        if (this.hop.t >= 1) {
          this.hop = null;
          this.land();
          if (this.queued && this.alive && !this.busy) {
            const q = this.queued;
            this.queued = null;
            this.tryHop(q);
          }
        }
      } else {
        this.checkGround(dt);
      }
      this.timeLeft -= dt;
      if (this.timeLeft <= 0 && this.alive && !this.busy) this.die('TIME UP');
    }
    this.render();
  }

  /** Continuous checks while standing: traffic, riding platforms and drifting off the edge. */
  private checkGround(dt: number): void {
    const lane = this.lanes[this.row];
    const hazard = hazardAt(lane, this.px, this.level, this.elapsed);
    if (hazard) {
      this.die(hazard);
    } else if (lane.kind === 'river') {
      this.px += lane.speed * dt;
      if (sweptAway(this.px)) this.die('SWEPT AWAY');
    }
  }

  private land(): void {
    const lane = this.lanes[this.row];
    if (lane.kind === 'goal') {
      this.reachGoal();
      return;
    }
    this.checkGround(0);
  }

  private reachGoal(): void {
    const dock = dockAt(this.px);
    if (dock < 0 || this.docks[dock]) {
      this.die(dock < 0 ? 'BONK' : 'TAKEN');
      return;
    }
    this.docks[dock] = true;
    // Center the hopper in the dock for the celebration.
    this.px = dockCentre(dock);
    const points = dockPoints(this.timeLeft, dock === this.orbDock);
    if (dock === this.orbDock) this.orbDock = -1;
    this.addScore(points);
    unlock('hop.home');
    floatText(this, GRID_X + this.px, rowY(0) + CELL / 2, `+${points}`, NEON.green, 14);
    this.burst.setParticleTint(NEON.green);
    this.burst.explode(24, GRID_X + this.px, rowY(0) + CELL / 2);
    [659, 784, 988].forEach((f, i) => this.time.delayedCall(i * 80, () => tone({ freq: f, duration: 0.1, type: 'triangle', volume: 0.08 })));
    this.busy = true;

    if (this.docks.every(Boolean)) {
      unlock('hop.full');
      this.addScore(POINTS_FULL_HOUSE);
      showBanner(this, `FULL HOUSE\n+${POINTS_FULL_HOUSE}`, NEON.yellow, HEIGHT / 2);
      this.time.delayedCall(1800, () => {
        this.level++;
        reach('hop.level3', this.level);
        this.startLevel();
      });
    } else {
      this.time.delayedCall(600, () => this.resetHopper());
    }
  }

  private placeOrb(): void {
    const free = freeDocks(this.docks);
    if (!free.length) return;
    this.orbDock = this.orbRng ? this.orbRng.pick(free) : Phaser.Utils.Array.GetRandom(free);
    this.orbUntil = this.elapsed + 6000;
    if (this.orbRng) this.nextOrbAt = this.orbUntil + orbWait(this.orbRng.next);
  }

  private die(reason: string): void {
    if (!this.alive) return;
    this.alive = false;
    this.busy = true;
    this.lives--;
    const x = GRID_X + this.px;
    const y = rowY(this.row) + CELL / 2;
    const water = reason === 'SPLASH' || reason === 'SWEPT AWAY';
    this.burst.setParticleTint(water ? NEON.cyan : NEON.pink);
    this.burst.explode(28, x, y);
    floatText(this, x, y - 20, reason, water ? NEON.cyan : NEON.pink, 12);
    impact(this, this.controls, 220, 0.01);
    noise(water ? 0.35 : 0.25, 0.1);
    tone({ freq: 360, toFreq: 60, duration: 0.5, type: 'sawtooth', volume: 0.07 });
    if (this.lives <= 0) {
      this.over = true;
      endRun(this, { gameId: GAME_ID, score: this.score, detail: `REACHED LEVEL ${this.level}`, ...dailyOutcome(this.daily) }, 1400);
      return;
    }
    this.time.delayedCall(1100, () => this.resetHopper());
  }

  private addScore(points: number): void {
    this.score += points;
    reach('hop.score', this.score);
    this.scoreText.setText(this.score.toLocaleString());
  }

  // ---------------------------------------------------------------- render

  private render(): void {
    // Lanes go under the items, and everything after the items (the edge mask, the hopper and
    // the HUD) goes on `gfx` and `top` above them.
    const g = this.laneGfx.clear();
    const gx = GRID_X;
    this.items.begin();

    for (const lane of this.lanes) {
      const y = rowY(lane.row);
      if (lane.kind === 'river') {
        g.fillStyle(0x061a3a, 1).fillRect(gx, y, GRID_W, CELL);
        // Drifting wave marks.
        g.lineStyle(1, NEON.blue, 0.35);
        for (let i = 0; i < 8; i++) {
          const wx = gx + ((i * 110 + lane.speed * this.elapsed * 0.0004 * 60) % GRID_W + GRID_W) % GRID_W;
          g.lineBetween(wx, y + 14 + (i % 3) * 10, wx + 16, y + 14 + (i % 3) * 10);
        }
      } else if (lane.kind === 'road') {
        g.fillStyle(0x0c0c18, 1).fillRect(gx, y, GRID_W, CELL);
        g.lineStyle(2, NEON.yellow, 0.25);
        for (let x = 0; x < GRID_W; x += 48) g.lineBetween(gx + x + 8, y + CELL, gx + x + 28, y + CELL);
      } else if (lane.kind === 'safe') {
        g.fillStyle(0x1a0f33, 1).fillRect(gx, y, GRID_W, CELL);
        g.lineStyle(1, NEON.purple, 0.5).strokeRect(gx, y, GRID_W, CELL);
      } else {
        // Goal bank with docks.
        g.fillStyle(0x0b2a1c, 1).fillRect(gx, y, GRID_W, CELL);
        DOCK_COLS.forEach((c, i) => {
          const dx = gx + c * CELL;
          g.fillStyle(0x061a3a, 1).fillRect(dx, y + 6, DOCK_WIDTH * CELL, CELL - 6);
          g.lineStyle(2, NEON.green, 0.8).strokeRect(dx, y + 6, DOCK_WIDTH * CELL, CELL - 6);
          if (this.docks[i]) this.stampHopper(this.items, dx + CELL, y + CELL / 2 + 3, 'up', NEON.green, 1);
          else if (i === this.orbDock && Math.floor(this.elapsed / 200) % 2 === 0) {
            const key = bakeTexture(this, 'hop-orb', ORB_HALF * 2, ORB_HALF * 2, (o) => {
              o.fillStyle(NEON.pink, 0.25).fillCircle(ORB_HALF, ORB_HALF, 14);
              o.fillStyle(NEON.pink, 1).fillCircle(ORB_HALF, ORB_HALF, 6);
            });
            this.items.stamp(key, dx + CELL - ORB_HALF, y + CELL / 2 + 3 - ORB_HALF);
          }
        });
      }

      for (const it of lane.items) {
        const x = gx + it.x;
        if (x > gx + GRID_W || x + it.w < gx) continue;
        this.stampItem(lane, it, x, y);
      }
    }
    this.items.end();
    this.drawTop();
  }

  private drawTop(): void {
    const g = this.gfx.clear();
    const gx = GRID_X;
    // Hide anything that slid past the grid edges.
    g.fillStyle(NEON.bg, 1).fillRect(0, GRID_Y, gx, rowY(11) - GRID_Y).fillRect(gx + GRID_W, GRID_Y, WIDTH - gx - GRID_W, rowY(11) - GRID_Y);
    this.top.begin();

    if (this.alive || this.busy) {
      let x = this.px;
      let y = rowY(this.row) + CELL / 2;
      let scale = 1;
      if (this.hop) {
        const t = Math.min(this.hop.t, 1);
        x = Phaser.Math.Linear(this.hop.fromX, this.px, t);
        y = Phaser.Math.Linear(rowY(this.hop.fromRow), rowY(this.row), t) + CELL / 2;
        scale = 1 + Math.sin(t * Math.PI) * 0.25;
      }
      if (this.alive) this.stampHopper(this.top, GRID_X + x, y, this.facing, NEON.cyan, 1, scale);
    }

    // Timer bar.
    const frac = Phaser.Math.Clamp(this.timeLeft / TIME_LIMIT, 0, 1);
    const barY = rowY(11) + 8;
    g.fillStyle(0x1a1a33, 1).fillRect(gx, barY, GRID_W, 8);
    g.fillStyle(frac > 0.3 ? NEON.green : NEON.pink, 1).fillRect(gx, barY, GRID_W * frac, 8);
    // Lives, capped so the icons never run into the score.
    // The daily label takes the left of the HUD, so the lives sit further right beside it.
    const livesX = this.daily ? 205 : 150;
    for (let i = 0; i < Math.min(this.lives, 5); i++) this.stampHopper(this.top, livesX + i * 30, 24, 'up', NEON.cyan, 0.55);
    this.top.end();
  }

  /**
   * Places a lane item, with its top-left at (x, y), from textures baked once per kind, width and
   * direction: the items move every frame, and a Graphics would rebuild every rounded rect and circle.
   */
  private stampItem(lane: Lane, it: Item, x: number, y: number): void {
    const goingRight = lane.speed > 0;
    const w = it.w;
    switch (lane.item) {
      case 'log': {
        // The glow spills 2 px past each end.
        const key = bakeTexture(this, `hop-log-${w}`, w + 4, CELL, (g) => {
          g.fillStyle(NEON.purple, 0.2).fillRoundedRect(0, 6, w + 4, CELL - 12, 10);
          g.fillStyle(0x2b1650, 1).fillRoundedRect(2, 8, w, CELL - 16, 9);
          g.lineStyle(2, NEON.purple, 1).strokeRoundedRect(2, 8, w, CELL - 16, 9);
          for (let i = 1; i < w / CELL; i++) g.lineBetween(2 + i * CELL, 14, 2 + i * CELL, CELL - 14);
        });
        this.items.stamp(key, x - 2, y);
        break;
      }
      case 'turtle': {
        const under = submerged(it, this.level, this.elapsed);
        const warn = this.level >= 2 && Math.sin(this.elapsed / 900 + it.phase) > 0.45;
        const look = under ? 'under' : warn ? 'warn' : 'up';
        const key = bakeTexture(this, `hop-turtle-${look}-${goingRight ? 'r' : 'l'}`, CELL, CELL, (g) => {
          const c = CELL / 2;
          if (under) {
            g.lineStyle(1, NEON.green, 0.3).strokeCircle(c, c, 12);
            return;
          }
          g.fillStyle(NEON.green, warn ? 0.45 : 0.9).fillCircle(c, c, 16);
          g.lineStyle(2, 0x0b2a1c, 1).strokeCircle(c, c, 9);
          g.fillStyle(NEON.green, 1).fillCircle(c + (goingRight ? 17 : -17), c, 5);
        });
        for (let i = 0; i < w / CELL; i++) this.items.stamp(key, x + i * CELL, y);
        break;
      }
      default: {
        const kind = lane.item ?? 'car';
        const key = bakeTexture(this, `hop-${kind}-${w}-${goingRight ? 'r' : 'l'}`, w, CELL, (g) => {
          const color = kind === 'truck' ? NEON.orange : kind === 'racer' ? NEON.pink : NEON.yellow;
          const top = 9;
          const h = CELL - 18;
          g.fillStyle(color, 0.2).fillRoundedRect(0, top - 3, w, h + 6, 8);
          g.fillStyle(0x140a1e, 1).fillRoundedRect(3, top, w - 6, h, 6);
          g.lineStyle(2, color, 1).strokeRoundedRect(3, top, w - 6, h, 6);
          // Headlights point the way it's driving.
          const hx = goingRight ? w - 8 : 8;
          g.fillStyle(0xffffff, 1).fillCircle(hx, top + 6, 3).fillCircle(hx, top + h - 6, 3);
          if (kind === 'truck') g.lineBetween(goingRight ? w - 22 : 22, top + 3, goingRight ? w - 22 : 22, top + h - 3);
        });
        this.items.stamp(key, x, y);
      }
    }
  }

  /**
   * Places a hopper centred on (x, y), from a texture baked once per facing, color and `size` (the
   * scale it is drawn at): a Graphics would rebuild its circles every frame. `scale` then stretches
   * that texture, for the swell of a hop.
   */
  private stampHopper(layer: StampLayer, x: number, y: number, facing: DirName, color: number, size: number, scale = 1): void {
    // The glow reaches 20 px from the centre at full size; one spare pixel keeps its soft edge whole.
    const half = Math.ceil(20 * size) + 1;
    const key = bakeTexture(this, `hop-hopper-${facing}-${color}-${size}`, half * 2, half * 2, (g) => this.drawHopper(g, half, half, facing, color, size));
    layer.stamp(key, x - half * scale, y - half * scale).setScale(scale);
  }

  /** The hopper: a rounded diamond with eyes looking where it's headed. */
  private drawHopper(g: Phaser.GameObjects.Graphics, x: number, y: number, facing: DirName, color: number, scale: number): void {
    const r = 15 * scale;
    const pts = [
      new Phaser.Math.Vector2(x, y - r),
      new Phaser.Math.Vector2(x + r, y),
      new Phaser.Math.Vector2(x, y + r),
      new Phaser.Math.Vector2(x - r, y),
    ];
    g.fillStyle(color, 0.25).fillCircle(x, y, r + 5);
    g.fillStyle(color, 1).fillPoints(pts, true);
    const [dx, dy] = DIRS[facing];
    const ex = dx * 4 * scale;
    const ey = dy * 4 * scale;
    const px = -dy * 5 * scale;
    const py = dx * 5 * scale;
    g.fillStyle(NEON.bg, 1)
      .fillCircle(x + ex + px, y + ey + py, 2.5 * scale)
      .fillCircle(x + ex - px, y + ey - py, 2.5 * scale);
  }
}
