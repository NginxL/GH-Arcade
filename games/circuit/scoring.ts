import { BOARDS, type BoardSize, PAR_SECONDS_PER_TILE, POINTS_PER_TILE, SECONDS_PER_TILE, SPEED_POINTS, TIDY_POINTS_PER_TILE } from './config';

/**
 * Neon Circuit's scoring and clock rules. A solved board pays for its size, for the seconds spared
 * and for how few turns it took. No Phaser here.
 */

/** The size of board number `n` of a run, counting from 0. Past the list, the last size repeats. */
export function boardSize(n: number): BoardSize {
  return BOARDS[Math.max(0, Math.min(BOARDS.length - 1, Math.floor(n)))];
}

/** Seconds added to the clock when a board is solved and one of `nextTiles` tiles comes up. */
export function timeBonus(nextTiles: number): number {
  return Math.max(0, Math.round(nextTiles * SECONDS_PER_TILE));
}

export interface BoardResult {
  /** Tiles on the board. */
  tiles: number;
  /** Seconds the board took. */
  seconds: number;
  /** Quarter turns the player made. */
  turns: number;
  /** The fewest quarter turns that solve it (Board.par). */
  par: number;
}

/** Points for the seconds spared under the board's par time. */
export function speedBonus(tiles: number, seconds: number): number {
  const spared = Math.floor(tiles * PAR_SECONDS_PER_TILE) - Math.floor(Math.max(0, seconds));
  return Math.max(0, spared) * SPEED_POINTS;
}

/** Points for few turns: all of it at par or under, and a share of it (par / turns) above. */
export function tidyBonus(tiles: number, turns: number, par: number): number {
  const full = tiles * TIDY_POINTS_PER_TILE;
  if (turns <= par) return full;
  return Math.round((full * Math.max(0, par)) / turns);
}

/** True when the board was solved without a turn more than it needed. */
export function isTidy(turns: number, par: number): boolean {
  return turns <= par;
}

/** The score for one solved board. */
export function boardScore({ tiles, seconds, turns, par }: BoardResult): number {
  return tiles * POINTS_PER_TILE + speedBonus(tiles, seconds) + tidyBonus(tiles, turns, par);
}

/** Seconds as m:ss, rounded up so the clock reads 0:00 only when it is over. */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
