/**
 * Links that open a game on one of its menu modes, e.g. games/stack/?mode=daily. The hub uses them
 * for a daily challenge that is still waiting, and a shared daily result carries one. No Phaser here.
 */

/** The query parameter that names the mode, as in "?mode=daily". */
export const MODE_PARAM = 'mode';

/** A mode's name in a link: its menu label in lower case with dashes, so "2 PLAYERS" is "2-players". */
export function modeSlug(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** The query parameter that names a daily challenge's day, as in "?mode=daily&day=2026-11-13". */
export const DAY_PARAM = 'day';

/** The query parameter that carries a score to beat from a shared result, as in "?beat=12400". */
export const BEAT_PARAM = 'beat';

/** Scores above this in a shared link are clamped on write and ignored on read. */
export const MAX_BEAT = 1_000_000_000;

/**
 * Adds a whole target score (clamped to MAX_BEAT) to a game URL, or leaves the URL alone when
 * `score` is below 1 or not finite.
 */
export function withBeat(url: string, score: number): string {
  if (!Number.isFinite(score)) return url;
  const beat = Math.min(Math.floor(score), MAX_BEAT);
  return beat > 0 ? `${url}${url.includes('?') ? '&' : '?'}${BEAT_PARAM}=${beat}` : url;
}

/**
 * The target score a page address asks the player to beat (`search` is `location.search`), or null
 * when it names none that is valid: digits only, positive, and at most MAX_BEAT.
 */
export function linkedBeat(search: string): number | null {
  let wanted: string | null = null;
  try {
    wanted = new URLSearchParams(search).get(BEAT_PARAM);
  } catch {
    /* an address that cannot be parsed asks for nothing */
  }
  if (!wanted || !/^\d+$/.test(wanted)) return null;
  const score = Number(wanted);
  return score > 0 && score <= MAX_BEAT ? score : null;
}

/**
 * The query string that opens a game's menu on the mode with this label, e.g. "?mode=daily". Give
 * the `day` of a daily challenge to link to that day's board: "?mode=daily&day=2026-11-13".
 */
export function modeQuery(label: string, day?: string): string {
  return `?${MODE_PARAM}=${modeSlug(label)}${day ? `&${DAY_PARAM}=${day}` : ''}`;
}

const DAY_MS = 86_400_000;

/**
 * The daily challenge day a page address asks for (`search` is the page's `location.search`), or
 * null when it names none that can be played: the day must be a real yyyy-mm-dd date, not after
 * `today`, and one of the last `keepDays` days counting today.
 */
export function linkedDay(search: string, today: string, keepDays: number): string | null {
  let wanted: string | null = null;
  try {
    wanted = new URLSearchParams(search).get(DAY_PARAM);
  } catch {
    /* an address that cannot be parsed asks for nothing */
  }
  if (!wanted || !/^\d{4}-\d{2}-\d{2}$/.test(wanted)) return null;
  const then = Date.parse(`${wanted}T00:00:00Z`);
  const now = Date.parse(`${today}T00:00:00Z`);
  // Date.parse accepts 2026-02-31 as early March; a real day reads back as itself.
  if (Number.isNaN(then) || Number.isNaN(now) || new Date(then).toISOString().slice(0, 10) !== wanted) return null;
  const age = Math.round((now - then) / DAY_MS);
  return age >= 0 && age < keepDays ? wanted : null;
}

function withoutParam(search: string, param: string): string {
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(search);
  } catch {
    return search;
  }
  if (!params.has(param)) return search;
  params.delete(param);
  const rest = params.toString();
  return rest ? `?${rest}` : '';
}

/**
 * A page address's query without its linked day (the mode and anything else stay), as `location.search`
 * would give it: "" when nothing is left. The games drop the day once a run has been played from it,
 * so the next DAILY pick in the same tab is today's challenge and not the linked one again.
 */
export function withoutDay(search: string): string {
  return withoutParam(search, DAY_PARAM);
}

/**
 * A page address's query without its target score (the mode, day and anything else stay), as
 * `location.search` would give it: "" when nothing is left. Dropped after one run so later runs in
 * the same tab are normal again.
 */
export function withoutBeat(search: string): string {
  return withoutParam(search, BEAT_PARAM);
}

/**
 * Which of a menu's modes a page address asks for: the index of the label that `search` (the page's
 * `location.search`) names, or 0 (the first mode) when it names none of them.
 */
export function modeIndex(labels: readonly string[], search: string): number {
  const index = labels.findIndex((label) => modeAsked(search, label));
  return index < 0 ? 0 : index;
}

/** Whether a page address asks for the mode with this label. */
export function modeAsked(search: string, label: string): boolean {
  try {
    const wanted = new URLSearchParams(search).get(MODE_PARAM);
    return !!wanted && modeSlug(wanted) === modeSlug(label);
  } catch {
    return false; // An address that cannot be parsed asks for nothing.
  }
}

/** The score this page's own address asks the player to beat, or null. */
export function scoreToBeat(): number | null {
  return linkedBeat(typeof window === 'undefined' ? '' : (window.location?.search ?? ''));
}

/** How a run compares to a shared link's target. */
export function beatResultLine(score: number, target: number): string {
  if (score > target) return 'YOU BEAT IT';
  if (score === target) return 'TIED IT';
  return `${(target - score).toLocaleString()} SHORT`;
}

/**
 * The end screen's line about the target in this page's address, or null when it has none. A target is
 * for one run, so this also takes it out of the address.
 */
export function takeBeatResult(score: number): string | null {
  const target = scoreToBeat();
  if (target === null) return null;
  const { pathname, search, hash } = window.location;
  window.history.replaceState(window.history.state, '', pathname + withoutBeat(search) + hash);
  return beatResultLine(score, target);
}
