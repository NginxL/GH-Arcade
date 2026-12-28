import type { GameEntry } from '../../games/registry';
import { modeQuery } from '../../shared/modes';
import { DAILY_MODE_LABEL, dayNumber } from '../../shared/rng';
import { isRecord, STORAGE_PREFIX } from '../../shared/storage';

/**
 * The decisions behind the hub's game cards: their order, which one was played last, where a card
 * links to and which saved choices are still valid. No DOM and no storage here: the stats and saved
 * values are passed in, so each rule can be tested on its own.
 */

export const SORTS = ['featured', 'recent', 'plays', 'title'] as const;
export type Sort = (typeof SORTS)[number];

/** What the ordering needs to know about a game's history. */
export type StatsFor = (slug: string) => { plays: number; lastPlayed?: number };

/** A game's own wording for its best, from bestLabel in its trophies.ts: null when there is nothing to show. */
export type BestLabel = (highScore: number) => string | null;

/** The best shown on a card: the game's own wording when it has one, else the arcade score. */
export function cardBest(highScore: number, label?: BestLabel): string | null {
  if (label) return label(highScore);
  return highScore > 0 ? `Best ${highScore.toLocaleString()}` : null;
}

/** Orders the cards. Ties (and games never played) keep their registry order, so the grid stays stable. */
export function sorted(list: GameEntry[], sort: Sort, statsFor: StatsFor): GameEntry[] {
  if (sort === 'featured') return list;
  const key: Record<Exclude<Sort, 'featured'>, (a: GameEntry, b: GameEntry) => number> = {
    recent: (a, b) => (statsFor(b.slug).lastPlayed ?? 0) - (statsFor(a.slug).lastPlayed ?? 0),
    plays: (a, b) => statsFor(b.slug).plays - statsFor(a.slug).plays,
    title: (a, b) => a.title.localeCompare(b.title),
  };
  return [...list].sort(key[sort]);
}

/**
 * True when a game matches what was typed in the hub's search box: every word must appear, in any
 * order and any case, somewhere in the title, the description or the tags. An empty search matches all.
 */
export function matchesSearch(game: GameEntry, query: string): boolean {
  const text = [game.title, game.description, ...game.tags].join(' ').toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => text.includes(word));
}

/** How long after its `added` date a game is still marked as new on the hub. */
export const NEW_FOR_DAYS = 30;

/**
 * True while a game should carry the "New" marker: it was added within the last NEW_FOR_DAYS days
 * (`today` is a yyyy-mm-dd date) and has not been played on this device yet.
 */
export function isNew(game: GameEntry, plays: number, today: string): boolean {
  if (!game.added || plays > 0) return false;
  const age = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${game.added}T00:00:00Z`)) / 86_400_000;
  return age >= 0 && age < NEW_FOR_DAYS;
}

/** The game with the most recent finished run, if any, so its card can say so. */
export function lastPlayedSlug(games: GameEntry[], statsFor: StatsFor): string | null {
  let best: GameEntry | null = null;
  let bestAt = 0;
  for (const g of games) {
    const at = statsFor(g.slug).lastPlayed ?? 0;
    if (at > bestAt) {
      best = g;
      bestAt = at;
    }
  }
  return best?.slug ?? null;
}

/** True for a saved board its game would offer on CONTINUE: a normal one, or today's daily (a daily of another day is dropped). */
export function boardWaiting(saved: unknown, today: string): boolean {
  return isRecord(saved) && (saved.day === 0 || saved.day === dayNumber(today));
}

/**
 * True when another tab's change to `key` can show on the hub: a full clear (`null`), the trophies and
 * stats, any game's daily record, or an unfinished board that starts or stops waiting. Boards are saved
 * on every move, so the moves in between must not redraw the cards.
 */
export function shouldRenderForStorage(
  key: string | null,
  unfinishedKeys: readonly string[],
  waiting: (storageKey: string) => boolean,
  wasWaiting: ReadonlyMap<string, boolean>,
): boolean {
  if (key === null) return true;
  if (!key.startsWith(STORAGE_PREFIX)) return false;
  const shortKey = key.slice(STORAGE_PREFIX.length);
  if (shortKey === 'trophies' || shortKey.endsWith(':daily')) return true;
  if (unfinishedKeys.includes(shortKey)) return waiting(shortKey) !== (wasWaiting.get(shortKey) ?? false);
  return false;
}

/**
 * Where a card links to. The link is relative, so it works under any base path (dev server and
 * GitHub Pages). While today's daily challenge is waiting, the card opens the game's menu on DAILY.
 */
export function cardHref(slug: string, dailyWaiting: boolean): string {
  return `games/${encodeURIComponent(slug)}/${dailyWaiting ? modeQuery(DAILY_MODE_LABEL) : ''}`;
}

/** The filter for games not played yet, saved beside the tags. No tag has a space in front. */
export const NOT_PLAYED = ' not-played';

/** The remembered filters. Tags no game has any more are dropped, and so is anything unexpected. The hub used to save one tag, or null for "All". */
export function validFilters(saved: unknown, games: GameEntry[]): string[] {
  const list: unknown[] = Array.isArray(saved) ? saved : [saved];
  const known = new Set([NOT_PLAYED, ...games.flatMap((g) => g.tags)]);
  return [...new Set(list.filter((f): f is string => typeof f === 'string' && known.has(f)))];
}

/** True for a game that every chosen filter lets through; none chosen is "All". */
export function passesFilters(game: GameEntry, filters: readonly string[], unplayed: readonly string[]): boolean {
  return filters.every((f) => (f === NOT_PLAYED ? unplayed.includes(game.slug) : game.tags.includes(f)));
}

/** The remembered order, or registry order for anything unexpected. */
export function validSort(saved: unknown): Sort {
  return SORTS.find((s) => s === saved) ?? 'featured';
}
