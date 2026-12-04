import Phaser from 'phaser';
import { onUnlock } from './achievements';
import { hideLoader, initGameChrome, showBootError } from './chrome';
import { markRunStart, setGameSpeed, simDelta } from './frame';
import { registerOffline } from './pwa';
import { SCENE } from './scenes';
import { getSettings, onSettingsChange } from './settings';
import { initStorageNotice } from './storage-notice';
import { showToast } from './toast';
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
 * It also keeps the "assisted run" mark (shared/frame.ts) honest: a new run can only begin from the
 * menu, the game-over screen or the pause menu's RESTART, so the mark starts afresh while one of the
 * first two is showing, and never part of the way through a run.
 */
function applyGameSpeed(game: Phaser.Game): void {
  setGameSpeed(getSettings().gameSpeed);
  markRunStart();
  onSettingsChange((s) => setGameSpeed(s.gameSpeed));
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
  game.events.once(Phaser.Core.Events.POST_RENDER, hideLoader);
  // Handy for debugging and automated tests in `npm run dev`; stripped from production builds.
  if (import.meta.env.DEV) (window as unknown as { game: Phaser.Game }).game = game;
  return game;
}

/**
 * Waits (briefly) for the pixel font so Phaser doesn't render text in the fallback font, then starts the game.
 * Use this from each game's main.ts.
 */
export async function startArcadeGame(opts: ArcadeGameOptions): Promise<Phaser.Game> {
  // An error before the first frame (a scene's create() throwing, a failed import) would otherwise
  // leave LOADING on screen forever. showBootError is a no-op once the game has rendered.
  window.addEventListener('error', showBootError);
  window.addEventListener('unhandledrejection', showBootError);
  registerOffline();
  initGameChrome((opts.width ?? 800) / (opts.height ?? 600));
  onUnlock((t) => showToast('Trophy unlocked', t.title));
  initStorageNotice();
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
