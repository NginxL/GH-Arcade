import { GAMES } from '../games/registry';
import { runAssisted } from './frame';
import { GAME_MANIFESTS } from './game-manifests';
import { arcadeDailyStreak, DAILY_TAG, dailiesPlayed } from './rng';
import { normaliseTop, numberMap, TOP_SIZE, type TopScore } from './saved-shapes';
import { isRecord, loadJSON, onExternalChange, removeJSON, saveJSON, savedNumber, STORAGE_PREFIX } from './storage';
import type { Trophy, TrophyDef } from './trophy-types';
import { isTurnRun } from './turns';

/**
 * Trophies and per-game stats, saved on this device. No Phaser here, so the hub can list them.
 *
 * Each game lists its trophies in games/<slug>/trophies.ts and gets typed helpers for them from
 * `trophiesFor<typeof TROPHIES>()`: `unlock('snake.bonus')` when something happens,
 * `reach('snake.score', score)` for trophies earned at a `threshold` within one run, or
 * `addCounter('stack.lines', 4)` for running totals (trophies tied to a counter unlock automatically
 * at their target). A mistyped id or counter fails the typecheck.
 * Plays and best scores are recorded when a run ends, via `finishRun()` in shared/scenes.ts.
 * A game's best score lives here, in its stats, and nowhere else. Beside it sits a short table of
 * the game's highest scores (`getTopScores()`), so a good run that is not a record still counts.
 */

export type { Trophy, TrophyDef };

/** Arcade-wide trophies, which belong to no single game. */
const ARCADE_TROPHIES = [
  { id: 'arcade.all', title: 'Arcade Regular', description: 'Play every game in the arcade' },
  { id: 'arcade.plays', title: 'Insert Another Coin', description: 'Play 25 games', counter: 'arcade.plays', target: 25 },
  { id: 'arcade.case', title: 'Trophy Case', description: 'Unlock 10 other trophies', collects: 10 },
  // Daily play, counted across every game with a daily challenge (see recordDailyPlay). The one-day
  // trophy asks for a fixed number, not "all of them", so a new daily game never makes it harder.
  { id: 'arcade.dailies', title: 'Daily Grind', description: 'Play 25 daily challenges, counting each game once a day', counter: 'arcade.dailies', target: 25 },
  { id: 'arcade.daily-day', title: 'Five a Day', description: 'Play the daily challenge of 5 games in one day', threshold: 5 },
  { id: 'arcade.daily-streak', title: 'Week Streak', description: 'Play a daily challenge 7 days in a row', threshold: 7 },
] as const satisfies readonly TrophyDef[];
type ArcadeTrophyId = (typeof ARCADE_TROPHIES)[number]['id'];
/** The counter names used by a list of trophies (never, if none of them has a counter). */
type CounterOf<T extends readonly TrophyDef[]> = Extract<T[number], { counter: string }>['counter'];
/** The ids of the trophies in a list that declare a `threshold`. */
type ThresholdIdOf<T extends readonly TrophyDef[]> = Extract<T[number], { threshold: number }>['id'];

// Every game declares its own trophies in games/<slug>/trophies.ts. They are plain data (no Phaser),
// so collecting them here keeps the hub light. A game that keeps bests of its own (per mode or per
// difficulty) lists their storage keys as BEST_KEYS there, so "reset best scores" clears them too.
// shared/game-manifests.ts reads and checks those files.

/** The storage keys of the bests that games keep beside the arcade's one best score each. */
export const GAME_BEST_KEYS: string[] = GAME_MANIFESTS.flatMap((manifest) => manifest.BEST_KEYS ?? []);

export const TROPHIES: Trophy[] = [
  ...GAME_MANIFESTS.flatMap((manifest) => manifest.TROPHIES.map((t) => ({ ...t, game: manifest.slug }))),
  ...ARCADE_TROPHIES.map((t) => ({ ...t, game: 'arcade' })),
];

/** Every game on the hub; the "play every game" trophy needs a play in each. */
const GAME_SLUGS = GAMES.map((g) => g.slug);
/** The games with a daily challenge; the arcade's daily trophies count across all of them. */
const DAILY_SLUGS = GAMES.filter((g) => g.tags.includes(DAILY_TAG)).map((g) => g.slug);

export interface GameStats {
  plays: number;
  /**
   * The plays that had a score, which is what `totalScore` adds up: divide by this for an average.
   * Matches without one (two-player versus) count as plays only.
   */
  scoredPlays: number;
  best: number;
  totalScore: number;
  /** The plays among `plays` that were slowed by the speed assist; missing for none. They do not count toward playing every game. */
  assistedPlays?: number;
  /** When the last run finished (ms since epoch); missing for games not played since this was added. */
  lastPlayed?: number;
}

