import { linkedDay, modeAsked, withoutDay } from './modes';
import { isRecord, loadJSON, saveJSON, savedNumber, STORAGE_PREFIX } from './storage';

/**
 * Seeded random numbers, for anything that should be repeatable: a daily challenge where every
 * player gets the same sequence, or a test. Games that just want variety can keep Math.random.
 * No Phaser here.
 */

export interface Rng {
  /** A float in [0, 1), like Math.random. Detached-safe: pass \`rng.next\` wherever a () => number is expected. */
  next: () => number;
  /** A whole number from min to max, both included. */
  between: (min: number, max: number) => number;
  /** One item from a non-empty list. */
  pick: <T>(list: readonly T[]) => T;
  /** A shuffled copy of the list; the original is left alone. */
  shuffle: <T>(list: readonly T[]) => T[];
}

/** FNV-1a 32-bit hash of `text` from `seed` (the standard offset basis by default). */
export function fnv1a(text: string, seed = 0x811c9dc5): number {
  let h = seed;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** A small, fast generator (mulberry32). The same seed always produces the same sequence. */
export function createRng(seed: number | string): Rng {
  let state = typeof seed === 'number' ? seed >>> 0 : fnv1a(seed);
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const between = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  return {
    next,
    between,
    pick: (list) => list[between(0, list.length - 1)],
    shuffle: (list) => {
      const out = [...list];
      for (let i = out.length - 1; i > 0; i--) {
        const j = between(0, i);
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
  };
}

/** Today's date in UTC as yyyy-mm-dd: the seed every player shares for a daily challenge. */
export function dailySeed(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/** A day as a whole number, 20261113 for 2026-11-13: how an unfinished daily board remembers its day. */
export function dayNumber(day: string): number {
  return Number(day.replaceAll('-', ''));
}

/** Milliseconds from `now` until the next daily challenge starts, which is the next midnight UTC. */
export function msUntilNextDaily(now: number = Date.now()): number {
  const DAY_MS = 86_400_000;
  return DAY_MS - (((now % DAY_MS) + DAY_MS) % DAY_MS);
}

/** A wait in words for the hub, to the minute: "5h 12m", "12m", or "under a minute". */
export function waitText(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  if (minutes < 1) return 'under a minute';
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const LEGACY_DAY = /^(.+):daily:(\d{4}-\d{2}-\d{2})$/;
/** How many days of daily results are kept per game; older ones are dropped. */
export const DAILY_KEEP = 60;
/** A game's daily bests live in one saved record, keyed by day. */
const dailyKey = (game: string) => `${game}:daily`;
const legacyByStorage = new WeakMap<Storage, Map<string, [string, string][]>>();

/** Scans `storage` once per page load and returns any legacy daily keys grouped for `game`. */
function legacyDaysFor(storage: Storage, game: string): [string, string][] | undefined {
  let byGame = legacyByStorage.get(storage);
  if (!byGame) {
    byGame = new Map();
    const len = storage.length;
    for (let i = 0; i < len; i++) {
      const key = storage.key(i);
      if (!key?.startsWith(STORAGE_PREFIX)) continue;
      const match = key.slice(STORAGE_PREFIX.length).match(LEGACY_DAY);
      if (!match) continue;
      const [, slug, day] = match;
      const list = byGame.get(slug) ?? [];
      list.push([day, key]);
      byGame.set(slug, list);
    }
    legacyByStorage.set(storage, byGame);
  }
  const keys = byGame.get(game);
  byGame.delete(game);
  return keys;
}

/**
 * Daily bests were first saved one key per day ("<slug>:daily:<date>"), which grew without limit.
 * Folds any such keys for a game into `history` (keeping the higher score) and removes them.
 * Returns true if anything was folded. Old backups restore those keys, and restoring one reloads the
 * page, so one scan per page finds them all.
 */
function foldLegacyDays(game: string, history: Record<string, number>): boolean {
  let changed = false;
  try {
    const keys = legacyDaysFor(localStorage, game);
    if (!keys) return false;
    for (const [day, key] of keys) {
      const score = savedNumber(loadJSON<unknown>(key.slice(STORAGE_PREFIX.length), 0));
      if (score > (history[day] ?? 0)) history[day] = score;
      localStorage.removeItem(key);
      changed = true;
    }
  } catch {
    /* storage unavailable; nothing to fold */
  }
  return changed;
}

/** Only the newest DAILY_KEEP days. */
function newest(history: Record<string, number>): Record<string, number> {
  const days = Object.keys(history).sort().slice(-DAILY_KEEP);
  return Object.fromEntries(days.map((day) => [day, history[day]]));
}

/** This device's best score for each day a game's daily challenge was played, keyed by yyyy-mm-dd. */
export function getDailyHistory(game: string): Record<string, number> {
  const raw = loadJSON<unknown>(dailyKey(game), {});
  let history: Record<string, number> = {};
  // A day is in the history once it has been played, even for no points.
  if (isRecord(raw)) {
    for (const [day, score] of Object.entries(raw)) {
      if (DAY.test(day) && typeof score === 'number' && Number.isFinite(score) && score >= 0) history[day] = score;
    }
  }
  if (foldLegacyDays(game, history)) {
    history = newest(history);
    saveJSON(dailyKey(game), history);
  }
  return history;
}

/** True once this device has finished a game's daily challenge on the given day (today by default), whatever the score. */
export function playedDaily(game: string, day: string = dailySeed()): boolean {
  return day in getDailyHistory(game);
}

/** The best score this device has for a game's daily challenge on the given day (today by default). */
export function getDailyBest(game: string, day: string = dailySeed()): number {
  return getDailyHistory(game)[day] ?? 0;
}

/**
 * Records a daily challenge score: the day counts as played from its first finished run, even one
 * that scored nothing. Returns true if the score beat this device's best for that day.
 */
export function submitDailyScore(game: string, score: number, day: string = dailySeed()): boolean {
  const history = getDailyHistory(game);
  const best = history[day] ?? 0;
  if (day in history && score <= best) return false;
  history[day] = Math.max(best, score);
  saveJSON(dailyKey(game), newest(history));
  return score > best;
}

/** The day before a yyyy-mm-dd day. */
function previousDay(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

/**
 * How many days in a row a game's daily challenge has been played, counting back from today. A
 * streak that reached yesterday still stands until today is over.
 */
export function dailyStreak(game: string, today: string = dailySeed()): number {
  const history = getDailyHistory(game);
  return streakOf((day) => day in history, today);
}

/** The days in a row that `played` holds for, counting back from today, or from yesterday when today has not been played yet. */
function streakOf(played: (day: string) => boolean, today: string): number {
  let day = played(today) ? today : previousDay(today);
  let streak = 0;
  while (played(day)) {
    streak++;
    day = previousDay(day);
  }
  return streak;
}

/** The games among `games` (slugs) whose daily challenge this device has finished on the given day (today by default), in the order given. */
export function dailiesPlayed(games: readonly string[], day: string = dailySeed()): string[] {
  return games.filter((game) => playedDaily(game, day));
}

/**
 * The arcade's daily streak: how many days in a row at least one of `games` had its daily challenge
 * played, counting back from today. Like a game's own streak, one that reached yesterday still
 * stands until today is over.
 */
export function arcadeDailyStreak(games: readonly string[], today: string = dailySeed()): number {
  const days = new Set(games.flatMap((game) => Object.keys(getDailyHistory(game))));
  return streakOf((day) => days.has(day), today);
}

/** The tag in games/registry.json that marks a game with a daily challenge; the hub shows today's result for those. */
export const DAILY_TAG = 'daily';

/** The menu label of the daily mode. Links name it too: games/<slug>/?mode=daily (shared/modes.ts). */
export const DAILY_MODE_LABEL = 'DAILY';

/**
 * Menu choices for a game with a daily challenge, for `modes` in buildMenu(): the game scene gets
 * `{ daily: true }` when the player picks DAILY.
 */
export const DAILY_MODES = [
  { label: 'PLAY', data: {} },
  { label: DAILY_MODE_LABEL, data: { daily: true } },
];

/**
 * Seeded random numbers for one part of today's challenge, e.g. dailyRng('hop', day, 'lanes:2').
 * Giving each part its own sequence keeps them the same for every player even when one part is
 * used at a moment that depends on how the player is doing.
 */
export function dailyRng(game: string, day: string, part = ''): Rng {
  return createRng(part ? `${game}:${day}:${part}` : `${game}:${day}`);
}

/** A daily challenge being played: its day, and the seeded generators for its parts. */
export interface DailyRun {
  /** The UTC date of the challenge, yyyy-mm-dd. */
  day: string;
  /**
   * True when the day is an earlier one, opened from a shared link. It plays the same board, but
   * as a replay: nothing is written to the daily results, so streaks and today's best stay honest.
   */
  past: boolean;
  /** Seeded random numbers for one part of this challenge (see dailyRng). */
  rng: (part?: string) => Rng;
}

let linkedDayPlayed = false;
/**
 * True once, after a daily run has been started from the day in the page address. The menu then
 * drops that day from the address (see buildMenu), so a link is good for the visit it opened and
 * does not pin every later DAILY pick in the tab to its day.
 */
export function takeLinkedDayPlayed(): boolean {
  const played = linkedDayPlayed;
  linkedDayPlayed = false;
  return played;
}

/** Back on a game's menu after a run from a linked day: the link has done its job, so the day leaves the address and DAILY is today's again. */
export function dropPlayedDay(): void {
  if (!takeLinkedDayPlayed()) return;
  const { pathname, search, hash } = window.location;
  window.history.replaceState(window.history.state, '', pathname + withoutDay(search) + hash);
}

/**
 * The daily challenge a game scene was started for, or null for a normal game. Call it from the
 * scene's init() with the data the menu passed (`{ daily: true }` from DAILY_MODES).
 *
 * It is today's challenge, unless the page address names an earlier day that can still be played
 * (a shared result links to its day: "?mode=daily&day=2026-11-13", see shared/modes.ts).
 */
export function dailyRunFrom(
  data: { daily?: boolean } | undefined,
  game: string,
  search: string = typeof location === 'undefined' ? '' : location.search,
): DailyRun | null {
  if (!data?.daily) return null;
  const today = dailySeed();
  const linked = linkedDay(search, today, DAILY_KEEP);
  if (linked) linkedDayPlayed = true;
  const day = linked ?? today;
  return { day, past: day !== today, rng: (part) => dailyRng(game, day, part) };
}

/**
 * The menu options of a game with an unfinished board saved, for `buildMenu`'s `modes`: CONTINUE and
 * NEW GAME. When the page address asks for a daily challenge the saved board is not (`savedDay` is
 * its day, or null for a normal one), DAILY stands between them, and the address selects it.
 */
export function continueModes(savedDay: string | null, search: string = typeof location === 'undefined' ? '' : location.search) {
  const today = dailySeed();
  const asked = modeAsked(search, DAILY_MODE_LABEL) ? (linkedDay(search, today, DAILY_KEEP) ?? today) : null;
  return [
    { label: 'CONTINUE', data: { resume: true } },
    ...(asked !== null && asked !== savedDay ? [{ label: DAILY_MODE_LABEL, data: { daily: true } }] : []),
    { label: 'NEW GAME', data: { fresh: true } },
  ];
}

/** Random choices for one part of a run. */
export interface Dice {
  /** A float in [0, 1). */
  next: () => number;
  /** A whole number from min to max, both included. */
  between: (min: number, max: number) => number;
  /** A float from min up to (not including) max. */
  float: (min: number, max: number) => number;
  /** True with the given probability, from 0 to 1. */
  chance: (probability: number) => boolean;
  /** One item from a non-empty list. */
  pick: <T>(list: readonly T[]) => T;
}

/**
 * The random choices of a run, by part: `const dice = diceFor(run)`, then `dice('ufo').between(1, 6)`.
 * In a daily challenge each part is its own seeded sequence that carries on from call to call, so
 * every player gets the same choices and one part never shifts another. In a normal game (`run` is
 * null) every part is plain Math.random. A game written against this needs no "is it a daily?"
 * checks where it rolls.
 */
export function diceFor(run: DailyRun | null): (part: string) => Dice {
  const parts = new Map<string, Dice>();
  return (part) => {
    let dice = parts.get(part);
    if (!dice) {
      const next = run ? run.rng(part).next : Math.random;
      dice = {
        next,
        between: (min, max) => min + Math.floor(next() * (max - min + 1)),
        float: (min, max) => min + next() * (max - min),
        chance: (probability) => next() < probability,
        pick: (list) => list[Math.floor(next() * list.length)],
      };
      parts.set(part, dice);
    }
    return dice;
  };
}

/** What a game passes to endRun() about the daily challenge it was (nothing for a normal game). */
export function dailyOutcome(run: DailyRun | null): { daily?: string; dailyPast?: boolean } {
  return run ? { daily: run.day, dailyPast: run.past } : {};
}

/** The game-over line for a replay of an earlier day's challenge, which is not recorded. */
export function pastDailyLine(day: string): string {
  return `CHALLENGE ${day}   NOT TODAY'S DAILY`;
}

/**
 * Records a finished daily run and returns the line for the game-over screen. The shared game-over
 * scene calls this for every run that carries a day, so games do not record daily scores themselves.
 */
export function dailyResult(game: string, score: number, day: string): string {
  const record = submitDailyScore(game, score, day);
  return `DAILY ${day}   ${record ? 'NEW BEST TODAY' : `TODAY'S BEST ${getDailyBest(game, day).toLocaleString()}`}`;
}
