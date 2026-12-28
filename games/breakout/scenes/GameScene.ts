import Phaser from 'phaser';
import {
  BALL_RADIUS,
  brickCenter,
  COLORS,
  EDITOR_SCENE,
  GAME_ID,
  HEIGHT,
  PADDLE_Y,
  POWERUP_CHANCE,
  ROW_COLORS,
  START_LIVES,
  WIDE_DURATION_MS,
  WIDTH,
} from '../config';
import { type PowerUpKind, rollDrops } from '../drops';
import { gridToLayout, layoutProblem, loadCustomGrid } from '../levels';
import {
  ballSpeed,
  breakBrick,
  brickHpAfterHit,
  collectPowerUp,
  comboLabel,
  launchAngle,
  layoutFor,
  levelBonus,
  loseLife,
  multiBallAngle,
  normalizeVelocity,
  PADDLE_MAX_VX,
  paddleBounceAngle,
  SLOW_DURATION_MS,
  velocityAt,
} from '../rules';
import { trophiesFor } from '../../../shared/achievements';
import { ArcadeControls } from '../../../shared/controls';
import { frameSeconds } from '../../../shared/frame';
import { PauseController } from '../../../shared/pause';
import { dailyOutcome, type DailyRun, dailyRunFrom, diceFor } from '../../../shared/rng';
import { endRun, SCENE, showMatchResult } from '../../../shared/scenes';
import { helpKeys } from '../../../shared/settings';
import { noise, playNotes, SUCCESS_NOTES, tone } from '../../../shared/sfx';
import { isTouchDevice } from '../../../shared/touch';
import { addGlow, blinkingPrompt, burstEmitter, dailyHudLabel, fadeInScene, fadeOutScene, floatText, HUD_STYLE, impact, PIXEL_FONT, reducedMotion, showBanner, sparkTexture } from '../../../shared/ui';
import type { TROPHIES } from '../trophies';

const { reach, unlock } = trophiesFor<typeof TROPHIES>();

type Img = Phaser.Physics.Arcade.Image;

interface GameData {
  level: number;
  score: number;
  lives?: number;
  /** Play today's daily challenge, where the power-ups and the multi-ball angles are seeded from the date. */
  daily?: boolean;
  /** The daily challenge already under way, handed from level to level so a run keeps its day past midnight UTC. */
  run?: DailyRun | null;
  /** Play the level drawn in the editor or opened from a link: one level, with no best score and no trophies. */
  custom?: boolean;
  /** Rows of a shared level, so it runs without overwriting the player's own saved level. */
  layout?: readonly string[];
  /** The menu's EDITOR choice: open the level editor instead of a game. */
  editor?: boolean;
}

/** How each power-up looks; how likely each is lives with the drop rules in ../drops. */
const POWERUPS: Record<PowerUpKind, { color: number; label: string }> = {
  wide: { color: COLORS.green, label: 'W' },
  multi: { color: COLORS.purple, label: 'M' },
  slow: { color: COLORS.yellow, label: 'S' },
  life: { color: COLORS.pink, label: '+' },
};

const KEYBOARD_PADDLE_SPEED = 720;

export class GameScene extends Phaser.Scene {
  private level = 0;
  private score = 0;
  private lives = START_LIVES;
  private combo = 0;
  private speedFactor = 1;
  private stuck = true;
  private levelDone = false;
  private targetX = WIDTH / 2;
  /** The daily challenge being played, or null in a normal game. */
  private daily: DailyRun | null = null;
  /** Random choices by part: seeded in a daily challenge, Math.random otherwise. */
  private dice = diceFor(null);
  /** The rows of bricks being played (see LEVELS). */
  private layout: readonly string[] = layoutFor(0);
  /** True when the level is the player's own, which earns no best score and no trophies. */
  private custom = false;
  /** Rows of a shared custom level, kept so restart and rematch replay it instead of the saved design. */
  private customLayout: readonly string[] | undefined;
  /** True when this start only passes through to the level editor. */
  private toEditor = false;

