import Phaser from 'phaser';
import {
  COLS,
  ENEMY_FIRE_MS,
  GAME_ID,
  HEIGHT,
  INVULNERABLE_MS,
  MOTHERSHIP_Y,
  PLAYER_Y,
  RESPAWN_MS,
  ROWS,
  SHIELD_CELL,
  START_LIVES,
  WIDTH,
} from '../config';
import {
  aimTarget,
  alienPoints,
  alienSpot,
  buildShields,
  enemyFireDelay,
  enemyShotCap,
  enemyShotGone,
  enemyShotHitsShip,
  enemyShotSpeed,
  eraseShieldBox,
  firingColumns,
  type Formation,
  hitShieldBetween,
  invasionLanded,
  lowestInColumn,
  type Mothership,
  mothershipCrossing,
  mothershipWait,
  moveCannon,
  moveMothership,
  movePlayerShot,
  pickFiringColumn,
  playerShot,
  type Shield,
  type Shot,
  shotHitsAlien,
  shotHitsMothership,
  shotsClash,
  spawnMothership,
  steerToward,
  stepFormation,
  stepInterval,
  stepRemainder,
  waveClearBonus,
  waveStartDrop,
} from '../rules';
import { type AlienKind, makeSprites, ROW_KINDS } from '../sprites';
import { trophiesFor } from '../../../shared/achievements';
import { ArcadeControls } from '../../../shared/controls';
import { frameSeconds } from '../../../shared/frame';
import { PauseController } from '../../../shared/pause';
import { phonePage, phoneResults } from '../../../shared/phone-menu';
import { dailyOutcome, type DailyRun, dailyRunFrom, diceFor } from '../../../shared/rng';
import { endRun, SCENE } from '../../../shared/scenes';
import { noise, playNotes, SUCCESS_NOTES, tone } from '../../../shared/sfx';
import { isTouchDevice } from '../../../shared/touch';
import { addGlow, burstEmitter, dailyHudLabel, fadeInScene, floatText, HUD_LABEL_STYLE, HUD_STYLE, impact, NEON, neonText, reducedMotion, showBanner } from '../../../shared/ui';
import { CannonFingers } from '../touch';
import type { TROPHIES } from '../trophies';

const { reach, unlock } = trophiesFor<typeof TROPHIES>();

interface Alien {
  img: Phaser.GameObjects.Image;
  kind: AlienKind;
  col: number;
  row: number;
  alive: boolean;
}

interface Ship {
  id: 1 | 2;
  img: Phaser.GameObjects.Image;
  color: number;
  lives: number;
  /** On the field right now (false while waiting to respawn or out of lives). */
  active: boolean;
  respawnAt: number;
  invulnerableUntil: number;
  shot: Shot | null;
  controls: ArcadeControls;
  lifeIcons: Phaser.GameObjects.Image[];
}

export interface SiegeData {
  players?: 1 | 2;
  /** Solo only: play today's daily challenge, where enemy fire and the mothership are seeded from the date. */
  daily?: boolean;
}

export class GameScene extends Phaser.Scene {
  private coop = false;
  /** The daily challenge being played, or null in a normal game. */
  private daily: DailyRun | null = null;
  /** The random choices of this run: seeded in a daily challenge, plain random otherwise. */
  private dice = diceFor(null);
  private ships: Ship[] = [];
  private aliens: Alien[] = [];
  private enemyShots: (Shot & { phase: number })[] = [];
  private shields: Shield[] = [];
  private mothership: Mothership | null = null;

  private score = 0;
  private wave = 1;
  private fx = 0;
  private fy = 0;
  private dir = 1;
  private frame = 0;
  private stepTimer = 0;
  private marchNote = 0;
  private fireTimer = ENEMY_FIRE_MS;
  private motherTimer = 0;
  private elapsed = 0;
  private over = false;
  private clearing = false;
  private fingers = new CannonFingers(false);

