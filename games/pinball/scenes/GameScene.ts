import Phaser from 'phaser';
import {
  BALL_R,
  BALL_SAVE_TIME,
  BALLS,
  BUMPER_KICK,
  FLIPPER_LEN,
  FLIPPER_R,
  FLIPPER_REST,
  FLIPPER_SPEED,
  FLIPPER_UP,
  GAME_ID,
  GRAVITY,
  HEIGHT,
  LAUNCH_MAX,
  LAUNCH_MIN,
  MAX_MULTIPLIER,
  MAX_SPEED,
  PLUNGE_CHARGE_TIME,
  POINTS_BANK,
  POINTS_BUMPER,
  POINTS_LANE,
  POINTS_LANES_DONE,
  POINTS_SLING,
  POINTS_STANDUP,
  POINTS_TARGET,
  SLING_KICK,
  SUBSTEPS,
  WIDTH,
} from '../config';
import { EXTRA_CONTROLS } from '../controls';
import { type Point, type Segment, type Table, tableFor, TABLES } from '../table';
import { trophiesFor } from '../../../shared/achievements';
import { ArcadeControls } from '../../../shared/controls';
import { frameSeconds } from '../../../shared/frame';
import { PauseController } from '../../../shared/pause';
import { endRun, SCENE } from '../../../shared/scenes';
import { getSettings, helpKeys } from '../../../shared/settings';
import { noise, playNotes, tone } from '../../../shared/sfx';
import { bakeTexture, StampLayer } from '../../../shared/stamps';
import { burstEmitter, fadeInScene, floatText, HUD_LABEL_STYLE, HUD_STYLE, impact, NEON, showBanner } from '../../../shared/ui';
import type { TROPHIES } from '../trophies';

const { reach, unlock } = trophiesFor<typeof TROPHIES>();

interface Flipper {
  pivot: Point;
  /** +1 for the left flipper, -1 for the right, which mirrors every angle. */
  side: 1 | -1;
  angle: number;
  omega: number;
  held: boolean;
}

interface Hit {
  nx: number;
  ny: number;
  /** Closing speed along the normal, before the bounce. */
  impact: number;
}

type BallState = 'ready' | 'live' | 'over';

export class GameScene extends Phaser.Scene {
  /** The table in play, picked on the menu. */
  private table: Table = TABLES[0];
  private ball = { x: 0, y: 0, vx: 0, vy: 0 };
  private state: BallState = 'ready';
  private charge = 0;
  private flippers: Flipper[] = [];
  private targetsUp: boolean[] = [];
  private lanesLit: boolean[] = [];
  /** Scene-clock time each element last lit up, for flashes and scoring cooldowns. */
  private flashAt = new Map<string, number>();

  private score = 0;
  private ballsLeft = BALLS;
  private multiplier = 1;
  private saveUntil = 0;
  private clock = 0;
  private touchSides = new Map<number, 1 | -1>();

  private walls!: Phaser.GameObjects.Graphics;
  /** Bumpers, posts and lane lights, as Images of baked textures. */
  private fixtures!: StampLayer;
  /** Slingshots, targets, flipper arms, the plunger and the ball save light, above the fixtures. */
  private gfx!: Phaser.GameObjects.Graphics;
  /** The round ends of the flippers that swing, one per flipper, above the arms. */
  private flipperTips: Phaser.GameObjects.Image[] = [];
  private ballImage!: Phaser.GameObjects.Image;
  private burst!: Phaser.GameObjects.Particles.ParticleEmitter;
  private scoreText!: Phaser.GameObjects.Text;
  private ballText!: Phaser.GameObjects.Text;
  private multText!: Phaser.GameObjects.Text;
  private controls!: ArcadeControls<'flipL' | 'flipR'>;
  private pause!: PauseController;

  constructor() {
    super(SCENE.game);
  }

  init(data?: { table?: string }): void {
    this.table = tableFor(data?.table);
    this.score = 0;
    this.ballsLeft = BALLS;
    this.multiplier = 1;
    this.clock = 0;
    this.state = 'ready';
    this.charge = 0;
    this.saveUntil = 0;
    this.flashAt = new Map();
    this.touchSides = new Map();
    this.targetsUp = this.table.targets.map(() => true);
    this.lanesLit = this.table.lanes.map(() => false);
  }

