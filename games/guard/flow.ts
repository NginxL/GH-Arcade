import { standing } from './field';
import { SHOT_COST } from './config';

/**
 * How a Sky Guard run moves along, free of Phaser so it can be unit tested: when a wave is clear,
 * when the cannon may fire, what a landed threat costs, what the tally pays out and what the run's
 * end reports. The scene keeps input, drawing, sound and timers and asks these what to do.
 */

/** play: threats are falling and the cannon fires. tally: the wave's bonus is on show. */
export type Phase = 'play' | 'tally';

// ---------------------------------------------------------------- the wave

/** What is still in the sky, as counts. */
export interface Sky {
  /** Spawns of the wave that have not been launched yet. */
  spawnsLeft: number;
  threats: number;
  shots: number;
  blasts: number;
}

/**
 * Where a wave stands. `play` while anything is still to fall; `clearing` once the last threat is
 * gone but a shot or a blast is still in the air; `tally` when the sky is empty.
 */
export type WaveState = 'play' | 'clearing' | 'tally';

export function waveState(sky: Sky): WaveState {
  if (sky.spawnsLeft > 0 || sky.threats > 0) return 'play';
  return sky.blasts === 0 && sky.shots === 0 ? 'tally' : 'clearing';
}

/**
 * The charge the tally pays for. It is read once, on the first frame the sky is clear of threats,
 * before the meter tops itself up again: `reading` is -1 until then and is kept afterwards.
 */
export function chargeReading(reading: number, charge: number): number {
  return reading < 0 ? charge : reading;
}

/** Counts the tally down. True when it is over and the next wave starts. */
export function tallyDone(timer: number): boolean {
  return timer <= 0;
}

// ---------------------------------------------------------------- the cannon

/**
 * What pulling the trigger does. `blocked`: nothing at all (the run is over, the tally is up or the
 * cannon is between shots). `dry`: the cannon is knocked out or short of charge, so it only clicks.
 * `fire`: a shot leaves.
 */
export type FireOutcome = 'blocked' | 'dry' | 'fire';

export function fireOutcome(over: boolean, phase: Phase, cooldown: number, stun: number, charge: number): FireOutcome {
  if (over || phase !== 'play' || cooldown > 0) return 'blocked';
  return stun > 0 || charge < SHOT_COST ? 'dry' : 'fire';
}

// ---------------------------------------------------------------- domes

/**
 * What follows a dome being hit, given the domes after the hit. `stands`: others still stand (or
 * the run had already ended). `spare`: the last dome fell and a banked spare goes up at once.
 * `over`: the last dome fell with no spare, which ends the run.
 */
export type LandOutcome = 'stands' | 'spare' | 'over';

export function landOutcome(alive: readonly boolean[], spares: number, over = false): LandOutcome {
  if (over || standing(alive) > 0) return 'stands';
  return spares > 0 ? 'spare' : 'over';
}

/** How many lost domes the tally rebuilds: one per banked spare, as far as there are domes down. */
export function rebuildCount(alive: readonly boolean[], spares: number): number {
  const lost = alive.length - standing(alive);
  return Math.max(0, Math.min(Math.floor(spares), lost));
}

/** Whether clearing `wave` earns the flawless trophy: wave 4 or later with no dome lost all run. */
export function earnsFlawless(wave: number, domeLost: boolean): boolean {
  return wave >= 4 && !domeLost;
}

// ---------------------------------------------------------------- the threat list

/**
 * Removes one item without keeping the list in order: the last one takes its place. A loop walking
 * the list backwards may call this on the item it is on, and may append new items first: the item
 * moved into the gap is one of the appended ones or one the walk has already been past, so no
 * item waiting to be visited is skipped or lost.
 */
export function swapRemove<T>(list: T[], index: number): void {
  const last = list.pop()!;
  if (index < list.length) list[index] = last;
}

// ---------------------------------------------------------------- the end

/** The end screen's line for a finished run. */
export function runDetail(wave: number): string {
  return `REACHED WAVE ${wave}`;
}
