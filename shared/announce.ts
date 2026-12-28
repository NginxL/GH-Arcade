/**
 * Says what happens on the canvas to screen readers, which cannot see it: the option a menu is on,
 * a pause, a result. The game page carries a hidden live region for it (build/game-pages.ts), and
 * the shared menu, pause menu and end screens speak through it, so a game gets this for free.
 * No Phaser here.
 */
export const ANNOUNCER_ID = 'announcer';

let parts: string[] = [];

/** Reads `text` out when the screen reader is next free. What is announced in one go is read as one message, in order. */
export function announce(text: string): void {
  if (parts.push(text) > 1) return;
  queueMicrotask(() => {
    const message = parts.reduce((all, part) => all + (/[.!?]$/.test(all) ? ' ' : '. ') + part);
    parts = [];
    const region = typeof document === 'undefined' ? null : document.getElementById?.(ANNOUNCER_ID);
    if (!region) return;
    // The same words twice in a row are no change to the page, and would not be read again.
    region.textContent = region.textContent === message ? `${message}\u00a0` : message;
  });
}

/** Names the canvas after the game and its controls, as written on the page. */
export function nameCanvas(canvas: HTMLCanvasElement): void {
  const label = document.getElementById('game')?.dataset.label;
  if (!label) return;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', label);
}