  private paddle!: Img;
  private balls!: Phaser.Physics.Arcade.Group;
  private bricks!: Phaser.Physics.Arcade.StaticGroup;
  private powerups!: Phaser.Physics.Arcade.Group;
  private burst!: Phaser.GameObjects.Particles.ParticleEmitter;

  private scoreText!: Phaser.GameObjects.Text;
  private comboText!: Phaser.GameObjects.Text;
  private levelText!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;
  private lifeIcons: Phaser.GameObjects.Image[] = [];
  private controls!: ArcadeControls;
  private pause!: PauseController;

  private wideTimer?: Phaser.Time.TimerEvent;
  private slowTimer?: Phaser.Time.TimerEvent;

  constructor() {
    super(SCENE.game);
  }

  init(data: GameData): void {
    this.level = data.level ?? 0;
    this.score = data.score ?? 0;
    this.lives = data.lives ?? START_LIVES;
    this.combo = 0;
    this.speedFactor = 1;
    this.stuck = true;
    this.levelDone = false;
    this.targetX = WIDTH / 2;
    this.lifeIcons = [];
    this.wideTimer = undefined;
    this.slowTimer = undefined;
    // Daily: the drops and multi-ball angles are seeded from the date, so everyone gets the same ones today.
    this.daily = data.run ?? dailyRunFrom(data, GAME_ID);
    this.dice = diceFor(this.daily);

    this.custom = data.custom === true;
    this.customLayout = undefined;
    this.toEditor = data.editor === true;
    this.layout = layoutFor(this.level);
    if (this.custom) {
      // A custom run is its one level from the start, and never a daily challenge.
      this.level = 0;
      this.score = 0;
      this.lives = START_LIVES;
      this.daily = null;
      this.dice = diceFor(null);
      // The saved level (or a shared level's rows) is read through its checks; one with no brick left goes back to the editor.
      const layout = data.layout ?? gridToLayout(loadCustomGrid());
      if (layoutProblem(layout)) this.toEditor = true;
      else {
        this.layout = layout;
        if (data.layout) this.customLayout = data.layout;
      }
    }
  }

  private get ballSpeed(): number {
    return ballSpeed(this.level, this.speedFactor);
  }

  create(): void {
    if (this.toEditor) {
      this.scene.start(EDITOR_SCENE);
      return;
    }
    fadeInScene(this);
    this.drawBackground();

    this.physics.world.setBoundsCollision(true, true, true, false);

    this.paddle = this.physics.add.image(WIDTH / 2, PADDLE_Y, 'paddle').setTint(COLORS.cyan).setImmovable(true);
    this.paddle.setCollideWorldBounds(true);
    addGlow(this.paddle, COLORS.cyan, 4);

    this.balls = this.physics.add.group();
    this.powerups = this.physics.add.group();
    this.bricks = this.physics.add.staticGroup();
    this.buildLevel();

    // Same emitter as the other games, kept at Breakout's original depth (below the HUD).
    this.burst = burstEmitter(this, 340).setDepth(0);

    this.spawnBall(true);

    this.physics.add.collider(this.paddle, this.balls, (a, b) => this.onPaddleHit(this.pick(a, b, 'ball')));
    this.physics.add.collider(this.balls, this.bricks, (a, b) =>
      this.onBrickHit(this.pick(a, b, 'ball'), this.pick(a, b, 'brick')),
    );
    this.physics.add.overlap(this.paddle, this.powerups, (a, b) => this.collectPowerUp(this.pick(a, b, 'pill')));
    this.physics.world.on('worldbounds', () => tone({ freq: 300, duration: 0.05, volume: 0.04 }));

    this.createHud();
    this.bindInput();
    showBanner(this, this.custom ? 'CUSTOM LEVEL' : `LEVEL ${this.level + 1}`);
  }

  // ---------------------------------------------------------------- setup

  private drawBackground(): void {
    const g = this.add.graphics();
    g.lineStyle(1, COLORS.purple, 0.08);
    for (let x = 0; x <= WIDTH; x += 40) g.lineBetween(x, 0, x, HEIGHT);
    for (let y = 0; y <= HEIGHT; y += 40) g.lineBetween(0, y, WIDTH, y);
  }

