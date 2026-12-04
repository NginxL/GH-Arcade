import { MAX_LENGTH, MAX_REPEAT, type ModeRules, PAD_COUNT } from './config';

/**
 * The sequences the pads play. Pads are numbered 0 to 3 (up, right, down, left). Every choice comes
 * from the `random` passed in, so a seeded generator gives everyone the same sequence. No Phaser here.
 */

/** How many times the last pad of a sequence repeats at its end (0 for an empty sequence). */
export function tailRun(sequence: readonly number[]): number {
  let run = 0;
  for (let i = sequence.length - 1; i >= 0 && sequence[i] === sequence[sequence.length - 1]; i--) run++;
  return run;
}

/**
 * The pad to add after `sequence`. Any pad, unless the sequence already ends in MAX_REPEAT of the
 * same one: then it is one of the other three. Uses exactly one random number either way, so a
 * seeded sequence stays in step however it is built.
 */
export function nextPad(sequence: readonly number[], random: () => number): number {
  const roll = Math.min(Math.max(random(), 0), 0.999999);
  if (tailRun(sequence) < MAX_REPEAT) return Math.floor(roll * PAD_COUNT);
  const last = sequence[sequence.length - 1];
  const pick = Math.floor(roll * (PAD_COUNT - 1));
  return pick >= last ? pick + 1 : pick;
}

/** A copy of `sequence` grown to `length` steps (never shortened, never past MAX_LENGTH). */
export function extendSequence(sequence: readonly number[], length: number, random: () => number): number[] {
  const out = [...sequence];
  const target = Math.min(length, MAX_LENGTH);
  while (out.length < target) out.push(nextPad(out, random));
  return out;
}

/** A new sequence of `length` steps. */
export function makeSequence(length: number, random: () => number): number[] {
  return extendSequence([], length, random);
}

/** How many steps a round has: the mode's first length, one more each round, up to MAX_LENGTH. */
export function lengthForRound(rules: ModeRules, round: number): number {
  return Math.min(rules.startLength + Math.max(1, Math.floor(round)) - 1, MAX_LENGTH);
}

/**
 * The sequence for `round`, given the one played the round before (empty for round 1). A mode that
 * keeps its sequence gets the old one with a step added; a `fresh` mode gets a new one throughout.
 */
export function sequenceForRound(rules: ModeRules, round: number, previous: readonly number[], random: () => number): number[] {
  const length = lengthForRound(rules, round);
  return rules.fresh ? makeSequence(length, random) : extendSequence(previous, length, random);
}
