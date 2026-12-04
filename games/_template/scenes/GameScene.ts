import Phaser from 'phaser';
import { DOT_POINTS, GAME_ID, HEIGHT, ROUND_SECONDS, SPEED, WIDTH } from '../config';
import { ArcadeControls } from '../../../shared/controls';
import { frameSeconds } from '../../../shared/frame';
import { PauseController } from '../../../shared/pause';
// +daily import { dailyOutcome, type DailyRun, dailyRunFrom } from '../../../shared/rng';
import { endRun, SCENE } from '../../../shared/scenes';
import { tone } from '../../../shared/sfx';
import { addGlow, drawGrid, fadeInScene, hudText, NEON } from '../../../shared/ui'; // -daily
// +daily import { addGlow, dailyHudLabel, drawGrid, fadeInScene, hudText, NEON } from '../../../shared/ui';

/**
 * Starter game: move the glowing square and collect dots before the timer runs out. Replace with
 * your game. Keyboard, gamepad and touch all work through ArcadeControls; P / Esc / Start pauses.
 * When the run ends, call endRun(): the shared game-over screen saves the best score and records the play.
 * tone() from shared/sfx.ts plays one sound; for a jingle of several notes, use playNotes() from the same file.
 */
export class GameScene extends Phaser.Scene {
  private player!: Phaser.Physics.Arcade.Image;
  private dot!: Phaser.Physics.Arcade.Image;
  private controls!: ArcadeControls;
  private pause!: PauseController;
  private score = 0;
  private timeLeft = ROUND_SECONDS;
  private over = false;
  private hud!: Phaser.GameObjects.Text;
  // +daily /** The daily challenge being played, or null in a normal game. */
  // +daily private daily: DailyRun | null = null;
  // +daily /** Where the dots come from: the day's seed in a Daily run, so everyone gets the same ones. */
  // +daily private random: () => number = Math.random;

  constructor() {
    super(SCENE.game);
  }

  /**
   * Scenes are reused between runs, so reset every run's state here rather than in field
   * initialisers. `data` is what the menu or PLAY AGAIN started the scene with. For a Daily mode, // -daily
   * read it with dailyRunFrom(data, GAME_ID) from shared/rng.ts and seed the run from its rng(). // -daily
   // +daily * initialisers. `data` is what the menu or PLAY AGAIN started the scene with: `{ daily: true }`
   // +daily * for a Daily run. Take every random number that shapes the run from this.daily.rng('<part>').
   */
  init(_data: object = {}): void { // -daily
  // +daily init(data: { daily?: boolean } = {}): void {
    // +daily this.daily = dailyRunFrom(data, GAME_ID);
    // +daily this.random = this.daily ? this.daily.rng('dots').next : Math.random;
    this.score = 0;
    this.timeLeft = ROUND_SECONDS;
    this.over = false;
  }

  create(): void {
    fadeInScene(this);
    drawGrid(this, WIDTH, HEIGHT);
    if (!this.textures.exists('player')) {
      const g = this.add.graphics();
      g.fillStyle(0xffffff).fillRoundedRect(0, 0, 32, 32, 6).generateTexture('player', 32, 32);
      g.clear().fillStyle(0xffffff).fillCircle(8, 8, 8).generateTexture('dot', 16, 16);
      g.destroy();
    }

    this.player = this.physics.add.image(WIDTH / 2, HEIGHT / 2, 'player').setTint(NEON.cyan).setCollideWorldBounds(true);
    addGlow(this.player, NEON.cyan, 4);
    this.dot = this.physics.add.image(0, 0, 'dot').setTint(NEON.pink);
    this.moveDot();

    this.controls = new ArcadeControls(this);
    this.pause = new PauseController(this, this.controls, { canPause: () => !this.over });
    this.hud = hudText(this, WIDTH / 2, 24, '').setOrigin(0.5);
    // +daily // Under the HUD: the daily challenge's label and today's best.
    // +daily if (this.daily) dailyHudLabel(this, WIDTH / 2, 42, GAME_ID, this.daily, { align: 'center' });

    this.physics.add.overlap(this.player, this.dot, () => {
      this.score += DOT_POINTS;
      tone({ freq: 660, toFreq: 990, duration: 0.1 });
      this.moveDot();
    });
  }

  update(_time: number, deltaMs: number): void {
    if (this.pause.isPaused || this.over) return;
    const p = this.input.activePointer;
    if (p.isDown) this.physics.moveTo(this.player, p.x, p.y, SPEED);
    else this.player.setVelocity(this.controls.axisX * SPEED, this.controls.axisY * SPEED);

    // frameSeconds caps a long frame (a background tab, a hitch), so time never jumps ahead.
    this.timeLeft -= frameSeconds(deltaMs);
    this.hud.setText(`SCORE ${this.score}   TIME ${Math.max(0, Math.ceil(this.timeLeft))}`);
    if (this.timeLeft <= 0) this.finish();
  }

  private finish(): void {
    this.over = true;
    this.player.setVelocity(0, 0);
    endRun(this, { gameId: GAME_ID, score: this.score, detail: `${this.score / DOT_POINTS} DOTS` }); // -daily
    // +daily endRun(this, { gameId: GAME_ID, score: this.score, detail: `${this.score / DOT_POINTS} DOTS`, ...dailyOutcome(this.daily) });
  }

  private moveDot(): void {
    this.dot.setPosition(Phaser.Math.Between(40, WIDTH - 40), Phaser.Math.Between(60, HEIGHT - 60)); // -daily
    // +daily // Two numbers per dot whatever the player does, so the nth dot is in the same place for everyone.
    // +daily this.dot.setPosition(40 + this.random() * (WIDTH - 80), 60 + this.random() * (HEIGHT - 120));
  }
}
