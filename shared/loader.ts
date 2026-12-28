/** The loading placeholder every game page starts with (build/game-pages.ts). No Phaser here, so a game on another engine can use it too. */

/** Removes the static "loading" placeholder once the game has drawn its first frame. */
export function hideLoader(): void {
  document.querySelector('.game-loading')?.remove();
}

/**
 * Replaces the loading placeholder with a short failure message and a way back to the hub.
 * Does nothing once the game has drawn its first frame (the placeholder is gone by then).
 */
export function showBootError(): void {
  const loader = document.querySelector<HTMLElement>('.game-loading');
  if (!loader || loader.classList.contains('failed')) return;
  loader.classList.add('failed');
  loader.removeAttribute('aria-hidden');
  loader.setAttribute('role', 'alert');
  const box = document.createElement('div');
  const message = document.createElement('p');
  message.textContent = "THIS GAME COULDN'T START";
  const hint = document.createElement('p');
  hint.className = 'game-loading-hint';
  hint.textContent = 'Try reloading the page.';
  const link = document.createElement('a');
  link.href = '../../';
  link.textContent = 'BACK TO THE ARCADE';
  box.append(message, hint, link);
  loader.replaceChildren(box);
}
