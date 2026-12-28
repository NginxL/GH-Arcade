import Phaser from 'phaser';
import { COLORS, EDITOR_SCENE, GAME_ID, HEIGHT, ROW_COLORS, WIDTH } from '../config';
import { linkedLevel, withoutLevel } from '../levels';
import { announce } from '../../../shared/announce';
import { DAILY_MODES } from '../../../shared/rng';
import { buildMenu, SCENE } from '../../../shared/scenes';
import { helpKeys } from '../../../shared/settings';
import { neonText, reducedMotion } from '../../../shared/ui';

export class MenuScene extends Phaser.Scene {
  constructor() {
    super(SCENE.menu);
  }

  create(): void {
    const shared = linkedLevel(window.location.search);
    if (shared) {
      const { pathname, search, hash } = window.location;
      window.history.replaceState(window.history.state, '', pathname + withoutLevel(search) + hash);
      if (shared.ok) {
        this.scene.start(EDITOR_SCENE, { shared: shared.grid });
        return;
      }
    }

    // Decorative falling bricks in the background.
    for (let i = 0; i < 18; i++) {
      const brick = this.add
        .image(Phaser.Math.Between(0, WIDTH), Phaser.Math.Between(-HEIGHT, HEIGHT), 'brick')
        .setTint(Phaser.Utils.Array.GetRandom(ROW_COLORS))
        .setAlpha(0.15)
        .setAngle(Phaser.Math.Between(-30, 30));
      if (reducedMotion()) continue;
      this.tweens.add({
        targets: brick,
        y: brick.y + HEIGHT * 1.5,
        angle: brick.angle + Phaser.Math.Between(-90, 90),
        duration: Phaser.Math.Between(8000, 16000),
        repeat: -1,
        onRepeat: () => brick.setX(Phaser.Math.Between(0, WIDTH)),
      });
    }

    buildMenu(this, {
      gameId: GAME_ID,
      title: ['NEON', 'BREAKOUT'],
      help: `Move: mouse / touch / ${helpKeys(['left', 'right'], '← →')} / stick    Launch: click / ${helpKeys('action', 'space')} / A\nPause: ${helpKeys('pause', 'P')} / Start    Mute: ${helpKeys('mute', 'M')}`,
      // Daily: the same power-ups from the same bricks for everyone on a given (UTC) date, with its own best score.
      // Editor: the game scene passes this choice on to the level editor (see GameScene.init).
      modes: [...DAILY_MODES, { label: 'EDITOR', data: { editor: true } }],
    });

    if (shared && !shared.ok) {
      const message = `BAD LEVEL LINK: ${shared.reason.toUpperCase()}`;
      neonText(this, WIDTH / 2, 365, message, 10, COLORS.pink);
      announce(message);
    }
  }
}
