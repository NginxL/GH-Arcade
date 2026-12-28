import Phaser from 'phaser';
import { nameCanvas } from './announce';
import { bootPage, followGameSpeed } from './boot';
import { hideLoader, initGameChrome, showBootError } from './chrome';
import { markRunStart, simDelta } from './frame';
import { SCENE } from './scenes';
import { getSettings } from './settings';
import { PIXEL_FONT } from './ui';

export interface ArcadeGameOptions {
  width?: number;
  height?: number;
  backgroundColor?: string;
  scenes: Phaser.Types.Scenes.SceneType[];
  physics?: Phaser.Types.Core.PhysicsConfig;
}

/**
 * With reduced motion on, camera shake and flash become no-ops for every game, so no game has to
 * remember to check the setting before each effect. The setting is read on every call, so turning
 * it on or off from the pause menu takes effect straight away.
 */
function applyReducedMotion(): void {
  const proto = Phaser.Cameras.Scene2D.Camera.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
  if (proto.__motionAware) return;
  for (const effect of ['shake', 'flash']) {
    const original = proto[effect];
    proto[effect] = function (this: unknown, ...args: unknown[]) {
      return getSettings().reducedMotion ? this : original.apply(this, args);
    };
  }
  proto.__motionAware = () => true;
}

/**
 * The game speed assist, for every game at once: each frame's length is shortened by the `gameSpeed`
 * setting before Phaser steps the game. Everything that runs from the frame time slows together:
 * a scene's update() (and so `frameMs` / `frameSeconds`), timers, tweens, physics, animations and
 * particles. The setting is followed live, so a change from the pause menu or the hub applies at once.
 *
 * Clear the previous run in the menu or on the game-over screen. Explicit RESTART, REMATCH and
 * each new Crates level clear it where they start the next run; rounds and turns within a match
 * keep it. PauseController marks frames actually played below full speed.
 */
function applyGameSpeed(game: Phaser.Game): void {
  followGameSpeed();
  markRunStart();
  const step = game.step;
  game.step = (time: number, delta: number) => {
    if (game.scene.isActive(SCENE.menu) || game.scene.isActive(SCENE.gameOver)) markRunStart();
    step.call(game, time, simDelta(delta));
  };
  // Phaser binds the step when it starts its loop, normally after this; if it already has, hand it the new one.
  if (game.loop.running) game.loop.callback = game.step;
}

/** Standard Phaser setup for arcade games: fixed logical resolution scaled to fit any screen. */
function createArcadeGame(opts: ArcadeGameOptions): Phaser.Game {
  applyReducedMotion();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    width: opts.width ?? 800,
    height: opts.height ?? 600,
    backgroundColor: opts.backgroundColor ?? '#05050d',
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    physics: opts.physics ?? { default: 'arcade', arcade: { debug: false } },
    // Three pointers so a touch stick and two buttons can be held at once; gamepads via the Gamepad API.
    input: { activePointers: 3, gamepad: true },
    scene: opts.scenes,
  });
  applyGameSpeed(game);
  // Swap the page's "loading" placeholder for the game once its first frame is drawn.
  game.events.once(Phaser.Core.Events.POST_RENDER, () => {
    nameCanvas(game.canvas);
    hideLoader();
  });
  // Handy for debugging and automated tests in `npm run dev`; stripped from production builds.
  if (import.meta.env.DEV) (window as unknown as { game: Phaser.Game }).game = game;
  return game;
}

/**
 * Waits (briefly) for the pixel font so Phaser doesn't render text in the fallback font, then starts the game.
 * Use this from each game's main.ts.
 */
export async function startArcadeGame(opts: ArcadeGameOptions): Promise<Phaser.Game> {
  bootPage();
  initGameChrome((opts.width ?? 800) / (opts.height ?? 600));
  try {
    await Promise.race([document.fonts.load(`16px ${PIXEL_FONT}`), new Promise((r) => setTimeout(r, 1500))]);
  } catch {
    /* font loading unsupported; fall back to monospace */
  }
  try {
    return createArcadeGame(opts);
  } catch (err) {
    showBootError();
    throw err;
  }
}
