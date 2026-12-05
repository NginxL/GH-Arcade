import { type Clues, FILLED, isSolved } from './clues';
import { type Difficulty, type DifficultyId, SPEED_TROPHY_SECONDS } from './config';
import { formatTime, winScore } from './scoring';

/**
 * How a Neon Nonogram puzzle moves along, free of Phaser so it can be unit tested: the filled count
 * as cells change, when a change solves the puzzle, when an unfinished one is kept, and what a solve
 * earns and reports. The scene keeps input, drawing, sound and timers and asks these what to do.
 */

// ---------------------------------------------------------------- moves

/** The count of filled cells after one cell went from `before` to `after`. */
export function filledAfter(filled: number, before: number, after: number): number {
  return filled - (before === FILLED ? 1 : 0) + (after === FILLED ? 1 : 0);
}

/**
 * Whether one cell going from `before` to `after` solves the puzzle. Only a change to the filled
 * cells can, and only once `filled` is the clues' `total`: the full check runs only then.
 */
export function solvesPuzzle(before: number, after: number, filled: number, total: number, cells: readonly number[], size: number, clues: Clues): boolean {
  return (before === FILLED || after === FILLED) && filled === total && isSolved(cells, size, clues);
}

/**
 * Whether the unfinished puzzle is written down. A puzzle the player has not touched, a solved one,
 * and a replay of an earlier day's daily are not kept.
 */
export function keepsProgress(started: boolean, finished: boolean, pastDaily: boolean): boolean {
  return started && !finished && !pastDaily;
}

// ---------------------------------------------------------------- a solve

/** Whole seconds on the score clock. */
export function solveSeconds(elapsedMs: number): number {
  return Math.floor(elapsedMs / 1000);
}

/** What a solve counts for, apart from the Picture Perfect trophy and the solved counter it always earns. */
export interface SolveOutcome {
  /** Whether the time goes towards the difficulty's best time: not on a daily, which has its own results. */
  recordsBest: boolean;
  /** Grand Design: any hard puzzle. */
  hard: boolean;
  /** Quick Sketch: a medium puzzle at or under SPEED_TROPHY_SECONDS. */
  speed: boolean;
}

export function solveOutcome(id: DifficultyId, seconds: number, daily: boolean): SolveOutcome {
  return { recordsBest: !daily, hard: id === 'hard', speed: id === 'medium' && seconds <= SPEED_TROPHY_SECONDS };
}

/** The score and end screen line for a solve, `isBest` when it set a new best time. */
export function solveReport(diff: Pick<Difficulty, 'label' | 'base' | 'par' | 'perSecond'>, seconds: number, isBest: boolean): { score: number; detail: string } {
  const detail = isBest ? `NEW BEST TIME ${formatTime(seconds)} ON ${diff.label}` : `${diff.label} SOLVED IN ${formatTime(seconds)}`;
  return { score: winScore(diff, seconds), detail };
}
