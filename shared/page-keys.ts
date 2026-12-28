/** Key codes of the keys a browser presses a button or follows a link with. */
const ENTER = 13;
const SPACE = 32;

/** The page's own controls around the canvas: the toolbar, the rotate hint, the DOM panels, and the link back. */
const PAGE_BUTTON = '.game-button';
const PAGE_LINK = '.back-to-arcade';

/**
 * Gives Enter and Space back to the page buttons and the Arcade link while one of them has the
 * focus. Phaser calls preventDefault() on every key a game uses, wherever the focus is, and a
 * prevented Enter or Space presses nothing. The press is stopped on its way down, before Phaser's
 * own window listeners, so the button works and the game does not act on the same key.
 *
 * A press belongs to the page until the key is let go: a click can move the focus away (the toolbar
 * buttons blur themselves), and the repeats and the release must not reach the game after it. No Phaser here.
 */
export function givePageKeysBack(): void {
  const taken = new Set<number>();
  const isForPage = (e: KeyboardEvent): boolean => {
    const target = e.target as Partial<Element> | null;
    if (typeof target?.closest !== 'function') return false;
    if (e.keyCode !== ENTER && e.keyCode !== SPACE) return false;
    // Space scrolls or does nothing on a link, so there it stays the game's key.
    return target.closest(PAGE_BUTTON) !== null || (e.keyCode === ENTER && target.closest(PAGE_LINK) !== null);
  };
  window.addEventListener(
    'keydown',
    (e) => {
      // Only a fresh press can be the page's: a key held in the game stays the game's as the focus moves.
      if (!e.repeat) {
        if (isForPage(e)) taken.add(e.keyCode);
        else taken.delete(e.keyCode);
      }
      if (taken.has(e.keyCode)) e.stopPropagation();
    },
    true,
  );
  window.addEventListener(
    'keyup',
    (e) => {
      if (taken.delete(e.keyCode)) e.stopPropagation();
    },
    true,
  );
  // The release of a key let go in another window never arrives here.
  window.addEventListener('blur', () => taken.clear());
}
