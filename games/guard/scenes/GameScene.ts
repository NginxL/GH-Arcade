import Phaser from 'phaser';
import {
  BLAST_RADIUS,
  CARRIER_SPEED,
  CHAIN_BLAST_RADIUS,
  CHARGE_BONUS,
  CHARGE_REGEN,
  DOME_BONUS,
  DOME_COUNT,
  DOME_XS,
  END_DELAY_MS,
  FIRE_COOLDOWN,
  GAME_ID,
  GROUND_Y,
  INTERCEPTOR_SPEED,
  MAX_CHARGE,
  REBUILD_EVERY,
  SHOT_COST,
  SPAWN_Y,
  TALLY_SECONDS,
  THREAT_RADIUS,
  type ThreatKind,
  TOWER_HEAD_Y,
  TOWER_STUN_SECONDS,
  TOWER_X,
  WIDTH,
} from '../config';
import { blastOver, blastRadius, chainMultiplier, clampAim, forkSplitter, inBlast, killPoints, reticleSpeed, shotPosition, sparesEarned, travelTime, velocityToward, waveBonus } from '../combat';
import { drawDomes, drawSky } from '../draw';
import { domeAt, hitsTower, rebuildIndex, retarget, standing, targetPoint } from '../field';
import { chargeReading, earnsFlawless, fireOutcome, landOutcome, type Phase, rebuildCount, runDetail, swapRemove, tallyDone, waveState } from '../flow';
import { type Drop, generateWave, type Spawn } from '../waves';
import { trophiesFor } from '../../../shared/achievements';
import { ArcadeControls } from '../../../shared/controls';
import { frameSeconds } from '../../../shared/frame';
import { PauseController } from '../../../shared/pause';
import { createRng, dailyOutcome, type DailyRun, dailyRunFrom } from '../../../shared/rng';
import { endRun, SCENE } from '../../../shared/scenes';
import { noise, playNotes, SUCCESS_NOTES, tone } from '../../../shared/sfx';
import { isTouchDevice } from '../../../shared/touch';
import { burstEmitter, dailyHudLabel, fadeInScene, floatText, HUD_LABEL_STYLE, HUD_STYLE, impact, NEON, neonText, reducedMotion, showBanner } from '../../../shared/ui';
import type { TROPHIES } from '../trophies';

const { addCounter, reach, unlock } = trophiesFor<typeof TROPHIES>();

interface Threat {
  kind: ThreatKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Unit direction of travel, for the trail and the dart's nose. */
  ux: number;
  uy: number;
  /** Pixels flown so far, so a fresh threat's trail starts short. */
  travelled: number;
  speed: number;
  forkY: number;
  forkTargets: readonly number[];
  drops: readonly Drop[];
  nextDrop: number;
}

interface Shot {
  tx: number;
  ty: number;
  x: number;
  y: number;
  elapsed: number;
  duration: number;
}

interface Blast {
  x: number;
  y: number;
  age: number;
  maxRadius: number;
  /** Place in a chain: 1 for the cannon's own blast, one more for each threat it passes through. */
  level: number;
}

const TOWER_HEAD = { x: TOWER_X, y: TOWER_HEAD_Y } as const;
const NO_TARGETS: readonly number[] = [];
const NO_DROPS: readonly Drop[] = [];
const TRAIL_LENGTH = 130;
const METER = { x: WIDTH / 2 - 100, y: 573, width: 200, height: 9 } as const;

/**
 * Sky Guard: meteors and warheads fall toward five domes. Move the reticle and fire; each shot
 * flies to where the reticle was and bursts, and whatever a blast catches bursts too. Shots cost
 * charge, which trickles back, so every one has to count. The run ends with the last dome.
 */
export class GameScene extends Phaser.Scene {
  /** The daily challenge being played, or null in a normal game. */
  private daily: DailyRun | null = null;
  /** Seeds a normal run's waves. A daily run takes its waves from the date instead. */
  private runSeed = '';

  private alive: boolean[] = [];
  private threats: Threat[] = [];
  private shots: Shot[] = [];
  private blasts: Blast[] = [];
  private spawns: Spawn[] = [];
  private spawnIndex = 0;

