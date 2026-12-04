import Phaser from 'phaser';
import { GAME_ID, GROUND_Y, WIDTH } from '../config';
import { drawSky } from '../draw';
import { frameSeconds } from '../../../shared/frame';
import { DAILY_MODES } from '../../../shared/rng';
import { buildMenu, SCENE } from '../../../shared/scenes';
import { helpKeys } from '../../../shared/settings';
import { NEON, reducedMotion } from '../../../shared/ui';

interface Streak {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

const STREAK_LENGTH = 0.5;

/** Title screen: a quiet sky with a few meteors crossing it behind the title. */
export class MenuScene extends Phaser.Scene {
  private streaks: Streak[] = [];
  private gfx!: Phaser.GameObjects.Graphics;

  constructor() {
    super(SCENE.menu);
  }

  create(): void {
    drawSky(this, false);
    this.gfx = this.add.graphics().setAlpha(0.5);
    this.streaks = Array.from({ length: 6 }, () => this.reset({ x: 0, y: 0, vx: 0, vy: 0 }, true));
    this.drawStreaks();

    buildMenu(this, {
      gameId: GAME_ID,
      title: ['SKY', 'GUARD'],
      colors: [NEON.cyan, NEON.orange],
      help: `Aim: mouse / ${helpKeys(['left', 'right', 'up', 'down'], 'arrows')} / stick    Fire: click / tap / ${helpKeys('action', 'Space')} / A\nShots cost charge, blasts chain, and the run lasts while a dome stands    Pause: ${helpKeys('pause', 'P')} / Start`,
      modes: DAILY_MODES,
    });
  }

  update(_time: number, deltaMs: number): void {
    if (reducedMotion()) return;
    const dt = frameSeconds(deltaMs);
    for (const s of this.streaks) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.y > GROUND_Y - 20) this.reset(s, false);
    }
    this.drawStreaks();
  }

  private reset(s: Streak, anywhere: boolean): Streak {
    s.x = Phaser.Math.Between(0, WIDTH);
    s.y = anywhere ? Phaser.Math.Between(0, GROUND_Y - 60) : -20;
    s.vx = Phaser.Math.FloatBetween(-50, 50);
    s.vy = Phaser.Math.FloatBetween(70, 150);
    return s;
  }

  private drawStreaks(): void {
    const g = this.gfx.clear();
    for (const s of this.streaks) {
      g.lineStyle(2, NEON.orange, 0.5).lineBetween(s.x - s.vx * STREAK_LENGTH, s.y - s.vy * STREAK_LENGTH, s.x, s.y);
      g.fillStyle(NEON.white, 1).fillCircle(s.x, s.y, 2.5);
    }
  }
}
