import type { GameEntry } from '../../games/registry';
import { unplayedGames } from '../../shared/achievements';
import type { StatsFor } from './cards';
import { escapeHtml } from './html';

/** How many games the line names. */
export const SUGGESTED = 3;

/** Tags that say how a game can be played rather than what it is like. */
const NOT_A_TASTE = new Set(['daily', '2-player']);

/**
 * The unplayed games to suggest, best guess first: the more a game has in common with the ones played
 * most, the earlier it comes. Ties, and everything before the first play, keep the arcade's own order.
 */
export function suggested(games: readonly GameEntry[], unplayed: readonly string[], statsFor: StatsFor): GameEntry[] {
  const taste = new Map<string, number>();
  for (const game of games) for (const tag of game.tags) if (!NOT_A_TASTE.has(tag)) taste.set(tag, (taste.get(tag) ?? 0) + statsFor(game.slug).plays);
  const fit = (game: GameEntry) => Math.max(0, ...game.tags.map((tag) => taste.get(tag) ?? 0));
  return games.filter((game) => unplayed.includes(game.slug)).sort((a, b) => fit(b) - fit(a));
}

/**
 * The hub's line about games not played yet: a few to try next, and a button that opens any one of
 * them. It is gone once every game has been played. `hrefFor` is where a game's card links to.
 * Returns a function that brings the line up to date, for whenever the cards are redrawn.
 */
export function initTryNext(games: readonly GameEntry[], statsFor: StatsFor, hrefFor: (slug: string) => string): () => void {
  const line = document.querySelector<HTMLParagraphElement>('#try-next')!;
  const names = line.querySelector<HTMLSpanElement>('span')!;
  line.querySelector('button')!.addEventListener('click', () => {
    const left = unplayedGames();
    if (left.length) window.location.href = hrefFor(left[Math.floor(Math.random() * left.length)]);
  });
  let shown = '';
  return () => {
    const next = suggested(games, unplayedGames(), statsFor);
    line.hidden = next.length === 0;
    const links = next.slice(0, SUGGESTED).map((g) => `<a href="${escapeHtml(hrefFor(g.slug))}">${escapeHtml(g.title)}</a>`);
    const html = `${next.length === games.length ? 'Good ones to start with' : 'Not played yet'}: ${links.join(' · ')}`;
    // Only when it changes, so a link that has the focus keeps it (the cards are redrawn on every keystroke).
    if (html !== shown) names.innerHTML = shown = html;
  };
}
