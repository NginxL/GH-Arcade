import { type ModeRules, STEP_ROUND_SCALE } from './config';

/** What a run earns. No Phaser here. */

const roundOf = (round: number) => Math.max(1, Math.floor(round));

/** Points for one correct step: the mode's value, worth more each round. */
export function stepPoints(rules: ModeRules, round: number): number {
  return Math.round(rules.stepPoints * (1 + (roundOf(round) - 1) * STEP_ROUND_SCALE));
}

/** The bonus for clearing a round, which grows with the round number. */
export function clearBonus(rules: ModeRules, round: number): number {
  return rules.clearBonus * roundOf(round);
}

/** The bonus for a perfect round, which grows with the length of the sequence. */
export function perfectBonus(rules: ModeRules, length: number): number {
  return rules.perfectPerStep * Math.max(0, Math.floor(length));
}

/** Everything a cleared round of `length` steps pays in total, its steps included. */
export function roundTotal(rules: ModeRules, round: number, length: number, perfect: boolean): number {
  return stepPoints(rules, round) * length + clearBonus(rules, round) + (perfect ? perfectBonus(rules, length) : 0);
}
