/** Whether the page is zoomed in, leaving out the rounding of browsers that report 1.0001. */
export const zoomedIn = (scale: number): boolean => scale > 1.01;

/**
 * Lets two fingers on the game zoom and move a page that is zoomed in. At its normal size the canvas
 * takes every touch, so playing never zooms by accident; zoomed in, it can fill the whole screen, and
 * without this there would be no place left to pinch back. One finger still plays.
 */
export function letZoomOut(): void {
  const view = window.visualViewport;
  if (!view) return;
  // The class lifts touch-action on the canvas (game-shell.css).
  view.addEventListener('resize', () => document.documentElement.classList.toggle('zoomed', zoomedIn(view.scale)));
  // Phaser cancels the touches it hears of, and a canceled touch does not zoom.
  const keep = (e: TouchEvent) => {
    if (zoomedIn(view.scale) && e.touches.length > 1) e.stopImmediatePropagation();
  };
  window.addEventListener('touchstart', keep, { capture: true, passive: true });
  window.addEventListener('touchmove', keep, { capture: true, passive: true });
}