  private buildLevel(): void {
    const layout = this.layout;
    // What each brick holds is rolled here, a part per level, so it does not depend on the order they break in.
    const drops = rollDrops(layout, this.dice(`powerups:${this.level}`).next, POWERUP_CHANCE);

    layout.forEach((row, r) => {
      [...row].forEach((cell, c) => {
        const hp = Number(cell);
        if (!hp) return;
        const { x, y } = brickCenter(c, r);
        const color = hp >= 3 ? COLORS.white : ROW_COLORS[r % ROW_COLORS.length];
        const brick = this.bricks.create(x, y, 'brick') as Img;
        brick.setTint(color).setData({ hp, maxHp: hp, color, drop: drops[r][c] });
        this.styleBrick(brick);

        // Pop in row by row for a bit of flair.
        const targetAlpha = brick.alpha;
        brick.setAlpha(0).setScale(0.4);
        this.tweens.add({
          targets: brick,
          alpha: targetAlpha,
          scale: 1,
          duration: 350,
          delay: r * 60 + c * 25,
          ease: 'Back.easeOut',
        });
      });
    });
  }

  /** Armored bricks look dimmer the more damage they've taken. */
  private styleBrick(brick: Img): void {
    const hp = brick.getData('hp') as number;
    const maxHp = brick.getData('maxHp') as number;
    brick.setAlpha(maxHp === 1 ? 0.95 : 0.45 + 0.55 * (hp / maxHp));
  }

  private spawnBall(attached: boolean, from?: Img): Img {
    const x = from?.x ?? this.paddle.x;
    const y = from?.y ?? PADDLE_Y - 8 - BALL_RADIUS - 2;
    const ball = this.balls.create(x, y, 'ball') as Img;
    ball.setCircle(BALL_RADIUS).setBounce(1).setCollideWorldBounds(true);
    (ball.body as Phaser.Physics.Arcade.Body).onWorldBounds = true;
    addGlow(ball, COLORS.white, 4);

    const trail = this.add.particles(0, 0, sparkTexture(this), {
      follow: ball,
      lifespan: 260,
      frequency: 16,
      scale: { start: 1.2, end: 0 },
      alpha: { start: 0.5, end: 0 },
      tint: COLORS.cyan,
      blendMode: Phaser.BlendModes.ADD,
    });
    trail.setDepth(-1);
    ball.setData('trail', trail);

    if (!attached) {
      const { vx, vy } = velocityAt(multiBallAngle(this.dice(`multi:${this.level}`)), this.ballSpeed);
      ball.setVelocity(vx, vy);
    }
    return ball;
  }

  private createHud(): void {
    const style = HUD_STYLE;
    this.scoreText = this.add.text(WIDTH / 2, 24, '', style).setOrigin(0.5);
    this.comboText = this.add.text(WIDTH / 2, 50, '', { ...style, fontSize: '12px', color: '#ffe45e' }).setOrigin(0.5);
    this.levelText = this.add.text(WIDTH - 20, 24, this.levelLabel, style).setOrigin(1, 0.5);
    const launch = isTouchDevice() ? 'TAP TO LAUNCH' : `CLICK OR ${helpKeys('action', 'SPACE').toUpperCase()} TO LAUNCH`;
    this.hint = blinkingPrompt(this, WIDTH / 2, PADDLE_Y - 70, launch, 12).setAlpha(0.8);
    // Top left: the daily challenge's label.
    if (this.daily) dailyHudLabel(this, 20, 16, GAME_ID, this.daily);
    this.updateHud();
    this.updateLives();
  }

