/**
 * The state machine that judges a run: whose turn it is, how far into the sequence the player is,
 * and what each press or timeout means. Every function returns a new state. No Phaser here.
 *
 *   watch   the game is playing the sequence; presses are ignored
 *   input   the player is repeating it
 *   cleared the round was repeated in full; waiting for the next round's sequence
 *   over    out of lives
 */

export type Phase = 'watch' | 'input' | 'cleared' | 'over';

export interface RunState {
  /** Round number, from 1. */
  round: number;
  lives: number;
  sequence: readonly number[];
  /** Steps repeated correctly in this attempt. */
  pos: number;
  phase: Phase;
  /** True until the player misses in this round: a round replayed after a miss is no longer clean. */
  clean: boolean;
}

export type Outcome =
  /** Not the player's turn; nothing changed. */
  | { kind: 'ignored' }
  /** Step `index` was right and there are more to go. */
  | { kind: 'correct'; index: number }
  /** Step `index` was right and it was the last: the round is cleared. `clean` is whether it took one attempt. */
  | { kind: 'clear'; index: number; clean: boolean }
  /** A wrong pad or a step that took too long. `expected` is the pad that was wanted; `over` ends the run. */
  | { kind: 'miss'; reason: 'wrong' | 'timeout'; expected: number; over: boolean };

export interface Step {
  state: RunState;
  outcome: Outcome;
}

/** A run's first state: round 1, watching `sequence`. */
export function startRun(lives: number, sequence: readonly number[]): RunState {
  return { round: 1, lives: Math.max(1, Math.floor(lives)), sequence: [...sequence], pos: 0, phase: 'watch', clean: true };
}

/** Playback has finished: the player's turn starts from the first step. */
export function beginInput(state: RunState): RunState {
  return state.phase === 'watch' ? { ...state, phase: 'input', pos: 0 } : state;
}

function miss(state: RunState, reason: 'wrong' | 'timeout'): Step {
  const lives = state.lives - 1;
  const over = lives <= 0;
  return {
    // A miss that leaves lives sends the round back to playback, to be repeated from its first step.
    state: { ...state, lives: Math.max(0, lives), pos: 0, clean: false, phase: over ? 'over' : 'watch' },
    outcome: { kind: 'miss', reason, expected: state.sequence[state.pos], over },
  };
}

/** The player pressed `pad`. */
export function press(state: RunState, pad: number): Step {
  if (state.phase !== 'input') return { state, outcome: { kind: 'ignored' } };
  if (pad !== state.sequence[state.pos]) return miss(state, 'wrong');
  const index = state.pos;
  const pos = index + 1;
  if (pos >= state.sequence.length) {
    return { state: { ...state, pos, phase: 'cleared' }, outcome: { kind: 'clear', index, clean: state.clean } };
  }
  return { state: { ...state, pos }, outcome: { kind: 'correct', index } };
}

/** The player took too long over the step they were on. */
export function timeout(state: RunState): Step {
  if (state.phase !== 'input') return { state, outcome: { kind: 'ignored' } };
  return miss(state, 'timeout');
}

/** After a cleared round: the next one, watching `sequence`. */
export function nextRound(state: RunState, sequence: readonly number[]): RunState {
  if (state.phase !== 'cleared') return state;
  return { ...state, round: state.round + 1, sequence: [...sequence], pos: 0, phase: 'watch', clean: true };
}
