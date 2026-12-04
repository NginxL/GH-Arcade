import type { Player } from './board';
import { COLS, type CpuLevel, DRAW_POINTS, LEVEL_MULT, MATCH_WINS, QUICK_BONUS, ROWS, TROPHY_LEVELS, WIN_POINTS } from './config';

/** Scoring and the bookkeeping around a run of games, with no Phaser. */

/** The discs each side has for one game: half the board. */
export const DISCS_EACH = (COLS * ROWS) / 2;

/**
 * Points for beating the CPU: a base, plus a bonus for every disc the player did not need
 * (`playerMoves` is how many they dropped, 4 at the very least), times the CPU's multiplier.
 */
export function winPoints(level: CpuLevel, playerMoves: number): number {
  const spare = Math.max(0, DISCS_EACH - Math.max(0, Math.floor(playerMoves)));
  return (WIN_POINTS + spare * QUICK_BONUS) * LEVEL_MULT[level];
}

/** Points for a drawn game against the CPU. */
export function drawPoints(level: CpuLevel): number {
  return DRAW_POINTS * LEVEL_MULT[level];
}

/** Whether a win against this CPU counts towards trophies and the best run: not on easy, as in Pong and Tanks. */
export function earnsTrophies(level: CpuLevel): boolean {
  return TROPHY_LEVELS.includes(level);
}

/** Who moves first in game number `game` (counted from 0) when `starter` opened the first: the two take turns. */
export function firstMover(game: number, starter: Player = 1): Player {
  const swapped = Math.abs(Math.floor(game)) % 2 === 1;
  return swapped ? (starter === 1 ? 2 : 1) : starter;
}

/** The winner of a two-player match from games won, or null while it goes on. */
export function matchWinner(wins: readonly [number, number]): Player | null {
  if (wins[0] >= MATCH_WINS) return 1;
  if (wins[1] >= MATCH_WINS) return 2;
  return null;
}

/** The saved best run (games won against the CPU before losing one), checked: anything missing or malformed reads as 0. */
export function readBestRun(raw: unknown): number {
  if (typeof raw !== 'object' || raw === null) return 0;
  const best = (raw as Record<string, unknown>).best;
  return typeof best === 'number' && Number.isFinite(best) && best >= 0 ? Math.floor(best) : 0;
}

/** The end screen's line for a finished vs-CPU run. */
export function runDetail(wins: number, cpuName: string): string {
  return `${wins} ${wins === 1 ? 'WIN' : 'WINS'} VS THE ${cpuName}`;
}