  create(): void {
    fadeInScene(this);
    // Explicit depths, because the fixture Images are made after these Graphics and the HUD.
    this.walls = this.add.graphics().setDepth(-4);
    this.fixtures = new StampLayer(this, -3);
    this.gfx = this.add.graphics().setDepth(-2);
    this.burst = burstEmitter(this, 240, 450);
    this.drawTable();

    const label = HUD_LABEL_STYLE;
    const value = { ...HUD_STYLE, fontSize: '18px' };
    this.add.text(30, 80, 'SCORE', label);
    this.scoreText = this.add.text(30, 98, '0', value);
    this.add.text(30, 150, 'BALL', label);
    this.ballText = this.add.text(30, 168, '', value);
    this.add.text(30, 220, 'MULTIPLIER', label);
    this.multText = this.add.text(30, 238, '', { ...value, color: '#ffe45e' });
    this.add.text(30, 290, 'TABLE', label);
    this.add.text(30, 308, this.table.label, value);
    // The rebindable keys follow the player's settings; Z and / are this game's own extras.
    // The pixel font has no arrow glyphs, so arrows are spelled out.
    const words: Record<string, string> = { '←': 'LEFT', '→': 'RIGHT', '↑': 'UP', '↓': 'DOWN' };
    const spell = (keys: string) => keys.toUpperCase().replace(/[←→↑↓]/g, (arrow) => words[arrow]);
    // One line per flipper once rebound, so the column stays clear of the table.
    const flipKeys = spell(helpKeys(['left', 'right'], 'LEFT / RIGHT\nA D')).replace(', ', '\n');
    const launchKeys = spell(`${helpKeys('action', 'SPACE')} / ${helpKeys('down', 'DOWN')}`);
    const help = ['FLIPPERS', `${flipKeys} / Z /`, 'LB RB', '', 'LAUNCH', `HOLD ${launchKeys}`, '', 'TOUCH', 'HOLD EACH SIDE'];
    this.add.text(WIDTH - 30, 80, help.join('\n'), { ...label, align: 'right', lineSpacing: 8 }).setOrigin(1, 0);

    this.flippers = this.table.flipperPivots.map((pivot, i) => {
      const side = i === 0 ? 1 : -1;
      return { pivot, side, angle: this.flipperAngle(side, false), omega: 0, held: false } satisfies Flipper;
    });

    // Z and / and the shoulder buttons and triggers work the flippers too (controls.ts).
    this.controls = new ArcadeControls(this, EXTRA_CONTROLS);
    this.pause = new PauseController(this, this.controls, { canPause: () => this.state !== 'over' });
    this.bindTouch();
    this.readyBall();
    this.addMovers();
    this.render();
  }

  /**
   * The flipper ends and the ball, as Images above `gfx`: each is drawn into a texture once and
   * only moved after that, since a Graphics would rebuild every circle each frame.
   */
  private addMovers(): void {
    // One spare pixel all round, so a shape's soft edge is not cut off.
    const capHalf = FLIPPER_R + 1;
    const cap = bakeTexture(this, 'pinball-flipper-tip', capHalf * 2, capHalf * 2, (g) => {
      g.fillStyle(NEON.yellow, 1).fillCircle(capHalf, capHalf, FLIPPER_R);
    });
    const pivot = bakeTexture(this, 'pinball-flipper-pivot', capHalf * 2, capHalf * 2, (g) => {
      g.fillStyle(NEON.yellow, 1).fillCircle(capHalf, capHalf, FLIPPER_R);
      g.fillStyle(NEON.bg, 1).fillCircle(capHalf, capHalf, 3);
    });
    for (const f of this.flippers) this.add.image(f.pivot.x, f.pivot.y, pivot).setDepth(-1);
    this.flipperTips = this.flippers.map(() => this.add.image(0, 0, cap).setDepth(-1));

    const ballHalf = BALL_R + 6;
    const ball = bakeTexture(this, 'pinball-ball', ballHalf * 2, ballHalf * 2, (g) => {
      g.fillStyle(NEON.white, 0.2).fillCircle(ballHalf, ballHalf, BALL_R + 5);
      g.fillStyle(NEON.white, 1).fillCircle(ballHalf, ballHalf, BALL_R);
      g.fillStyle(NEON.cyan, 0.8).fillCircle(ballHalf - 3, ballHalf - 3, 2.5);
    });
    this.ballImage = this.add.image(this.ball.x, this.ball.y, ball).setDepth(-1);
  }