  private phase: Phase = 'play';
  private wave = 1;
  private waveTime = 0;
  private tallyTimer = 0;
  /** The charge left when the wave's last threat went, or -1 while threats remain. */
  private chargeAtClear = -1;
  private score = 0;
  private spares = 0;
  private domeLost = false;
  private over = false;
  private elapsed = 0;

  private charge = MAX_CHARGE;
  private cooldown = 0;
  private stun = 0;
  private reticleX = WIDTH / 2;
  private reticleY = 280;
  /** Seconds the reticle has been pushed by keys or a stick, for its acceleration. */
  private steerHeld = 0;

  private gfx!: Phaser.GameObjects.Graphics;
  private domeGfx!: Phaser.GameObjects.Graphics;
  private burst!: Phaser.GameObjects.Particles.ParticleEmitter;
  private scoreText!: Phaser.GameObjects.Text;
  private waveText!: Phaser.GameObjects.Text;
  private spareText!: Phaser.GameObjects.Text;
  private stunText!: Phaser.GameObjects.Text;
  private tallyText!: Phaser.GameObjects.Text;
  private controls!: ArcadeControls;
  private pause!: PauseController;

  constructor() {
    super(SCENE.game);
  }

  init(data: { daily?: boolean } = {}): void {
    this.daily = dailyRunFrom(data, GAME_ID);
    this.runSeed = `${Date.now()}:${Math.random()}`;
    this.alive = Array.from({ length: DOME_COUNT }, () => true);
    this.threats = [];
    this.shots = [];
    this.blasts = [];
    this.spawns = [];
    this.spawnIndex = 0;
    this.phase = 'play';
    this.wave = 1;
    this.waveTime = 0;
    this.tallyTimer = 0;
    this.chargeAtClear = -1;
    this.score = 0;
    this.spares = 0;
    this.domeLost = false;
    this.over = false;
    this.elapsed = 0;
    this.charge = MAX_CHARGE;
    this.cooldown = 0;
    this.stun = 0;
    this.reticleX = WIDTH / 2;
    this.reticleY = 280;
    this.steerHeld = 0;
  }

  create(): void {
    fadeInScene(this);
    drawSky(this);
    this.domeGfx = this.add.graphics().setDepth(2);
    drawDomes(this.domeGfx, this.alive);
    this.gfx = this.add.graphics().setDepth(5);
    this.burst = burstEmitter(this, 220, 600);

    this.scoreText = this.add.text(WIDTH / 2, 24, '0', HUD_STYLE).setOrigin(0.5).setDepth(10);
    this.waveText = this.add.text(WIDTH / 2, 46, '', HUD_LABEL_STYLE).setOrigin(0.5).setDepth(10);
    this.spareText = this.add.text(WIDTH - 20, 12, '', { ...HUD_LABEL_STYLE, align: 'right', lineSpacing: 6 }).setOrigin(1, 0).setDepth(10);
    this.add.text(METER.x - 12, METER.y + METER.height / 2, 'CHARGE', HUD_LABEL_STYLE).setOrigin(1, 0.5).setDepth(10);
    this.stunText = this.add
      .text(METER.x + METER.width + 12, METER.y + METER.height / 2, 'OFFLINE', { ...HUD_LABEL_STYLE, color: '#ffffff' })
      .setOrigin(0, 0.5)
      .setDepth(10)
      .setVisible(false);
    this.tallyText = neonText(this, WIDTH / 2, 250, '', 14, NEON.white).setDepth(30).setLineSpacing(10).setVisible(false);
    if (this.daily) dailyHudLabel(this, 20, 12, GAME_ID, this.daily, { depth: 10 });
    this.refreshSpareText();

    this.controls = new ArcadeControls(this);
    this.pause = new PauseController(this, this.controls, { canPause: () => !this.over, restartData: { daily: this.daily !== null } });
    this.bindPointer();
    this.startWave(1);
  }

