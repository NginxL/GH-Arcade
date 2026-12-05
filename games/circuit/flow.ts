import { boardScore, boardSize, isTidy, timeBonus } from './scoring';

/**
 * How a Neon Circuit run moves along, free of Phaser so it can be unit tested: when the clock runs,
 * when it ends the run, what a solved board pays and earns, and what the run's end reports. The
 * scene keeps input, drawing, sound and timers and asks these what to do.
 */

/** Where a run is: turning tiles, watching a solved board light up, or out of time. */
export type Phase = 'play' | 'sweep' | 'over';

// ---------------------------------------------------------------- the clock

/** The clock runs only once the player has made a first turn, and only while a board is in play. */
export function clockRuns(phase: Phase, started: boolean): boolean {
  return phase === 'play' && started;
}

/** The run clock: seconds left, and milliseconds spent on the board in play. */
export interface Clock {
  timeLeft: number;
  boardMs: number;
}

/**
 * Moves the clock on by `dt` ms of play. `up` is true when that took it to zero or below, which
 * ends the run. Call it only while `clockRuns`.
 */
export function tickClock(clock: Clock, dt: number): Clock & { up: boolean } {
  const boardMs = clock.boardMs + dt;
  const timeLeft = clock.timeLeft - dt / 1000;
  return { timeLeft, boardMs, up: timeLeft <= 0 };
}

// ---------------------------------------------------------------- a solved board

/** What solving board number `boardNo` (counting from 0) pays and earns. */
export interface SolveOutcome {
  /** Points for the board. */
  gained: number;
  /** Seconds added to the clock, sized by the board that comes next. */
  seconds: number;
  /** Whether it was solved at or under par, which earns the Clean Wiring trophy. */
  tidy: boolean;
}

export interface SolvedBoard {
  boardNo: number;
  /** Tiles on the board. */
  tiles: number;
  /** Milliseconds the clock ran on it. */
  boardMs: number;
  /** Quarter turns the player made on it. */
  turns: number;
  /** The fewest quarter turns that solve it. */
  par: number;
}

export function solveOutcome({ boardNo, tiles, boardMs, turns, par }: SolvedBoard): SolveOutcome {
  const gained = boardScore({ tiles, seconds: boardMs / 1000, turns, par });
  const next = boardSize(boardNo + 1);
  return { gained, seconds: timeBonus(next.cols * next.rows), tidy: isTidy(turns, par) };
}

/** The next board comes up after the sweep only if the run is still watching that sweep. */
export function nextBoardDue(phase: Phase): boolean {
  return phase === 'sweep';
}

// ---------------------------------------------------------------- the end

/** The end screen's line for a finished run. */
export function runDetail(solved: number): string {
  return `${solved} BOARD${solved === 1 ? '' : 'S'} SOLVED`;
}
