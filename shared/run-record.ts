import { clearRecentUnlocks, drainRecentUnlocks, recordAssistedRun, recordDailyPlay, recordRun, type Trophy } from './achievements';
import { runAssisted } from './frame';
import { dailyResult, pastDailyLine, playedDaily } from './rng';
import { requestPersistence } from './storage';

/**
 * Records a finished run: counts the play, keeps the score if it is a new best or makes the game's
 * top scores (`rank` is its place there, or 0), and returns the trophies earned during the run.
 * Leave `score` out for matches that have none (two-player versus); the play still counts but
 * cannot be a record. No Phaser here, so a game on another engine records its runs the same way.
 */
export function finishRun(gameId: string, score?: number): { isRecord: boolean; rank: number; earned: Trophy[] } {
  if (runAssisted()) return finishAssistedRun(gameId, score);
  const { isRecord, rank } = recordRun(gameId, score);
  // There is now progress worth keeping: ask the browser not to clear it (once per device).
  requestPersistence();
  return { isRecord: isRecord && score !== undefined, rank: score === undefined ? 0 : rank, earned: drainRecentUnlocks() };
}

/** The same for a run slowed by the speed assist: it counts as a play and keeps its own scores, but sets no record and earns nothing. */
export function finishAssistedRun(gameId: string, score?: number): { isRecord: false; rank: 0; earned: Trophy[] } {
  clearRecentUnlocks();
  recordAssistedRun(gameId, score);
  requestPersistence();
  return { isRecord: false, rank: 0, earned: [] };
}

/** What the game-over screen says in place of a run's own detail line when the speed assist was on. */
export const ASSIST_LINE = 'ASSIST RUN: NO RECORDS';

/** A finished run as an end screen gets it. */
export interface EndedRun {
  gameId: string;
  score: number;
  /** Optional extra line, e.g. "REACHED LEVEL 4". */
  detail?: string;
  /** Optional line that is shown whatever else is said about the run, e.g. "31 MOVES   PAR 29" under a daily result. */
  note?: string;
  /**
   * True when the score is on a scale of its own, not the one the game's best and top scores are on
   * (one level of a game that is scored by the total of its levels). The run counts as a play and
   * as the day's result, and leaves the best scores alone.
   */
  ownScore?: boolean;
  /**
   * The UTC date of the daily challenge this run was, if it was one. The end screen records
   * the score as that day's result and names the day in the shared result.
   */
  daily?: string;
  /** True when `daily` is an earlier day replayed from a shared link, which is not recorded. */
  dailyPast?: boolean;
  /** True when any part of the run was slowed by the speed assist: it is shown but sets no record, daily result or trophy. */
  assisted?: boolean;
}

/**
 * Records the run the game-over screen is about to show, and returns what to say about it. A daily
 * run (one that carries its day) is recorded as that day's result here as well, for every game, and
 * its daily line takes the place of the game's own detail line. A replay of an earlier day
 * (`dailyPast`) is a normal run as far as the records go: it leaves the daily results alone.
 */
export function recordGameOver(data: EndedRun): { isRecord: boolean; rank: number; earned: Trophy[]; detail?: string } {
  // The assist mark is read when the run ends (endRun); by now the game-over screen has reset it.
  const score = data.ownScore ? undefined : data.score;
  if (data.assisted) return { ...finishAssistedRun(data.gameId, score), detail: ASSIST_LINE };
  let detail = data.detail;
  if (data.daily && data.dailyPast) detail = pastDailyLine(data.daily);
  else if (data.daily) {
    // The day's result comes before the run, so an arcade trophy for daily play is among the trophies this run earned.
    const first = !playedDaily(data.gameId, data.daily);
    detail = dailyResult(data.gameId, data.score, data.daily);
    recordDailyPlay(data.daily, first);
  }
  return { ...finishRun(data.gameId, score), detail };
}