  private gfx!: Phaser.GameObjects.Graphics;
  /** The shields have their own layer, redrawn only when a cell is lost (see render). */
  private shieldGfx!: Phaser.GameObjects.Graphics;
  private shieldsChanged = true;
  private burst!: Phaser.GameObjects.Particles.ParticleEmitter;
  private motherImg!: Phaser.GameObjects.Image;
  private scoreText!: Phaser.GameObjects.Text;
  private waveText!: Phaser.GameObjects.Text;
  private pause!: PauseController;

  constructor() {
    super(SCENE.game);
  }

  init(data: SiegeData): void {
    this.coop = data.players === 2;
    // Daily challenge (solo): when and where the aliens fire, the mothership's visits and its points
    // are seeded from the date, so everyone faces the same siege today.
    this.daily = this.coop ? null : dailyRunFrom(data, GAME_ID);
    this.dice = diceFor(this.daily);
    this.ships = [];
    this.aliens = [];
    this.enemyShots = [];
    this.shields = [];
    this.mothership = null;
    this.score = 0;
    this.wave = 1;
    this.elapsed = 0;
    // Reset with the run: a leftover from the last run would shift a Daily's first shot.
    this.fireTimer = ENEMY_FIRE_MS;
    this.marchNote = 0;
    this.over = false;
    this.clearing = false;
    this.fingers = new CannonFingers(this.coop);
    this.motherTimer = mothershipWait(this.dice('mothership'));
  }

  create(): void {
    fadeInScene(this);
    makeSprites(this);
    this.drawStars();
    // Under the shots, which are drawn on gfx every frame.
    this.shieldGfx = this.add.graphics();
    this.gfx = this.add.graphics();
    this.burst = burstEmitter(this, 240, 600);
    this.motherImg = this.add.image(-100, MOTHERSHIP_Y, 'mothership').setTint(NEON.pink).setVisible(false);
    addGlow(this.motherImg, NEON.pink, 3);

    const style = HUD_STYLE;
    this.scoreText = this.add.text(WIDTH / 2, 24, '0', style).setOrigin(0.5).setDepth(10);
    this.waveText = this.add.text(WIDTH / 2, 46, '', HUD_LABEL_STYLE).setOrigin(0.5).setDepth(10);
    if (this.daily) dailyHudLabel(this, 20, 12, GAME_ID, this.daily, { depth: 10 });

    const seats: (1 | 2)[] = this.coop ? [1, 2] : [1];
    this.ships = seats.map((id) => this.makeShip(id));
    const humans = this.ships.map((s) => s.controls);
    this.pause = new PauseController(
      this,
      humans,
      {
        canPause: () => !this.over,
        restartData: { players: this.coop ? 2 : 1, daily: this.daily !== null },
        page: phonePage(this, humans, GAME_ID, { move: 'stick', moves: 'MOVE', action: 'FIRE' }),
      },
    );

    this.bindTouch();
    this.startWave();
  }

  private makeShip(id: 1 | 2): Ship {
    const color = id === 1 ? NEON.cyan : NEON.pink;
    const x = this.coop ? (id === 1 ? WIDTH * 0.35 : WIDTH * 0.65) : WIDTH / 2;
    const img = this.add.image(x, PLAYER_Y, 'cannon').setTint(color).setDepth(5);
    addGlow(img, color, 3);
    const ship: Ship = {
      id,
      img,
      color,
      lives: START_LIVES,
      active: true,
      respawnAt: 0,
      invulnerableUntil: 0,
      shot: null,
      controls: new ArcadeControls(this, undefined, this.coop ? { player: id } : {}),
      lifeIcons: [],
    };
    this.drawLives(ship);
    return ship;
  }

  private drawStars(): void {
    const g = this.add.graphics().setDepth(-10);
    for (let i = 0; i < 70; i++) {
      g.fillStyle(0xffffff, Phaser.Math.FloatBetween(0.08, 0.4)).fillCircle(Phaser.Math.Between(0, WIDTH), Phaser.Math.Between(0, HEIGHT), 1);
    }
    g.lineStyle(2, NEON.green, 0.5).lineBetween(0, PLAYER_Y + 22, WIDTH, PLAYER_Y + 22);
  }

