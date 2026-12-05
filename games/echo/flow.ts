import { LEAD_IN_MS, MISS_PAUSE_MS, type ModeRules } from './config';
import { clearBonus, perfectBonus, stepPoints } from './scoring';
import { isPerfect } from './timing';

/**
 * What a run of Neon Echo adds up to as it is played: the score for each correct step and each
 * cleared round, the counts the trophies read, and what the end of the run records. No Phaser
 * here; judge.ts says what a press means, and this says what it pays.
 */

export interface RunTally {
  score: number;
  /** Rounds cleared this run. */
  cleared: number;
  /** Rounds cleared first time and inside the time budget. */
  perfects: number;
}

export function newTally(): RunTally {
  return { score: 0, cleared: 0, perfects: 0 };
}

/** The tally after one correct step of `round`. */
export function scoreStep(tally: RunTally, rules: ModeRules, round: number): RunTally {
  return { ...tally, score: tally.score + stepPoints(rules, round) };
}

export interface ClearResult {
  tally: RunTally;
  /** The bonus for clearing the round. */
  bonus: number;
  /** Whether the round was perfect: repeated first time (`clean`) and inside its time budget. */
  perfect: boolean;
  /** The extra bonus a perfect round pays, or 0. */
  extra: number;
}

/**
 * The tally after the last step of `round` (whose own points scoreStep has already added): the
 * clear bonus, and the perfect bonus when the round of `length` steps was `clean` and took the
 * player no more than its budget of `inputMs`.
 */
export function scoreClear(tally: RunTally, rules: ModeRules, round: number, length: number, clean: boolean, inputMs: number): ClearResult {
  const perfect = isPerfect(clean, inputMs, length);
  const bonus = clearBonus(rules, round);
  const extra = perfect ? perfectBonus(rules, length) : 0;
  return {
    tally: { score: tally.score + bonus + extra, cleared: tally.cleared + 1, perfects: tally.perfects + (perfect ? 1 : 0) },
    bonus,
    perfect,
    extra,
  };
}

/** How long a miss message stays up before the round plays again, on top of the playback's own lead-in. */
export const REPLAY_WAIT_MS = MISS_PAUSE_MS - LEAD_IN_MS;

/** Whether a finished run may set its mode's best: a daily run is the day's result, not a Classic best. */
export function countsForModeBest(daily: boolean): boolean {
  return !daily;
}
