import { onUnlock } from './achievements';
import { setGameSpeed } from './frame';
import { showBootError } from './loader';
import { registerOffline } from './pwa';
import { getSettings, onSettingsChange } from './settings';
import { initStorageNotice } from './storage-notice';
import { showToast } from './toast';

/**
 * What every game page sets up before its game starts, whatever engine it runs on. The Phaser games
 * get it from startArcadeGame (shared/phaser-config.ts); a game with its own engine calls it itself.
 */
export function bootPage(): void {
  // An error before the first frame (a scene's create() throwing, a failed import, no WebGL) would
  // otherwise leave LOADING on screen forever. showBootError is a no-op once the game has rendered.
  window.addEventListener('error', showBootError);
  window.addEventListener('unhandledrejection', showBootError);
  registerOffline();
  onUnlock((t) => showToast('Trophy unlocked', t.title));
  initStorageNotice();
}

/** Keeps the speed assist (shared/frame.ts) in step with the player's setting, from now on. */
export function followGameSpeed(): void {
  setGameSpeed(getSettings().gameSpeed);
  onSettingsChange((s) => setGameSpeed(s.gameSpeed));
}
