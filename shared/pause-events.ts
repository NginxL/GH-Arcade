/**
 * Window events linking the page's on-screen pause button (shared/chrome.ts) to the game. No Phaser
 * here, so a game on another engine can send and hear them too.
 */

/** The button was pressed: the game pauses or resumes. */
export const PAUSE_REQUEST_EVENT = 'arcade:toggle-pause';
/** The game says whether a run can be paused, and whether it is: `detail` is a PauseState. */
export const PAUSE_STATE_EVENT = 'arcade:pause-state';

export interface PauseState {
  paused: boolean;
  /** False on menus and end screens, where there is nothing to pause. */
  available: boolean;
}

/** Tells the page what its pause button should show. */
export function announcePause(detail: PauseState): void {
  window.dispatchEvent(new CustomEvent<PauseState>(PAUSE_STATE_EVENT, { detail }));
}