  private bindInput(): void {
    // Keyboard, gamepad and touch all go through the shared controls; pause, mute and
    // auto-pause on blur come from the shared pause controller.
    this.controls = new ArcadeControls(this);
    // Restart always goes back to level 1, not the level in progress.
    this.pause = new PauseController(this, this.controls, {
      canPause: () => !this.levelDone,
      restartData: { level: 0, score: 0, daily: this.daily !== null, custom: this.custom, ...(this.customLayout && { layout: this.customLayout }) },
    });

    this.input.on('pointermove', (p: Phaser.Input.Pointer) => (this.targetX = p.x));
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.pause.isPaused) return;
      this.targetX = p.x;
      this.launch();
    });
  }

  // ---------------------------------------------------------------- loop

  update(_time: number, deltaMs: number): void {
    // On the way to the editor nothing was built.
    if (this.toEditor) return;
    if (this.pause.isPaused) return;
    const dt = frameSeconds(deltaMs);

    if (this.controls.justPressed('action') || this.controls.justPressed('up')) this.launch();

    // Keys, d-pad and stick nudge the target (the stick is analog); the pointer sets it directly.
    const dir = this.controls.axisX;
    if (dir !== 0) this.targetX += dir * KEYBOARD_PADDLE_SPEED * dt;
    const half = this.paddle.displayWidth / 2;
    this.targetX = Phaser.Math.Clamp(this.targetX, half, WIDTH - half);
    this.paddle.setVelocityX(Phaser.Math.Clamp((this.targetX - this.paddle.x) * 18, -PADDLE_MAX_VX, PADDLE_MAX_VX));

    for (const obj of this.balls.getChildren()) {
      const ball = obj as Img;
      const body = ball.body as Phaser.Physics.Arcade.Body;
      if (this.stuck) {
        body.reset(this.paddle.x, PADDLE_Y - 8 - BALL_RADIUS - 2);
        continue;
      }
      if (ball.y > HEIGHT + 30) {
        this.removeBall(ball);
        continue;
      }
      this.normalizeVelocity(body);
    }

    for (const obj of this.powerups.getChildren()) {
      const pill = obj as Img;
      (pill.getData('label') as Phaser.GameObjects.Text).setPosition(pill.x, pill.y);
      if (pill.y > HEIGHT + 20) this.removePowerUp(pill);
    }

    if (!this.stuck && !this.levelDone && this.balls.countActive() === 0) this.loseLife();
  }

  /** Keeps ball speed constant and stops it from getting stuck in near-horizontal loops. */
  private normalizeVelocity(body: Phaser.Physics.Arcade.Body): void {
    const { vx, vy } = normalizeVelocity(body.velocity.x, body.velocity.y, this.ballSpeed);
    body.velocity.set(vx, vy);
  }

  // ---------------------------------------------------------------- events

  private launch(): void {
    if (!this.stuck || this.levelDone || this.pause.isPaused) return;
    this.stuck = false;
    this.hint.setVisible(false);
    const ball = this.balls.getFirstAlive() as Img | null;
    if (!ball) return;
    const { vx, vy } = velocityAt(launchAngle(this.paddle.body!.velocity.x), this.ballSpeed);
    ball.setVelocity(vx, vy);
    tone({ freq: 440, toFreq: 880, duration: 0.12 });
  }

  private onPaddleHit(ball: Img): void {
    if (this.stuck) return;
    // Bounce angle depends on where the ball hit the paddle: edges send it wide.
    const { vx, vy } = velocityAt(paddleBounceAngle(ball.x, this.paddle.x, this.paddle.displayWidth / 2), this.ballSpeed);
    ball.setVelocity(vx, vy);

    this.combo = 0;
    this.updateHud();
    tone({ freq: 220, toFreq: 330, duration: 0.08, type: 'triangle', volume: 0.1 });
    // From full height each time: a second ball landing mid-squash would otherwise yoyo back to the squashed height.
    this.tweens.add({ targets: this.paddle, scaleY: { from: 1, to: 0.6 }, duration: 60, yoyo: true });
  }

  private onBrickHit(_ball: Img, brick: Img): void {
    if (!brick.active) return;
    const hp = brickHpAfterHit(brick.getData('hp') as number);
    const color = brick.getData('color') as number;

    if (hp > 0) {
      brick.setData('hp', hp);
      this.styleBrick(brick);
      brick.setTint(COLORS.white).setTintMode(Phaser.TintModes.FILL);
      this.time.delayedCall(60, () => brick.active && brick.setTint(color).setTintMode(Phaser.TintModes.MULTIPLY));
      tone({ freq: 160, duration: 0.06, type: 'sawtooth', volume: 0.06 });
      return;
    }

    const broken = breakBrick(this.combo, brick.getData('maxHp') as number);
    this.combo = broken.combo;
    if (!this.custom) reach('breakout.combo', this.combo);
    const points = broken.points;
    this.score += points;
    this.updateHud();
    floatText(this, brick.x, brick.y, `+${points}`, color);

    this.burst.setParticleTint(color);
    this.burst.explode(18, brick.x, brick.y);
    impact(this, this.controls, 70, 0.004);
    tone({ freq: 520 + Math.min(this.combo, 12) * 60, duration: 0.09, volume: 0.07 });
    const drop = brick.getData('drop') as PowerUpKind | null;
    if (drop) this.spawnPowerUp(brick.x, brick.y, drop);
    brick.destroy();

    if (this.bricks.countActive() === 0) this.clearLevel();
  }

  private spawnPowerUp(x: number, y: number, kind: PowerUpKind): void {
    const { color, label } = POWERUPS[kind];

    const pill = this.powerups.create(x, y, 'pill') as Img;
    pill.setTint(color).setVelocityY(150).setData('kind', kind);
    addGlow(pill, color, 3);
    const text = this.add
      .text(x, y, label, { fontFamily: PIXEL_FONT, fontSize: '10px', color: '#05050d' })
      .setOrigin(0.5)
      .setDepth(1);
    pill.setData('label', text);
  }

  private removePowerUp(pill: Img): void {
    (pill.getData('label') as Phaser.GameObjects.Text).destroy();
    pill.destroy();
  }

  private collectPowerUp(pill: Img): void {
    if (!pill.active) return;
    const kind = pill.getData('kind') as PowerUpKind;
    const { color } = POWERUPS[kind];
    this.removePowerUp(pill);
    this.burst.setParticleTint(color);
    this.burst.explode(24, this.paddle.x, PADDLE_Y);
    tone({ freq: 660, toFreq: 1320, duration: 0.2, type: 'triangle', volume: 0.1 });

    // A MULTI splits from the first ball in play; while the ball sits on the paddle it adds none.
    const source = (this.balls.getFirstAlive() as Img | null) ?? undefined;
    const effect = collectPowerUp(kind, {
      lives: this.lives,
      speedFactor: this.speedFactor,
      ballInPlay: !this.stuck && source !== undefined,
    });
    switch (kind) {
      case 'wide':
        this.tweens.add({ targets: this.paddle, scaleX: 1.5, duration: 200, ease: 'Back.easeOut' });
        this.wideTimer?.remove();
        this.wideTimer = this.time.delayedCall(WIDE_DURATION_MS, () =>
          this.tweens.add({ targets: this.paddle, scaleX: 1, duration: 200 }),
        );
        floatText(this, this.paddle.x, PADDLE_Y - 30, 'WIDE', color);
        break;
      case 'multi': {
        if (source && effect.extraBalls > 0) {
          for (let i = 0; i < effect.extraBalls; i++) this.spawnBall(false, source);
          if (!this.custom) reach('breakout.multi', this.balls.countActive());
        }
        floatText(this, this.paddle.x, PADDLE_Y - 30, 'MULTI', color);
        break;
      }
      case 'slow':
        this.speedFactor = effect.speedFactor;
        this.slowTimer?.remove();
        this.slowTimer = this.time.delayedCall(SLOW_DURATION_MS, () => (this.speedFactor = 1));
        floatText(this, this.paddle.x, PADDLE_Y - 30, 'SLOW', color);
        break;
      case 'life':
        this.lives = effect.lives;
        this.updateLives();
        floatText(this, this.paddle.x, PADDLE_Y - 30, '1UP', color);
        break;
    }
  }

  private removeBall(ball: Img): void {
    const trail = ball.getData('trail') as Phaser.GameObjects.Particles.ParticleEmitter;
    trail.stop();
    this.time.delayedCall(300, () => trail.destroy());
    ball.destroy();
  }

  private loseLife(): void {
    const lost = loseLife(this.lives);
    this.lives = lost.lives;
    this.combo = 0;
    this.updateLives();
    this.updateHud();
    impact(this, this.controls, 250, 0.012);
    if (!reducedMotion()) this.cameras.main.flash(200, 255, 46, 151);
    noise(0.35, 0.12);
    tone({ freq: 300, toFreq: 60, duration: 0.5, type: 'sawtooth', volume: 0.08 });

    // Clear lingering power-ups so a fresh ball starts clean.
    for (const p of [...this.powerups.getChildren()]) this.removePowerUp(p as Img);
    this.wideTimer?.remove();
    this.slowTimer?.remove();
    this.speedFactor = 1;
    this.tweens.add({ targets: this.paddle, scaleX: 1, duration: 150 });

    if (lost.gameOver) {
      this.levelDone = true;
      if (this.custom) {
        this.time.delayedCall(700, () => this.showCustomResult('GAME OVER', COLORS.pink, false));
        return;
      }
      endRun(this, { gameId: GAME_ID, score: this.score, detail: `REACHED LEVEL ${this.level + 1}`, ...dailyOutcome(this.daily) }, 700);
      return;
    }
    this.stuck = true;
    this.spawnBall(true);
    this.hint.setVisible(true);
  }

  private clearLevel(): void {
    this.levelDone = true;
    if (!this.custom) unlock('breakout.clear');
    const bonus = levelBonus(this.level);
    this.score += bonus;
    this.updateHud();

    // We're usually inside a ball/brick collision callback here, so freeze the balls now
    // and destroy them after the physics step finishes.
    for (const b of [...this.balls.getChildren()]) {
      const ball = b as Img;
      this.burst.setParticleTint(COLORS.cyan);
      this.burst.explode(20, ball.x, ball.y);
      (ball.body as Phaser.Physics.Arcade.Body).enable = false;
      ball.setVisible(false);
      this.time.delayedCall(0, () => this.removeBall(ball));
    }
    for (const p of [...this.powerups.getChildren()]) this.removePowerUp(p as Img);

    // A custom level is the whole run: it ends here, with no next level.
    if (this.custom) {
      this.time.delayedCall(500, () => this.showCustomResult('LEVEL CLEAR', COLORS.green));
      return;
    }

    playNotes(this, SUCCESS_NOTES, { stepMs: 110, duration: 0.18, type: 'triangle', volume: 0.1 });
    showBanner(this, `LEVEL CLEAR\n+${bonus}`, COLORS.green);
    this.time.delayedCall(1800, () => {
      fadeOutScene(this);
      this.cameras.main.once('camerafadeoutcomplete', () =>
        this.scene.restart({ level: this.level + 1, score: this.score, lives: this.lives, run: this.daily }),
      );
    });
  }

  /**
   * The end of a run on a custom level, won or lost: the result screen two-player matches use, which
   * counts the play but keeps no score, so the best score and the top five stay as they were.
   */
  private showCustomResult(title: string, color: number, jingle = true): void {
    showMatchResult(this, this.controls, {
      gameId: GAME_ID,
      title,
      color,
      tally: this.score.toLocaleString(),
      jingle,
      rematchData: { level: 0, score: 0, custom: true, ...(this.customLayout && { layout: this.customLayout }) },
    });
  }

  // ---------------------------------------------------------------- hud

  private get levelLabel(): string {
    return this.custom ? 'CUSTOM' : `LV ${this.level + 1}`;
  }

  private updateHud(): void {
    if (!this.custom) reach('breakout.score', this.score);
    this.scoreText.setText(this.score.toLocaleString());
    this.comboText.setText(comboLabel(this.combo));
  }

  private updateLives(): void {
    this.lifeIcons.forEach((i) => i.destroy());
    this.lifeIcons = Array.from({ length: Math.max(this.lives, 0) }, (_, i) =>
      this.add.image(WIDTH - 26 - i * 20, 50, 'ball').setTint(COLORS.pink).setScale(0.8),
    );
    this.levelText.setText(this.levelLabel);
  }

  /** Arcade collider callbacks don't guarantee argument order, so find the object by texture key. */
  private pick(a: unknown, b: unknown, key: string): Img {
    return ((a as Img).texture?.key === key ? a : b) as Img;
  }
}