/** One line of a game's score table. */
export { TOP_SIZE, type TopScore };

interface Save {
  unlocked: Record<string, number>;
  counters: Record<string, number>;
  games: Record<string, GameStats>;
  /** Each game's highest scores, best first, at most TOP_SIZE of them. */
  top: Record<string, TopScore[]>;
  /** The same for runs slowed by the speed assist, which stay out of `top` and every best. */
  assist: Record<string, TopScore[]>;
}

const KEY = 'trophies';
/** Bumped when the saved shape changes, so a later version can tell old saves apart. */
const SAVE_VERSION = 1;

/**
 * Best scores used to be stored a second time under "<slug>:highscore". Folds any such keys into
 * the stats (keeping the higher value) and removes them. Returns true if anything was migrated.
 */
function adoptLegacyBests(games: Record<string, GameStats>): boolean {
  const legacy = /^(.+):highscore$/;
  let changed = false;
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(STORAGE_PREFIX) && legacy.test(key.slice(STORAGE_PREFIX.length))) keys.push(key);
    }
    for (const key of keys) {
      const slug = key.slice(STORAGE_PREFIX.length).match(legacy)![1];
      const best = savedNumber(loadJSON<unknown>(key.slice(STORAGE_PREFIX.length), 0));
      const stats = games[slug] ?? { plays: 0, scoredPlays: 0, best: 0, totalScore: 0 };
      games[slug] = { ...stats, best: Math.max(stats.best, best) };
      localStorage.removeItem(key);
      changed = true;
    }
  } catch {
    /* storage unavailable; nothing to migrate */
  }
  return changed;
}

/** Reads the save, keeping only well-formed parts, so stale or hand-edited data can never throw later. */
function read(): Save {
  const raw = loadJSON<unknown>(KEY, {});
  const data = isRecord(raw) ? raw : {};
  const games: Record<string, GameStats> = {};
  if (isRecord(data.games)) {
    for (const [slug, stats] of Object.entries(data.games)) {
      if (isRecord(stats)) {
        // A save from before scored plays were counted apart: every play is taken to have had a score.
        const scoredPlays = stats.scoredPlays === undefined ? savedNumber(stats.plays) : savedNumber(stats.scoredPlays);
        games[slug] = { plays: savedNumber(stats.plays), scoredPlays, best: savedNumber(stats.best), totalScore: savedNumber(stats.totalScore) };
        if (savedNumber(stats.assistedPlays)) games[slug].assistedPlays = savedNumber(stats.assistedPlays);
        if (savedNumber(stats.lastPlayed)) games[slug].lastPlayed = savedNumber(stats.lastPlayed);
      }
    }
  }
  const tables = (raw: unknown): Record<string, TopScore[]> =>
    Object.fromEntries(
      Object.entries(isRecord(raw) ? raw : {})
        .map(([slug, list]) => [slug, normaliseTop(list)] as const)
        .filter(([, entries]) => entries.length),
    );
  const result = { unlocked: numberMap(data.unlocked), counters: numberMap(data.counters), games, top: tables(data.top), assist: tables(data.assist) };
  if (adoptLegacyBests(games)) saveJSON(KEY, { version: SAVE_VERSION, ...result });
  return result;
}

let save: Save = read();
/** True while counters have changed in memory but not been written yet (see addCounter). */
let dirty = false;
/** What this tab has added to each counter since its last write. */
let pending: Record<string, number> = {};
// Another tab unlocked something, recorded a play or reset trophies: pick that up before the next save.
onExternalChange(KEY, () => {
  save = read();
  // Counter progress from the run in this tab has not been written yet; do not lose it. Only this
  // tab's own additions are carried over, on top of what the other tab wrote: its totals win, so a
  // reset or a restored backup there is not undone by the totals this tab had in memory.
  for (const [name, added] of Object.entries(pending)) save.counters[name] = (save.counters[name] ?? 0) + added;
});
// Counters are written when a run ends or a trophy unlocks. If the player closes or leaves the tab
// mid-run, this is the last chance to save them.
if (typeof document !== 'undefined') {
  const flush = () => {
    if (dirty) persist();
  };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
}
const listeners = new Set<(t: Trophy) => void>();
/** Trophies unlocked since the last drainRecentUnlocks(), e.g. to list on the game-over screen. */
let recent: Trophy[] = [];

function persist(): void {
  dirty = false;
  pending = {};
  saveJSON(KEY, { version: SAVE_VERSION, ...save });
}

export function isUnlocked(id: string): boolean {
  return id in save.unlocked;
}

export function unlockedAt(id: string): number | undefined {
  return save.unlocked[id];
}