  /** Touch play: drag to move a cannon, keep the finger down to keep firing. In co-op each half of the screen has its own. */
  private bindTouch(): void {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      // A touch on the pause menu (the tap that chooses RESUME included) does not steer.
      if (!this.pause.isPaused) this.fingers.down(p.id, p.x);
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (p.isDown) this.fingers.move(p.id, p.x);
    });
    const release = (p: Phaser.Input.Pointer) => this.fingers.up(p.id);
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);
    if (!isTouchDevice()) return;
    const hint = (x: number, text: string, color: number) => {
      // Solo it fits between the shields; the two of co-op go above them.
      const line = neonText(this, x, PLAYER_Y - (this.coop ? 98 : 60), text, 10, color);
      this.tweens.add({ targets: line, alpha: 0, delay: this.coop ? 4000 : 2500, duration: 600 });
    };
    if (this.coop) {
      hint(WIDTH / 4, 'PLAYER 1: DRAG THIS HALF', NEON.cyan);
      hint((WIDTH * 3) / 4, 'PLAYER 2: DRAG THIS HALF', NEON.pink);
    } else hint(WIDTH / 2, 'DRAG TO MOVE, HOLD TO FIRE', NEON.white);
  }

  // ---------------------------------------------------------------- waves

  private startWave(): void {
    this.aliens.forEach((a) => a.img.destroy());
    this.fx = 0;
    this.fy = waveStartDrop(this.wave);
    this.dir = 1;
    this.frame = 0;
    this.stepTimer = 0;
    const rowColors = [NEON.purple, NEON.pink, NEON.pink, NEON.green, NEON.green];
    this.aliens = [];
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        const kind = ROW_KINDS[row];
        const img = this.add.image(alienSpot(col, row, 0, 0).x, 0, `${kind}0`).setTint(rowColors[row]);
        this.aliens.push({ img, kind, col, row, alive: true });
      }
    }
    this.placeAliens();
    this.buildShields();
    this.enemyShots = [];
    this.clearing = false;
    showBanner(this, `WAVE ${this.wave}`, NEON.yellow);
    this.waveText.setText(`WAVE ${this.wave}`);
  }

  private placeAliens(): void {
    for (const a of this.aliens) {
      const spot = alienSpot(a.col, a.row, this.fx, this.fy);
      a.img.setPosition(spot.x, spot.y);
      a.img.setTexture(`${a.kind}${this.frame}`);
    }
  }

  private buildShields(): void {
    this.shields = buildShields();
    this.shieldsChanged = true;
  }

  // ---------------------------------------------------------------- loop

  update(_time: number, deltaMs: number): void {
    if (this.pause.isPaused) return;
    const dt = frameSeconds(deltaMs);
    this.elapsed += deltaMs;

    for (const ship of this.ships) this.updateShip(ship, dt);
    this.updatePlayerShots(dt);
    if (!this.over && !this.clearing) {
      this.updateFormation(deltaMs);
      this.updateEnemyFire(deltaMs);
    }
    this.updateEnemyShots(dt);
    this.updateMothership(dt, deltaMs);
    this.render();
  }

  private updateShip(ship: Ship, dt: number): void {
    if (!ship.active) {
      if (ship.lives > 0 && !this.over && this.elapsed >= ship.respawnAt) this.respawn(ship);
      return;
    }
    const c = ship.controls;
    let move = c.axisX;
    // Touch: glide toward the finger.
    const finger = this.fingers.at(ship.id);
    if (finger !== null) move = steerToward(finger, ship.img.x);
    ship.img.x = moveCannon(ship.img.x, move, dt);
    const invulnerable = this.elapsed < ship.invulnerableUntil;
    ship.img.setAlpha(invulnerable && Math.floor(this.elapsed / 100) % 2 === 0 ? 0.3 : 1);
    const wantsFire = c.justPressed('action') || c.isDown('action') || c.justPressed('up') || finger !== null;
    // One shot on screen per cannon: every miss costs you time, as in the classics.
    if (wantsFire && !ship.shot && !this.over) {
      ship.shot = playerShot(ship.img.x);
      tone({ freq: 1400, toFreq: 700, duration: 0.07, type: 'square', volume: 0.04 });
    }
  }

  private respawn(ship: Ship): void {
    ship.active = true;
    ship.img.setVisible(true);
    ship.invulnerableUntil = this.elapsed + INVULNERABLE_MS;
  }

  private updatePlayerShots(dt: number): void {
    for (const ship of this.ships) {
      const s = ship.shot;
      if (!s) continue;
      const fromY = s.y;
      if (!movePlayerShot(s, dt)) {
        ship.shot = null;
        continue;
      }
      // Aliens.
      const hit = this.aliens.find((a) => a.alive && shotHitsAlien(s, this.boxOf(a)));
      if (hit) {
        ship.shot = null;
        this.killAlien(hit);
        continue;
      }
      // Mothership.
      if (this.mothership && shotHitsMothership(s, this.mothership.x)) {
        ship.shot = null;
        this.killMothership();
        continue;
      }
      // Shields.
      if (this.hitShieldBetween(s.x, fromY, s.y)) {
        ship.shot = null;
        continue;
      }
      // Shots cancel each other out.
      const clash = this.enemyShots.findIndex((e) => shotsClash(s, e));
      if (clash >= 0) {
        this.burst.setParticleTint(NEON.white);
        this.burst.explode(6, s.x, s.y);
        this.enemyShots.splice(clash, 1);
        ship.shot = null;
      }
    }
  }

  /** An alien as the rules see it: its middle and half its size. */
  private boxOf(a: Alien): { x: number; y: number; hw: number; hh: number } {
    return { x: a.img.x, y: a.img.y, hw: a.img.width / 2, hh: a.img.height / 2 };
  }

  private killAlien(a: Alien): void {
    a.alive = false;
    a.img.setVisible(false);
    this.addScore(alienPoints(a.kind));
    this.burst.setParticleTint(a.img.tintTopLeft);
    this.burst.explode(12, a.img.x, a.img.y);
    noise(0.12, 0.06);
    tone({ freq: 300, toFreq: 120, duration: 0.1, type: 'sawtooth', volume: 0.05 });
    if (this.aliens.every((x) => !x.alive)) this.clearWave();
  }

  private clearWave(): void {
    this.clearing = true;
    this.enemyShots = [];
    reach('siege.wave3', this.wave);
    if (this.coop) unlock('siege.coop');
    const bonus = waveClearBonus(this.wave);
    this.addScore(bonus);
    showBanner(this, `WAVE CLEAR\n+${bonus}`, NEON.green);
    playNotes(this, SUCCESS_NOTES, { stepMs: 110, duration: 0.16, type: 'triangle', volume: 0.08 });
    this.time.delayedCall(2000, () => {
      this.wave++;
      this.startWave();
    });
  }

  private updateFormation(deltaMs: number): void {
    const alive = this.aliens.filter((a) => a.alive);
    if (!alive.length) return;
    // March faster as the formation thins out and as waves go by.
    const interval = stepInterval(alive.length, this.wave);
    this.stepTimer += deltaMs;
    if (this.stepTimer < interval) return;
    this.stepTimer = stepRemainder(this.stepTimer, interval);

    const minX = Math.min(...alive.map((a) => a.img.x - a.img.width / 2));
    const maxX = Math.max(...alive.map((a) => a.img.x + a.img.width / 2));
    const formation: Formation = { fx: this.fx, fy: this.fy, dir: this.dir };
    stepFormation(formation, minX, maxX);
    this.fx = formation.fx;
    this.fy = formation.fy;
    this.dir = formation.dir;
    this.frame = 1 - this.frame;
    this.placeAliens();
    // The four-note march, lower as it speeds up.
    tone({ freq: [98, 87, 78, 73][this.marchNote++ % 4], duration: 0.09, type: 'square', volume: 0.06 });

    // Aliens chew through shields they touch, and the invasion wins if they get low enough.
    for (const a of alive) {
      if (eraseShieldBox(this.shields, this.boxOf(a))) this.shieldsChanged = true;
    }
    const lowest = Math.max(...alive.map((a) => a.img.y + a.img.height / 2));
    if (invasionLanded(lowest)) this.invaded();
  }

  private updateEnemyFire(deltaMs: number): void {
    this.fireTimer -= deltaMs;
    if (this.fireTimer > 0 || this.enemyShots.length >= enemyShotCap(this.wave)) return;
    const dice = this.dice('fire');
    // The wait is rolled first, then the column, then (with a cannon to aim at) the coin for aiming.
    this.fireTimer = enemyFireDelay(this.wave, dice);
    // A random column fires from its lowest alien; half the time it picks one above a player.
    const cols = firingColumns(this.aliens);
    if (!cols.length) return;
    // Not one of the seeded rolls: with one cannon it changes nothing, and co-op has no daily.
    const target = aimTarget(this.ships, Math.random());
    const columnX = (c: number) => this.aliens.find((a) => a.col === c)!.img.x;
    const col = pickFiringColumn(cols, columnX, target ? target.img.x : null, dice);
    const shooter = lowestInColumn(this.aliens, col);
    this.enemyShots.push({ x: shooter.img.x, y: shooter.img.y + 14, phase: Math.random() * 10 });
  }

  private updateEnemyShots(dt: number): void {
    const speed = enemyShotSpeed(this.wave);
    for (let i = this.enemyShots.length - 1; i >= 0; i--) {
      const e = this.enemyShots[i];
      const fromY = e.y;
      e.fromY = fromY;
      e.y += speed * dt;
      e.phase += dt * 20;
      let gone = enemyShotGone(e);
      if (!gone && this.hitShieldBetween(e.x, fromY, e.y)) gone = true;
      if (!gone) {
        const ship = this.ships.find((s) => s.active && this.elapsed >= s.invulnerableUntil && enemyShotHitsShip(e, s.img.x));
        if (ship) {
          gone = true;
          this.killShip(ship);
        }
      }
      if (gone) this.enemyShots.splice(i, 1);
    }
  }

  private updateMothership(dt: number, deltaMs: number): void {
    if (!this.mothership) {
      if (this.over || this.clearing) return;
      this.motherTimer -= deltaMs;
      if (this.motherTimer <= 0) {
        this.mothership = spawnMothership(this.dice('mothership'));
        this.motherImg.setVisible(true);
      }
      return;
    }
    const m = this.mothership;
    const left = moveMothership(m, dt);
    this.motherImg.setPosition(m.x, MOTHERSHIP_Y);
    if (Math.floor(this.elapsed / 160) !== Math.floor((this.elapsed - deltaMs) / 160)) {
      tone({ freq: Math.floor(this.elapsed / 160) % 2 ? 660 : 520, duration: 0.12, type: 'sine', volume: 0.03 });
    }
    if (left) this.hideMothership();
  }

  private hideMothership(): void {
    this.motherTimer = mothershipCrossing(this.mothership!) + mothershipWait(this.dice('mothership'));
    this.mothership = null;
    this.motherImg.setVisible(false);
  }

  private killMothership(): void {
    const { x, points } = this.mothership!;
    this.addScore(points);
    floatText(this, x, MOTHERSHIP_Y, `+${points}`, NEON.pink, 14);
    this.burst.setParticleTint(NEON.pink);
    this.burst.explode(30, x, MOTHERSHIP_Y);
    noise(0.35, 0.1);
    unlock('siege.mothership');
    this.hideMothership();
  }

  // ---------------------------------------------------------------- shields

  /** Tests a shot's whole move this frame against the shields (see the rules); a hit leaves a crater to redraw. */
  private hitShieldBetween(x: number, fromY: number, toY: number): boolean {
    const hit = hitShieldBetween(this.shields, x, fromY, toY, this.dice('shields'));
    if (hit) this.shieldsChanged = true;
    return hit;
  }

  // ---------------------------------------------------------------- lives and scoring

  private killShip(ship: Ship): void {
    ship.active = false;
    ship.lives--;
    ship.shot = null;
    ship.img.setVisible(false);
    ship.respawnAt = this.elapsed + RESPAWN_MS;
    this.drawLives(ship);
    this.burst.setParticleTint(ship.color);
    this.burst.explode(34, ship.img.x, PLAYER_Y);
    impact(this, ship.controls, 260, 0.01);
    if (!reducedMotion()) this.cameras.main.flash(160, 255, 46, 151);
    noise(0.5, 0.12);
    tone({ freq: 280, toFreq: 40, duration: 0.6, type: 'sawtooth', volume: 0.08 });
    if (this.ships.every((s) => s.lives <= 0)) this.endGame(`REACHED WAVE ${this.wave}`);
  }

  private invaded(): void {
    // End first so the result reads as an invasion rather than running out of lives.
    this.endGame('THE INVASION LANDED');
    for (const s of this.ships) if (s.active) this.killShip(s);
    for (const s of this.ships) {
      s.lives = 0;
      this.drawLives(s);
    }
  }

  private endGame(detail: string): void {
    if (this.over) return;
    this.over = true;
    // A shot still in flight would score after the total has been handed over.
    for (const ship of this.ships) ship.shot = null;
    endRun(this, { gameId: GAME_ID, menuControls: phoneResults, score: this.score, detail, ...dailyOutcome(this.daily) }, 1800);
  }

  private addScore(points: number): void {
    this.score += points;
    reach('siege.score', this.score);
    this.scoreText.setText(this.score.toLocaleString());
  }

  private drawLives(ship: Ship): void {
    ship.lifeIcons.forEach((i) => i.destroy());
    const left = ship.id === 1;
    ship.lifeIcons = Array.from({ length: Math.max(ship.lives, 0) }, (_, i) =>
      this.add
        // The daily label takes the left of the HUD, so the lives sit further right beside it.
        .image(left ? (this.daily ? 205 : 140) + i * 30 : WIDTH - 40 - i * 30, 26, 'cannon')
        .setTint(ship.color)
        .setScale(0.55)
        .setDepth(10),
    );
  }

  // ---------------------------------------------------------------- render

  private render(): void {
    // Several hundred shield cells only change on a hit, so they are not replayed every frame.
    if (this.shieldsChanged) {
      this.shieldsChanged = false;
      const s = this.shieldGfx.clear().fillStyle(NEON.green, 0.85);
      for (const sh of this.shields) {
        sh.cells.forEach((row, cy) => row.forEach((on, cx) => on && s.fillRect(sh.x + cx * SHIELD_CELL, sh.y + cy * SHIELD_CELL, SHIELD_CELL, SHIELD_CELL)));
      }
    }
    const g = this.gfx.clear();
    for (const ship of this.ships) {
      if (!ship.shot) continue;
      g.fillStyle(ship.color, 0.3).fillRect(ship.shot.x - 3, ship.shot.y - 8, 6, 16);
      g.fillStyle(0xffffff, 1).fillRect(ship.shot.x - 1, ship.shot.y - 7, 2, 14);
    }
    // Enemy shots are zigzag bolts, so they read differently from yours even without color.
    g.lineStyle(2, NEON.yellow, 1);
    for (const e of this.enemyShots) {
      const w = Math.sin(e.phase) * 3;
      g.beginPath();
      g.moveTo(e.x + w, e.y - 8);
      g.lineTo(e.x - w, e.y - 3);
      g.lineTo(e.x + w, e.y + 2);
      g.lineTo(e.x - w, e.y + 7);
      g.strokePath();
    }
  }
}
