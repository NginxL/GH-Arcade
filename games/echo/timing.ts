import { LEAD_IN_MS, LIT_FRACTION, type ModeRules, PERFECT_BASE_MS, PERFECT_STEP_MS } from './config';

/**
 * Playback timing. The scene adds up frame time and asks where the playback is, so a pause (which
 * stops the adding) can never put the lights and the judging out of step. No Phaser here.
 */

/** Playback time per step in `round`: shorter every round, down to the mode's floor. */
export function stepMs(rules: ModeRules, round: number): number {
  const rounds = Math.max(0, Math.floor(round) - 1);
  return Math.max(rules.stepFloorMs, Math.round(rules.stepMs * rules.stepShrink ** rounds));
}

/** How long a pad stays lit within one playback step. */
export function litMs(step: number): number {
  return Math.round(step * LIT_FRACTION);
}

/** How long a whole playback takes, lead-in included. */
export function playbackMs(step: number, length: number, leadIn: number = LEAD_IN_MS): number {
  return leadIn + step * Math.max(0, length);
}

export interface PlaybackPoint {
  /** The step being played: -1 during the lead-in, and `length` once playback is done. */
  index: number;
  /** True while that step's pad is lit, false in the gap after it. */
  lit: boolean;
  done: boolean;
}

/** Where a playback of `length` steps is after `elapsed` milliseconds. */
export function playbackAt(elapsed: number, step: number, length: number, leadIn: number = LEAD_IN_MS): PlaybackPoint {
  const t = elapsed - leadIn;
  if (t < 0 || length <= 0 || step <= 0) {
    const done = t >= 0;
    return { index: done ? Math.max(0, length) : -1, lit: false, done };
  }
  const index = Math.floor(t / step);
  if (index >= length) return { index: length, lit: false, done: true };
  return { index, lit: t - index * step < litMs(step), done: false };
}

/** The time a round of `length` steps may take to repeat and still be perfect. */
export function perfectBudgetMs(length: number): number {
  return PERFECT_BASE_MS + PERFECT_STEP_MS * Math.max(0, length);
}

/** A perfect round: cleared at the first attempt (`clean`) and inside the budget for its length. */
export function isPerfect(clean: boolean, inputMs: number, length: number): boolean {
  return clean && inputMs <= perfectBudgetMs(length);
}