  /** Mouse and touch: the reticle goes where the pointer is, and a press fires there. */
  private bindPointer(): void {
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (this.pause.isPaused || this.over) return;
      this.aimAt(p.x, p.y);
    });
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.pause.isPaused || this.over) return;
      this.aimAt(p.x, p.y);
      this.fire(true);
    });
    if (isTouchDevice()) {
      const hint = neonText(this, WIDTH / 2, 420, 'TAP THE SKY TO FIRE THERE', 10, NEON.white).setDepth(10);
      this.tweens.add({ targets: hint, alpha: 0, delay: 2500, duration: 600 });
    }
  }

  private aimAt(x: number, y: number): void {
    const aim = clampAim(x, y);
    this.reticleX = aim.x;
    this.reticleY = aim.y;
  }

  // ---------------------------------------------------------------- waves

  private startWave(wave: number): void {
    this.wave = wave;
    this.phase = 'play';
    this.waveTime = 0;
    this.spawnIndex = 0;
    this.chargeAtClear = -1;
    this.charge = MAX_CHARGE;
    // Swallows the press that picked a menu option or sat held through the tally.
    this.cooldown = 0.4;
    const rng = this.daily ? this.daily.rng(`wave:${wave}`) : createRng(`${this.runSeed}:${wave}`);
    this.spawns = generateWave(wave, rng);
    this.waveText.setText(`WAVE ${wave}`);
    showBanner(this, `WAVE ${wave}`, NEON.yellow, 200);
    reach('guard.wave5', wave);
  }

  private launch(s: Spawn): void {
    if (s.kind === 'carrier') {
      this.addThreat('carrier', s.dir > 0 ? -30 : WIDTH + 30, s.y, s.dir * CARRIER_SPEED, 0, s.speed, 0, NO_TARGETS, s.drops);
      tone({ freq: 90, toFreq: 130, duration: 0.5, type: 'sawtooth', volume: 0.05 });
      return;
    }
    const from = { x: s.x, y: SPAWN_Y };
    const v = velocityToward(from, targetPoint(retarget(s.target, this.alive)), s.speed);
    this.addThreat(s.kind, from.x, from.y, v.x, v.y, s.speed, s.forkY, s.forkTargets, NO_DROPS);
    if (s.kind === 'dart') tone({ freq: 1500, toFreq: 500, duration: 0.18, type: 'sine', volume: 0.04 });
  }

  private addThreat(
    kind: ThreatKind,
    x: number,
    y: number,
    vx: number,
    vy: number,
    speed: number,
    forkY: number,
    forkTargets: readonly number[],
    drops: readonly Drop[],
  ): void {
    const v = Math.hypot(vx, vy) || 1;
    this.threats.push({ kind, x, y, vx, vy, ux: vx / v, uy: vy / v, travelled: 0, speed, forkY, forkTargets, drops, nextDrop: 0 });
  }

  /** Removes a threat without keeping the list in order: the last one takes its place. */
  private removeThreat(index: number): void {
    swapRemove(this.threats, index);
  }

  private beginTally(): void {
    this.phase = 'tally';
    this.tallyTimer = TALLY_SECONDS;
    const domes = standing(this.alive);
    const bonus = waveBonus(domes, this.chargeAtClear);
    const lines = [`WAVE ${this.wave} CLEAR`, '', `DOMES ${domes} x ${DOME_BONUS}   +${bonus.domes}`, `CHARGE ${Math.floor(Math.max(0, this.chargeAtClear))} x ${CHARGE_BONUS}   +${bonus.charge}`];
    this.addScore(bonus.total);
    if (earnsFlawless(this.wave, this.domeLost)) unlock('guard.flawless');

    const rebuilt = rebuildCount(this.alive, this.spares);
    for (let i = 0; i < rebuilt; i++) this.rebuild();
    if (rebuilt > 0) lines.push('', rebuilt > 1 ? `${rebuilt} DOMES REBUILT` : 'DOME REBUILT');

    this.tallyText.setText(lines).setVisible(true).setAlpha(1);
    playNotes(this, SUCCESS_NOTES, { stepMs: 110, duration: 0.16, type: 'triangle', volume: 0.08 });
  }

  /** Spends a spare on the lost dome nearest the middle. False if no dome is lost. */
  private rebuild(): boolean {
    const index = rebuildIndex(this.alive);
    if (index < 0) return false;
    this.spares--;
    this.alive[index] = true;
    drawDomes(this.domeGfx, this.alive);
    this.refreshSpareText();
    this.burst.setParticleTint(NEON.green);
    this.burst.explode(18, DOME_XS[index], GROUND_Y - 14);
    floatText(this, DOME_XS[index], GROUND_Y - 44, 'REBUILT', NEON.green, 10);
    tone({ freq: 392, toFreq: 784, duration: 0.3, type: 'triangle', volume: 0.08 });
    return true;
  }

  // ---------------------------------------------------------------- loop

  update(_time: number, deltaMs: number): void {
    if (this.pause.isPaused) return;
    const dt = frameSeconds(deltaMs);
    this.elapsed += dt;

    if (!this.over) {
      this.updateReticle(dt);
      this.updateCannon(dt);
      if (this.phase === 'play') this.updateSpawns(dt);
    }
    this.updateShots(dt);
    this.updateThreats(dt);
    this.updateBlasts(dt);
    if (!this.over) this.updatePhase(dt);
    this.render();
  }

  private updateReticle(dt: number): void {
    const ax = this.controls.axisX;
    const ay = this.controls.axisY;
    if (ax === 0 && ay === 0) {
      this.steerHeld = 0;
      return;
    }
    this.steerHeld += dt;
    // A diagonal on keys is no faster than a straight line; a stick keeps its own magnitude.
    const scale = reticleSpeed(this.steerHeld) / Math.max(1, Math.hypot(ax, ay));
    this.aimAt(this.reticleX + ax * scale * dt, this.reticleY + ay * scale * dt);
  }

  private updateCannon(dt: number): void {
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.stun > 0) this.stun = Math.max(0, this.stun - dt);
    else this.charge = Math.min(MAX_CHARGE, this.charge + CHARGE_REGEN * dt);
    if (this.controls.justPressed('action')) this.fire(true);
    else if (this.controls.isDown('action')) this.fire(false);
  }

  /** Fires at the reticle if the cannon can. `pressed` is a fresh press, which clicks when the meter is dry. */
  private fire(pressed: boolean): void {
    const outcome = fireOutcome(this.over, this.phase, this.cooldown, this.stun, this.charge);
    if (outcome === 'blocked') return;
    if (outcome === 'dry') {
      if (pressed) {
        this.cooldown = FIRE_COOLDOWN;
        tone({ freq: 130, duration: 0.05, type: 'square', volume: 0.04 });
      }
      return;
    }
    this.charge -= SHOT_COST;
    this.cooldown = FIRE_COOLDOWN;
    const to = { x: this.reticleX, y: this.reticleY };
    this.shots.push({ tx: to.x, ty: to.y, x: TOWER_X, y: TOWER_HEAD_Y, elapsed: 0, duration: travelTime(TOWER_HEAD, to, INTERCEPTOR_SPEED) });
    tone({ freq: 520, toFreq: 1400, duration: 0.12, type: 'sawtooth', volume: 0.04 });
  }

  private updateSpawns(dt: number): void {
    this.waveTime += dt;
    while (this.spawnIndex < this.spawns.length && this.spawns[this.spawnIndex].at <= this.waveTime) this.launch(this.spawns[this.spawnIndex++]);
  }

  private updateShots(dt: number): void {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.elapsed += dt;
      if (s.elapsed >= s.duration) {
        this.shots.splice(i, 1);
        this.addBlast(s.tx, s.ty, BLAST_RADIUS, 1);
        noise(0.22, 0.06);
        tone({ freq: 170, toFreq: 55, duration: 0.24, type: 'triangle', volume: 0.07 });
        continue;
      }
      const p = shotPosition(TOWER_HEAD, { x: s.tx, y: s.ty }, s.elapsed, s.duration);
      s.x = p.x;
      s.y = p.y;
    }
  }

  private addBlast(x: number, y: number, maxRadius: number, level: number): void {
    this.blasts.push({ x, y, age: 0, maxRadius, level });
  }

  private updateThreats(dt: number): void {
    for (let i = this.threats.length - 1; i >= 0; i--) {
      const t = this.threats[i];
      t.x += t.vx * dt;
      t.y += t.vy * dt;
      t.travelled += Math.hypot(t.vx, t.vy) * dt;

      if (t.kind === 'carrier') {
        const dir = t.vx > 0 ? 1 : -1;
        while (t.nextDrop < t.drops.length && (t.drops[t.nextDrop].x - t.x) * dir <= 0) this.release(t, t.drops[t.nextDrop++]);
        if ((dir > 0 && t.x > WIDTH + 40) || (dir < 0 && t.x < -40)) this.removeThreat(i);
        continue;
      }
      if (t.kind === 'splitter' && t.y >= t.forkY) {
        this.fork(t);
        this.removeThreat(i);
        continue;
      }
      if (hitsTower(t.x, t.y, THREAT_RADIUS[t.kind])) {
        this.strikeTower(t);
        this.removeThreat(i);
        continue;
      }
      if (t.y >= GROUND_Y) {
        this.land(t);
        this.removeThreat(i);
      }
    }
  }

  /** A carrier lets one meteor go. */
  private release(carrier: Threat, drop: Drop): void {
    const from = { x: carrier.x, y: carrier.y + 10 };
    const v = velocityToward(from, targetPoint(retarget(drop.target, this.alive)), carrier.speed);
    this.addThreat('meteor', from.x, from.y, v.x, v.y, carrier.speed, 0, NO_TARGETS, NO_DROPS);
    tone({ freq: 300, toFreq: 180, duration: 0.1, type: 'square', volume: 0.03 });
  }

  private fork(t: Threat): void {
    const targets = t.forkTargets.map((target) => retarget(target, this.alive));
    for (const f of forkSplitter(t, targets, t.speed)) this.addThreat('meteor', t.x, t.y, f.vx, f.vy, t.speed, 0, NO_TARGETS, NO_DROPS);
    this.burst.setParticleTint(NEON.purple);
    this.burst.explode(8, t.x, t.y);
    tone({ freq: 700, toFreq: 350, duration: 0.14, type: 'square', volume: 0.04 });
  }

  private updateBlasts(dt: number): void {
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const b = this.blasts[i];
      b.age += dt;
      if (blastOver(b.age)) {
        this.blasts.splice(i, 1);
        continue;
      }
      if (this.over) continue;
      const radius = blastRadius(b.age, b.maxRadius);
      for (let j = this.threats.length - 1; j >= 0; j--) {
        const t = this.threats[j];
        if (inBlast(b.x, b.y, radius, t.x, t.y, THREAT_RADIUS[t.kind])) this.destroyThreat(j, b.level);
      }
    }
  }

  private destroyThreat(index: number, level: number): void {
    const t = this.threats[index];
    const multiplier = chainMultiplier(level);
    const points = killPoints(t.kind, level);
    this.removeThreat(index);
    this.addScore(points);
    addCounter('guard.kills');
    reach('guard.chain', multiplier);
    // The destroyed threat bursts in turn, one link further along the chain.
    this.addBlast(t.x, t.y, t.kind === 'carrier' ? BLAST_RADIUS : CHAIN_BLAST_RADIUS, level + 1);
    if (multiplier > 1) floatText(this, t.x, t.y - 10, `+${points} x${multiplier}`, NEON.yellow, 12);
    else floatText(this, t.x, t.y - 10, `+${points}`, NEON.white, 10);
    this.burst.setParticleTint(this.threatColor(t.kind));
    this.burst.explode(t.kind === 'carrier' ? 26 : 10, t.x, t.y);
    noise(0.14, 0.05);
    // Each link of a chain rings a step higher.
    tone({ freq: 330 * 2 ** ((multiplier - 1) / 6), duration: 0.12, type: 'square', volume: 0.05 });
  }

  private strikeTower(t: Threat): void {
    this.stun = TOWER_STUN_SECONDS;
    this.charge = 0;
    this.burst.setParticleTint(NEON.yellow);
    this.burst.explode(20, t.x, t.y);
    impact(this, this.controls, 160, 0.006);
    noise(0.3, 0.09);
    tone({ freq: 900, toFreq: 80, duration: 0.45, type: 'square', volume: 0.06 });
    floatText(this, TOWER_X, TOWER_HEAD_Y - 24, 'CANNON OFFLINE', NEON.pink, 10);
  }

  private land(t: Threat): void {
    const dome = domeAt(t.x, this.alive);
    this.burst.setParticleTint(this.threatColor(t.kind));
    this.burst.explode(8, t.x, GROUND_Y - 2);
    if (dome < 0) {
      noise(0.12, 0.04);
      return;
    }
    this.alive[dome] = false;
    this.domeLost = true;
    drawDomes(this.domeGfx, this.alive);
    this.burst.setParticleTint(NEON.cyan);
    this.burst.explode(36, DOME_XS[dome], GROUND_Y - 12);
    impact(this, this.controls, 300, 0.012);
    if (!reducedMotion()) this.cameras.main.flash(140, 255, 46, 151);
    noise(0.6, 0.13);
    tone({ freq: 240, toFreq: 36, duration: 0.7, type: 'sawtooth', volume: 0.08 });
    // When the last dome is down a banked spare goes up at once; without one the run is over.
    const outcome = landOutcome(this.alive, this.spares, this.over);
    if (outcome === 'stands') return;
    if (outcome === 'spare') {
      this.rebuild();
      showBanner(this, 'SPARE DOME RAISED', NEON.green, 200);
      return;
    }
    this.over = true;
    this.tallyText.setVisible(false);
    endRun(this, { gameId: GAME_ID, score: this.score, detail: runDetail(this.wave), ...dailyOutcome(this.daily) }, END_DELAY_MS);
  }

  private updatePhase(dt: number): void {
    if (this.phase === 'tally') {
      this.tallyTimer -= dt;
      if (tallyDone(this.tallyTimer)) {
        this.tallyText.setVisible(false);
        this.startWave(this.wave + 1);
      }
      return;
    }
    const state = waveState({ spawnsLeft: this.spawns.length - this.spawnIndex, threats: this.threats.length, shots: this.shots.length, blasts: this.blasts.length });
    if (state === 'play') return;
    // The meter is read the moment the sky is clear, before it tops itself up again.
    this.chargeAtClear = chargeReading(this.chargeAtClear, this.charge);
    if (state === 'tally') this.beginTally();
  }

  private addScore(points: number): void {
    const before = this.score;
    this.score += points;
    this.scoreText.setText(this.score.toLocaleString());
    const earned = sparesEarned(before, this.score);
    if (earned > 0) {
      this.spares += earned;
      floatText(this, WIDTH - 90, 64, 'SPARE DOME', NEON.green, 10);
      tone({ freq: 660, toFreq: 990, duration: 0.2, type: 'triangle', volume: 0.07 });
    }
    if (earned > 0 || Math.floor(before / REBUILD_EVERY) !== Math.floor(this.score / REBUILD_EVERY)) this.refreshSpareText();
  }

  private refreshSpareText(): void {
    const next = (Math.floor(this.score / REBUILD_EVERY) + 1) * REBUILD_EVERY;
    const lines = [`SPARE DOME AT ${next.toLocaleString()}`];
    if (this.spares > 0) lines.push(`SPARES ${this.spares}`);
    this.spareText.setText(lines);
  }

  // ---------------------------------------------------------------- render

  private threatColor(kind: ThreatKind): number {
    return kind === 'meteor' ? NEON.orange : kind === 'splitter' ? NEON.purple : kind === 'dart' ? NEON.pink : NEON.green;
  }

  private blastColor(level: number): number {
    return level <= 1 ? NEON.cyan : level === 2 ? NEON.yellow : level <= 4 ? NEON.orange : NEON.pink;
  }

  private render(): void {
    const g = this.gfx.clear();

    for (const t of this.threats) {
      if (t.kind === 'carrier') this.drawCarrier(g, t);
      else this.drawFaller(g, t);
    }

    for (const s of this.shots) {
      // A cross marks where the shot will burst, so a lead can be judged while it flies.
      g.lineStyle(1, NEON.white, 0.7);
      g.lineBetween(s.tx - 4, s.ty - 4, s.tx + 4, s.ty + 4);
      g.lineBetween(s.tx - 4, s.ty + 4, s.tx + 4, s.ty - 4);
      const flown = Math.hypot(s.x - TOWER_X, s.y - TOWER_HEAD_Y);
      const tail = Math.min(flown, 90) / (flown || 1);
      g.lineStyle(2, NEON.cyan, 0.6).lineBetween(s.x - (s.x - TOWER_X) * tail, s.y - (s.y - TOWER_HEAD_Y) * tail, s.x, s.y);
      g.fillStyle(NEON.white, 1).fillCircle(s.x, s.y, 2.5);
    }

    for (const b of this.blasts) {
      const radius = blastRadius(b.age, b.maxRadius);
      if (radius <= 0) continue;
      const color = this.blastColor(b.level);
      g.fillStyle(color, 0.2).fillCircle(b.x, b.y, radius);
      g.fillStyle(NEON.white, 0.3).fillCircle(b.x, b.y, radius * 0.5);
      g.lineStyle(2, color, 0.9).strokeCircle(b.x, b.y, radius);
    }

    this.drawCannon(g);
    this.drawMeter(g);
    if (!this.over) this.drawReticle(g);
  }

  private drawFaller(g: Phaser.GameObjects.Graphics, t: Threat): void {
    const color = this.threatColor(t.kind);
    const len = Math.min(t.travelled, t.kind === 'dart' ? TRAIL_LENGTH * 1.5 : TRAIL_LENGTH);
    const mx = t.x - t.ux * len * 0.45;
    const my = t.y - t.uy * len * 0.45;
    // Two stretches, the far one fainter, read as a trail that fades.
    g.lineStyle(2, color, 0.2).lineBetween(t.x - t.ux * len, t.y - t.uy * len, mx, my);
    g.lineStyle(2, color, 0.6).lineBetween(mx, my, t.x, t.y);

    // Each kind has its own outline, so they can be told apart without color.
    if (t.kind === 'dart') {
      const nx = -t.uy;
      const ny = t.ux;
      g.fillStyle(NEON.white, 1).fillTriangle(t.x + t.ux * 9, t.y + t.uy * 9, t.x - t.ux * 5 + nx * 4, t.y - t.uy * 5 + ny * 4, t.x - t.ux * 5 - nx * 4, t.y - t.uy * 5 - ny * 4);
      g.lineStyle(1, color, 1).strokeTriangle(t.x + t.ux * 9, t.y + t.uy * 9, t.x - t.ux * 5 + nx * 4, t.y - t.uy * 5 + ny * 4, t.x - t.ux * 5 - nx * 4, t.y - t.uy * 5 - ny * 4);
    } else if (t.kind === 'splitter') {
      g.fillStyle(color, 0.35).fillCircle(t.x, t.y, 10);
      g.fillStyle(NEON.white, 1).fillTriangle(t.x, t.y - 7, t.x + 6, t.y, t.x - 6, t.y);
      g.fillTriangle(t.x, t.y + 7, t.x + 6, t.y, t.x - 6, t.y);
      g.lineStyle(1, color, 1).strokeCircle(t.x, t.y, 10);
    } else {
      g.fillStyle(color, 0.35).fillCircle(t.x, t.y, 7);
      g.fillStyle(NEON.white, 1).fillCircle(t.x, t.y, 3);
    }
  }

  private drawCarrier(g: Phaser.GameObjects.Graphics, t: Threat): void {
    const color = this.threatColor('carrier');
    g.fillStyle(color, 0.18).fillEllipse(t.x, t.y, 52, 20);
    g.fillStyle(NEON.bg, 1).fillEllipse(t.x, t.y, 40, 12);
    g.lineStyle(2, color, 1).strokeEllipse(t.x, t.y, 40, 12);
    g.beginPath();
    g.arc(t.x, t.y - 4, 9, Math.PI, Math.PI * 2);
    g.strokePath();
    // Running lights chase along the hull; they hold still when motion is reduced.
    const lit = reducedMotion() ? 1 : Math.floor(this.elapsed * 6) % 3;
    for (let i = 0; i < 3; i++) g.fillStyle(NEON.white, i === lit ? 1 : 0.3).fillRect(t.x - 11 + i * 10, t.y - 1, 3, 3);
    // The bay glows when a drop is close.
    const next = t.drops[t.nextDrop];
    if (next && Math.abs(next.x - t.x) < 40) g.fillStyle(NEON.orange, 0.9).fillCircle(t.x, t.y + 8, 3);
  }

  private drawCannon(g: Phaser.GameObjects.Graphics): void {
    const stunned = this.stun > 0;
    const color = stunned ? NEON.pink : NEON.yellow;
    const angle = Math.atan2(this.reticleY - TOWER_HEAD_Y, this.reticleX - TOWER_X);
    g.lineStyle(4, color, 1).lineBetween(TOWER_X, TOWER_HEAD_Y, TOWER_X + Math.cos(angle) * 15, TOWER_HEAD_Y + Math.sin(angle) * 15);
    g.fillStyle(NEON.bg, 1).fillCircle(TOWER_X, TOWER_HEAD_Y, 7);
    // The emitter brightens as the meter fills, and flickers while knocked out.
    const glow = stunned ? (Math.floor(this.elapsed * 10) % 2 ? 0.6 : 0.1) : 0.15 + 0.75 * (this.charge / MAX_CHARGE);
    g.fillStyle(color, glow).fillCircle(TOWER_X, TOWER_HEAD_Y, 7);
    g.lineStyle(2, color, 1).strokeCircle(TOWER_X, TOWER_HEAD_Y, 7);
  }

  private drawMeter(g: Phaser.GameObjects.Graphics): void {
    const stunned = this.stun > 0;
    const color = stunned ? NEON.pink : this.charge < SHOT_COST ? NEON.orange : NEON.cyan;
    g.fillStyle(NEON.bg, 0.85).fillRect(METER.x - 3, METER.y - 3, METER.width + 6, METER.height + 6);
    g.lineStyle(1, NEON.muted, 0.9).strokeRect(METER.x - 3, METER.y - 3, METER.width + 6, METER.height + 6);
    g.fillStyle(color, 0.95).fillRect(METER.x, METER.y, (METER.width * this.charge) / MAX_CHARGE, METER.height);
    // A notch per shot, so the meter reads as "shots left".
    g.fillStyle(NEON.bg, 1);
    for (let c = SHOT_COST; c < MAX_CHARGE; c += SHOT_COST) g.fillRect(METER.x + (METER.width * c) / MAX_CHARGE - 1, METER.y, 2, METER.height);
    this.stunText.setVisible(stunned && Math.floor(this.elapsed * 4) % 2 === 0);
  }

  private drawReticle(g: Phaser.GameObjects.Graphics): void {
    const ready = this.phase === 'play' && this.stun <= 0 && this.charge >= SHOT_COST;
    const color = ready ? NEON.cyan : NEON.muted;
    const x = this.reticleX;
    const y = this.reticleY;
    const r = reducedMotion() ? 11 : 11 + Math.sin(this.elapsed * 6);
    g.lineStyle(2, color, ready ? 1 : 0.7).strokeCircle(x, y, r);
    g.lineBetween(x - r - 6, y, x - r + 3, y);
    g.lineBetween(x + r - 3, y, x + r + 6, y);
    g.lineBetween(x, y - r - 6, x, y - r + 3);
    g.lineBetween(x, y + r - 3, x, y + r + 6);
    g.fillStyle(NEON.white, ready ? 1 : 0.5).fillCircle(x, y, 1.5);
  }
}