/**
 * The trophies for collecting trophies (those with `collects`) that `unlocked` has earned but does
 * not hold yet: each needs that many other trophies unlocked. Backup merges use it too.
 */
export function collectorsEarned(unlocked: Readonly<Record<string, number>>): string[] {
  // A save can hold trophies this build does not have (a removed one, or a made-up id in a backup).
  const held = TROPHIES.map((t) => t.id).filter((id) => id in unlocked);
  return TROPHIES.filter((t) => t.collects !== undefined && !(t.id in unlocked) && held.filter((k) => k !== t.id).length >= t.collects).map((t) => t.id);
}

/** Unlocks a trophy. Returns true if it was newly unlocked (and notifies listeners, e.g. for a toast). */
export function unlock(id: string): boolean {
  // No trophies in a run slowed by the speed assist (see runAssisted in frame.ts).
  if (runAssisted()) return false;
  // Nor in a run of the two-player TURNS mode (see isTurnRun in turns.ts).
  if (isTurnRun()) return false;
  const trophy = TROPHIES.find((t) => t.id === id);
  if (!trophy || isUnlocked(id)) return false;
  save.unlocked[id] = Date.now();
  persist();
  recent.push(trophy);
  listeners.forEach((fn) => fn(trophy));
  // Trophies for collecting trophies (Trophy Case): each says how many others it needs.
  for (const id of collectorsEarned(save.unlocked)) unlock(id);
  return true;
}

/**
 * Typed `unlock` and `addCounter` for one game: they only accept the ids and counters in that
 * game's trophies.ts, so a typo is a compile error instead of a trophy that silently never unlocks.
 *
 *   const { unlock, addCounter } = trophiesFor<typeof TROPHIES>();
 */
export function trophiesFor<T extends readonly TrophyDef[]>(): {
  unlock: (id: T[number]['id']) => boolean;
  reach: (id: ThresholdIdOf<T>, value: number) => boolean;
  addCounter: (counter: CounterOf<T>, amount?: number) => number;
} {
  return { unlock, reach, addCounter };
}

/**
 * Unlocks a trophy once `value` (this run's score, level, length...) has reached the `threshold`
 * declared beside it in trophies.ts. Returns true if it was newly unlocked.
 */
export function reach(id: string, value: number): boolean {
  const threshold = TROPHIES.find((t) => t.id === id)?.threshold;
  return threshold !== undefined && value >= threshold && unlock(id);
}

/**
 * Adds to a running total and unlocks any trophy whose target it reaches. Returns the new total.
 * Games call this in the middle of play (every coin, every rock), so it only updates memory: the
 * total is written with the next unlock, when the run is recorded, or when the page is hidden.
 */
export function addCounter(counter: string, amount = 1): number {
  // Nor does such a run add to a running total.
  if (runAssisted() || isTurnRun()) return save.counters[counter] ?? 0;
  const total = (save.counters[counter] ?? 0) + amount;
  save.counters[counter] = total;
  pending[counter] = (pending[counter] ?? 0) + amount;
  dirty = true;
  for (const t of TROPHIES) if (t.counter === counter && t.target !== undefined && total >= t.target) unlock(t.id);
  return total;
}

export function getCounter(counter: string): number {
  return save.counters[counter] ?? 0;
}

/**
 * A game's highest scores, best first. A best score saved before the table existed (or restored
 * from an older backup) heads the table without a date.
 */
export function getTopScores(game: string): TopScore[] {
  const list = save.top[game] ?? [];
  const best = save.games[game]?.best ?? 0;
  return best > (list[0]?.score ?? 0) ? [{ score: best, at: 0 }, ...list].slice(0, TOP_SIZE) : list;
}

/** The games without a run at full speed yet, in the arcade's order. The trophy for playing every game waits for these. */
export function unplayedGames(): string[] {
  return GAME_SLUGS.filter((slug) => getStats(slug).plays <= (getStats(slug).assistedPlays ?? 0));
}

/** A game's highest scores in runs slowed by the speed assist, best first. */
export function getAssistScores(game: string): TopScore[] {
  return save.assist[game] ?? [];
}

/** `table` with a score added, and the place it took: 1 to TOP_SIZE, or 0 when it is not among the best. A tie goes below. */
function placed(table: TopScore[], score: number): { table: TopScore[]; rank: number } {
  const above = table.filter((e) => e.score >= score).length;
  if (score <= 0 || above >= TOP_SIZE) return { table, rank: 0 };
  return { table: [...table.slice(0, above), { score, at: Date.now() }, ...table.slice(above)].slice(0, TOP_SIZE), rank: above + 1 };
}

/**
 * Records a finished run that was slowed by the speed assist. It counts as a play and has a score
 * table of its own; bests, totals, averages, counters and trophies stay as they are.
 */