  /** Touch: holding the left half works the left flipper, the right half the right flipper. One half also launches (see readInput). */
  private bindTouch(): void {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.pause.isPaused) return;
      this.touchSides.set(p.id, p.x < WIDTH / 2 ? 1 : -1);
    });
    const release = (p: Phaser.Input.Pointer) => this.touchSides.delete(p.id);
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);
  }

  private flipperAngle(side: 1 | -1, up: boolean): number {
    const a = up ? FLIPPER_UP : FLIPPER_REST;
    return side === 1 ? a : Math.PI - a;
  }

  private readyBall(): void {
    this.state = 'ready';
    this.charge = 0;
    this.ball = { x: this.table.laneX, y: this.table.plungerY, vx: 0, vy: 0 };
    this.updateHud();
  }

  private updateHud(): void {
    this.scoreText.setText(this.score.toLocaleString());
    this.ballText.setText(`${Math.min(BALLS - this.ballsLeft + 1, BALLS)} / ${BALLS}`);
    this.multText.setText(`x${this.multiplier}`);
  }

  // ---------------------------------------------------------------- loop

  update(_time: number, deltaMs: number): void {
    if (this.pause.isPaused) return;
    const dt = frameSeconds(deltaMs, 40);
    this.clock += dt * 1000;
    this.readInput(dt);
    if (this.state !== 'over') {
      const h = dt / SUBSTEPS;
      for (let i = 0; i < SUBSTEPS; i++) this.step(h);
      this.checkBallOut();
    }
    this.render();
  }

  private readInput(dt: number): void {
    const c = this.controls;
    const touch = [...this.touchSides.values()];
    const leftHeld = c.isDown('left') || c.isDown('flipL') || touch.includes(1);
    const rightHeld = c.isDown('right') || c.isDown('flipR') || touch.includes(-1);
    this.flippers.forEach((f, i) => {
      const held = i === 0 ? leftHeld : rightHeld;
      if (held && !f.held) tone({ freq: 180, duration: 0.04, type: 'square', volume: 0.05 });
      f.held = held;
    });

    if (this.state !== 'ready') return;
    // Each half always works its own flipper. Only the launch is one-sided: it follows the plunger on
    // the right, or moves to the left half with the left-handed touch layout.
    const launchSide = getSettings().touch.mirrored ? 1 : -1;
    const plunging = c.isDown('action') || c.isDown('down') || touch.includes(launchSide);
    if (plunging) {
      this.charge = Math.min(1, this.charge + dt / PLUNGE_CHARGE_TIME);
    } else if (this.charge > 0) {
      this.launch();
    }
    this.ball.y = this.table.plungerY + this.charge * 16;
  }

  private launch(): void {
    this.state = 'live';
    this.ball.vy = -(LAUNCH_MIN + (LAUNCH_MAX - LAUNCH_MIN) * this.charge);
    this.ball.y = this.table.plungerY;
    this.charge = 0;
    if (this.saveUntil >= 0) this.saveUntil = this.clock + BALL_SAVE_TIME * 1000;
    noise(0.12, 0.06);
    tone({ freq: 120, toFreq: 480, duration: 0.15, type: 'sawtooth', volume: 0.05 });
  }

  // ---------------------------------------------------------------- physics

  private step(h: number): void {
    for (const f of this.flippers) {
      const target = this.flipperAngle(f.side, f.held);
      const delta = Phaser.Math.Clamp(target - f.angle, -FLIPPER_SPEED * h, FLIPPER_SPEED * h);
      f.angle += delta;
      f.omega = delta / h;
    }
    if (this.state !== 'live') return;

    const b = this.ball;
    b.vy += GRAVITY * h;
    b.x += b.vx * h;
    b.y += b.vy * h;

    for (const w of this.table.walls) this.collideSegment(w, 0, 0.45);
    this.table.slings.forEach((s, i) => {
      const hit = this.collideSegment(s, 0, 0.5);
      if (hit && hit.impact > 120) this.kick(hit, SLING_KICK, `sling${i}`, POINTS_SLING, NEON.pink);
    });
    this.table.targets.forEach((t, i) => {
      if (!this.targetsUp[i]) return;
      if (this.collideSegment(t, 3, 0.4)) this.hitTarget(i);
    });
    this.table.standups.forEach((s, i) => {
      const hit = this.collideSegment(s, 3, 0.4);
      if (hit && hit.impact > 60) this.award(`standup${i}`, POINTS_STANDUP, NEON.green, 250);
    });
    for (const p of this.table.posts) this.collideCircle(p, p.r, 0.5);
    this.table.bumpers.forEach((bm, i) => {
      const hit = this.collideCircle(bm, bm.r, 0.6);
      if (hit) this.kick(hit, BUMPER_KICK, `bumper${i}`, POINTS_BUMPER, NEON.cyan);
    });
    for (const f of this.flippers) this.collideFlipper(f);
    this.table.lanes.forEach((l, i) => {
      if (!this.lanesLit[i] && Math.hypot(b.x - l.x, b.y - l.y) < l.r + BALL_R) this.lightLane(i);
    });

    const speed = Math.hypot(b.vx, b.vy);
    if (speed > MAX_SPEED) {
      b.vx *= MAX_SPEED / speed;
      b.vy *= MAX_SPEED / speed;
    }
  }

  /**
   * Resolves the ball against a thick segment moving with `surface` velocity at the contact point.
   * Returns the contact normal and closing speed when they touched while approaching.
   */
  private collideSegment(s: Segment, thick: number, bounce: number, surface?: (x: number, y: number) => Point): Hit | null {
    const b = this.ball;
    const abx = s.b.x - s.a.x;
    const aby = s.b.y - s.a.y;
    const t = Phaser.Math.Clamp(((b.x - s.a.x) * abx + (b.y - s.a.y) * aby) / (abx * abx + aby * aby), 0, 1);
    const px = s.a.x + abx * t;
    const py = s.a.y + aby * t;
    return this.resolve(px, py, BALL_R + thick, bounce, surface?.(px, py));
  }

  private collideCircle(c: Point, r: number, bounce: number): Hit | null {
    return this.resolve(c.x, c.y, BALL_R + r, bounce);
  }

  private resolve(px: number, py: number, minDist: number, bounce: number, surface?: Point): Hit | null {
    const b = this.ball;
    const dx = b.x - px;
    const dy = b.y - py;
    const d2 = dx * dx + dy * dy;
    if (d2 >= minDist * minDist) return null;
    const d = Math.sqrt(d2) || 0.0001;
    const nx = dx / d;
    const ny = dy / d;
    b.x = px + nx * minDist;
    b.y = py + ny * minDist;
    const sx = surface?.x ?? 0;
    const sy = surface?.y ?? 0;
    let rvx = b.vx - sx;
    let rvy = b.vy - sy;
    const vn = rvx * nx + rvy * ny;
    if (vn >= 0) return null;
    // Soft contacts don't bounce, so a ball resting on a flipper settles instead of jittering.
    if (vn > -60) bounce = 0;
    rvx -= (1 + bounce) * vn * nx;
    rvy -= (1 + bounce) * vn * ny;
    b.vx = rvx + sx;
    b.vy = rvy + sy;
    return { nx, ny, impact: -vn };
  }

  private collideFlipper(f: Flipper): void {
    const tip = { x: f.pivot.x + Math.cos(f.angle) * FLIPPER_LEN, y: f.pivot.y + Math.sin(f.angle) * FLIPPER_LEN };
    // A point on a turning flipper moves at omega x r.
    this.collideSegment({ a: f.pivot, b: tip }, FLIPPER_R, 0.3, (x, y) => ({ x: -f.omega * (y - f.pivot.y), y: f.omega * (x - f.pivot.x) }));
  }

  private checkBallOut(): void {
    const b = this.ball;
    if (this.state !== 'live') return;
    // Fell back down the launch lane: set it on the plunger again.
    if (b.x > this.table.laneInner && b.y > this.table.plungerY && b.vy >= 0) {
      this.readyBall();
      return;
    }
    if (b.y < HEIGHT + 20) return;
    if (this.clock < this.saveUntil) {
      this.saveUntil = -1;
      showBanner(this, 'BALL SAVED', NEON.green, HEIGHT / 2);
      this.readyBall();
      return;
    }
    this.drain();
  }

  // ---------------------------------------------------------------- scoring

  private award(key: string, points: number, color: number, cooldownMs = 80): boolean {
    const last = this.flashAt.get(key) ?? -Infinity;
    if (this.clock - last < cooldownMs) return false;
    this.flashAt.set(key, this.clock);
    this.addScore(points);
    this.burst.setParticleTint(color);
    this.burst.explode(8, this.ball.x, this.ball.y);
    return true;
  }

  private kick(hit: Hit, strength: number, key: string, points: number, color: number): void {
    const b = this.ball;
    // Make sure the ball leaves at least this fast along the normal.
    const vn = b.vx * hit.nx + b.vy * hit.ny;
    if (vn < strength) {
      b.vx += hit.nx * (strength - vn);
      b.vy += hit.ny * (strength - vn);
    }
    if (this.award(key, points, color)) tone({ freq: key.startsWith('bumper') ? 660 : 440, duration: 0.06, type: 'square', volume: 0.06 });
  }

  private hitTarget(i: number): void {
    this.targetsUp[i] = false;
    this.award(`target${i}`, POINTS_TARGET, NEON.orange, 0);
    tone({ freq: 520, duration: 0.08, type: 'triangle', volume: 0.07 });
    if (this.targetsUp.some(Boolean)) return;
    unlock('pinball.bank');
    this.addScore(POINTS_BANK);
    showBanner(this, `BANK CLEARED\n+${POINTS_BANK * this.multiplier}`, NEON.orange, HEIGHT / 2);
    this.time.delayedCall(1200, () => (this.targetsUp = this.table.targets.map(() => true)));
  }

  private lightLane(i: number): void {
    this.lanesLit[i] = true;
    this.flashAt.set(`lane${i}`, this.clock);
    this.addScore(POINTS_LANE);
    tone({ freq: 880, duration: 0.07, type: 'triangle', volume: 0.06 });
    if (!this.lanesLit.every(Boolean)) return;
    unlock('pinball.lanes');
    this.addScore(POINTS_LANES_DONE);
    this.lanesLit = this.table.lanes.map(() => false);
    if (this.multiplier < MAX_MULTIPLIER) {
      this.multiplier++;
      if (this.multiplier === MAX_MULTIPLIER) unlock('pinball.multi');
      showBanner(this, `MULTIPLIER x${this.multiplier}`, NEON.yellow, HEIGHT / 2);
    }
    playNotes(this, [660, 880, 1100], { stepMs: 90, duration: 0.1, type: 'triangle', volume: 0.07 });
    this.updateHud();
  }

  private addScore(points: number): void {
    const gained = points * this.multiplier;
    this.score += gained;
    reach('pinball.score', this.score);
    if (gained >= 1000) floatText(this, this.ball.x, this.ball.y - 20, `+${gained}`, NEON.yellow, 12);
    this.updateHud();
  }

  private drain(): void {
    this.ballsLeft--;
    noise(0.3, 0.08);
    tone({ freq: 400, toFreq: 90, duration: 0.5, type: 'sawtooth', volume: 0.07 });
    impact(this, this.controls, 180, 0.006);
    if (this.ballsLeft > 0) {
      this.saveUntil = 0;
      showBanner(this, `BALL ${BALLS - this.ballsLeft + 1}`, NEON.cyan, HEIGHT / 2);
      this.readyBall();
      return;
    }
    this.state = 'over';
    endRun(this, { gameId: GAME_ID, score: this.score, detail: `${this.table.label} TABLE   MULTIPLIER x${this.multiplier}` }, 900);
  }

  // ---------------------------------------------------------------- render

  private drawTable(): void {
    const g = this.walls.clear();
    g.fillStyle(NEON.purple, 0.05).fillRect(200, 0, 390, HEIGHT);
    for (const [width, alpha] of [[8, 0.15], [2.5, 1]] as const) {
      g.lineStyle(width, NEON.purple, alpha);
      for (const w of this.table.walls) g.lineBetween(w.a.x, w.a.y, w.b.x, w.b.y);
    }
    // Arrows guiding the eye up the lanes.
    g.fillStyle(NEON.white, 0.08);
    for (let y = 140; y < 420; y += 50) g.fillTriangle(380, y, 372, y + 14, 388, y + 14);
  }

  private flash(key: string, ms = 160): number {
    const at = this.flashAt.get(key);
    if (at === undefined) return 0;
    return Math.max(0, 1 - (this.clock - at) / ms);
  }

  private render(): void {
    const g = this.gfx.clear();

    this.table.slings.forEach((s, i) => {
      const f = this.flash(`sling${i}`);
      g.lineStyle(4 + f * 4, f > 0 ? NEON.white : NEON.pink, 1).lineBetween(s.a.x, s.a.y, s.b.x, s.b.y);
    });

    this.fixtures.begin();
    this.table.bumpers.forEach((bm, i) => {
      const f = this.flash(`bumper${i}`);
      // The glow is baked at its resting size and swells with the flash.
      const glow = bm.r + 4;
      this.disc(bm.x, bm.y, glow, NEON.cyan, 0.15 + f * 0.5, (glow + f * 4) / glow);
      this.ring(bm.x, bm.y, bm.r, 3, f > 0 ? NEON.white : NEON.cyan, 1);
      this.disc(bm.x, bm.y, bm.r * 0.45, NEON.cyan, 0.6 + f * 0.4);
    });

    for (const p of this.table.posts) this.disc(p.x, p.y, p.r, NEON.purple, 1);

    this.table.lanes.forEach((l, i) => {
      const lit = this.lanesLit[i];
      this.ring(l.x, l.y, 7, 2, NEON.yellow, lit ? 1 : 0.35);
      if (lit) this.disc(l.x, l.y, 5, NEON.yellow, 1);
    });
    this.fixtures.end();

    this.table.targets.forEach((t, i) => {
      if (this.targetsUp[i]) g.lineStyle(6, NEON.orange, 1).lineBetween(t.a.x, t.a.y, t.b.x, t.b.y);
      else g.lineStyle(2, NEON.orange, 0.25).lineBetween(t.a.x - 3, t.a.y, t.b.x - 3, t.b.y);
    });
    this.table.standups.forEach((s, i) => {
      const f = this.flash(`standup${i}`, 300);
      g.lineStyle(6, f > 0 ? NEON.white : NEON.green, 1).lineBetween(s.a.x, s.a.y, s.b.x, s.b.y);
    });

    this.flippers.forEach((f, i) => {
      const tx = f.pivot.x + Math.cos(f.angle) * FLIPPER_LEN;
      const ty = f.pivot.y + Math.sin(f.angle) * FLIPPER_LEN;
      g.lineStyle(FLIPPER_R * 2 + 8, NEON.yellow, 0.15).lineBetween(f.pivot.x, f.pivot.y, tx, ty);
      g.lineStyle(FLIPPER_R * 2, NEON.yellow, 1).lineBetween(f.pivot.x, f.pivot.y, tx, ty);
      // The round ends are Images (see addMovers); the one at the pivot never moves.
      this.flipperTips[i].setPosition(tx, ty);
    });

    // Plunger spring and charge meter.
    const springTop = this.table.plungerY + BALL_R + this.charge * 16;
    g.fillStyle(NEON.pink, 0.8).fillRect(this.table.laneX - 8, springTop, 16, 6);
    for (let y = springTop + 10; y < HEIGHT; y += 6) g.lineStyle(2, NEON.pink, 0.5).lineBetween(this.table.laneX - 6, y, this.table.laneX + 6, y);
    if (this.state === 'ready') {
      g.fillStyle(NEON.white, 0.15).fillRect(600, 420, 10, 150);
      g.fillStyle(this.charge >= 1 ? NEON.green : NEON.pink, 1).fillRect(600, 570 - 150 * this.charge, 10, 150 * this.charge);
    }

    // Ball save light.
    if (this.state === 'live' && this.clock < this.saveUntil) {
      const on = this.saveUntil - this.clock > 2000 || Math.floor(this.clock / 150) % 2 === 0;
      if (on) g.fillStyle(NEON.green, 0.9).fillTriangle(380, 580, 372, 594, 388, 594);
    }

    this.ballImage.setPosition(this.ball.x, this.ball.y).setVisible(this.state !== 'over');
  }

  /**
   * A filled circle of radius `r` centred on (x, y), from a white disc baked once per radius and
   * tinted. `scale` stretches it about its centre.
   */
  private disc(x: number, y: number, r: number, color: number, alpha: number, scale = 1): void {
    // One spare pixel all round, so the disc's soft edge is not cut off.
    const half = Math.ceil(r) + 1;
    const key = bakeTexture(this, `pinball-disc-${r}`, half * 2, half * 2, (g) => g.fillStyle(0xffffff, 1).fillCircle(half, half, r));
    this.fixtures.stamp(key, x - half * scale, y - half * scale, alpha, color).setScale(scale);
  }

  /** A circle outline of radius `r` and line `width` centred on (x, y), from a white ring baked once and tinted. */
  private ring(x: number, y: number, r: number, width: number, color: number, alpha: number): void {
    const half = Math.ceil(r + width / 2) + 1;
    const key = bakeTexture(this, `pinball-ring-${r}-${width}`, half * 2, half * 2, (g) => g.lineStyle(width, 0xffffff, 1).strokeCircle(half, half, r));
    this.fixtures.stamp(key, x - half, y - half, alpha, color);
  }
}