export function recordAssistedRun(game: string, score = 0): void {
  const stats = getStats(game);
  save.games[game] = { ...stats, plays: stats.plays + 1, assistedPlays: (stats.assistedPlays ?? 0) + 1, lastPlayed: Date.now() };
  const { table, rank } = placed(getAssistScores(game), score);
  if (rank) save.assist[game] = table;
  persist();
}

/**
 * Records a finished game with its final score. Leave the score out for matches that have none
 * (two-player versus): the play counts, but not toward the game's average. `isRecord` says whether
 * the score beat the game's previous best, and `rank` where it landed in the game's table: 1 for a
 * new best, 2 to TOP_SIZE for a score that made the table, and 0 for one that did not. A score that
 * only ties an entry ranks below it, so the earlier run keeps its place.
 */
export function recordRun(game: string, runScore?: number): { isRecord: boolean; rank: number } {
  const score = runScore ?? 0;
  const stats = save.games[game] ?? { plays: 0, scoredPlays: 0, best: 0, totalScore: 0 };
  const isRecord = score > stats.best;
  const { table, rank } = placed(getTopScores(game), score);
  if (rank) save.top[game] = table;
  stats.plays++;
  if (runScore !== undefined) stats.scoredPlays++;
  stats.best = Math.max(stats.best, score);
  stats.totalScore += score;
  stats.lastPlayed = Date.now();
  save.games[game] = stats;
  // Counted before the write, so one save carries the whole run.
  const plays: CounterOf<typeof ARCADE_TROPHIES> = 'arcade.plays';
  addCounter(plays);
  persist();
  // A game can have stats without a play (a best score kept through a reset), so count plays, not entries.
  const everyGame: ArcadeTrophyId = 'arcade.all';
  if (!unplayedGames().length) unlock(everyGame);
  return { isRecord, rank };
}

/**
 * Counts a finished daily challenge toward the arcade's daily trophies. Call it once the result of
 * `day` is saved (shared/scenes.ts does, for every game) and before the run is recorded, so the
 * count is written with the run. `first` says this was the game's first finished run of that day:
 * only those add to the running total, so playing one challenge over and over earns nothing.
 * A replay of an earlier day is not a daily result and must not be reported here.
 */
export function recordDailyPlay(day: string, first: boolean): void {
  const total: CounterOf<typeof ARCADE_TROPHIES> = 'arcade.dailies';
  if (first) addCounter(total);
  const inOneDay: ThresholdIdOf<typeof ARCADE_TROPHIES> = 'arcade.daily-day';
  reach(inOneDay, dailiesPlayed(DAILY_SLUGS, day).length);
  const streak: ThresholdIdOf<typeof ARCADE_TROPHIES> = 'arcade.daily-streak';
  reach(streak, arcadeDailyStreak(DAILY_SLUGS, day));
}

/** The best score recorded for a game, or 0. */
export function getHighScore(game: string): number {
  return getStats(game).best;
}

export function getStats(game: string): GameStats {
  return save.games[game] ?? { plays: 0, scoredPlays: 0, best: 0, totalScore: 0 };
}

/** How many of a game's trophies are unlocked, e.g. for a "2/4" chip on its hub card. */
export function trophyProgress(game: string): { unlocked: number; total: number } {
  const own = TROPHIES.filter((t) => t.game === game);
  return { unlocked: own.filter((t) => isUnlocked(t.id)).length, total: own.length };
}

/** Returns the trophies unlocked since the last call, and clears the list. */
export function drainRecentUnlocks(): Trophy[] {
  const out = recent;
  recent = [];
  return out;
}

/** Forgets trophies from a run that never reached an end screen, so they are not credited to the next one. */
export function clearRecentUnlocks(): void {
  recent = [];
}

/** Calls `fn` for every newly unlocked trophy. Returns an unsubscribe function. */
export function onUnlock(fn: (t: Trophy) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Clears trophies, counters, plays and totals. Best scores and the score tables are kept. */
export function resetTrophies(): void {
  const games: Record<string, GameStats> = {};
  for (const [slug, stats] of Object.entries(save.games)) if (stats.best > 0) games[slug] = { plays: 0, scoredPlays: 0, best: stats.best, totalScore: 0 };
  save = { unlocked: {}, counters: {}, games, top: save.top, assist: save.assist };
  recent = [];
  persist();
}

/** Clears every game's best score and score table. Trophies, plays and totals are kept. */
export function resetBestScores(): void {
  for (const stats of Object.values(save.games)) stats.best = 0;
  save.top = {};
  save.assist = {};
  persist();
  for (const key of GAME_BEST_KEYS) removeJSON(key);
}
