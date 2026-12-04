import { describe, expect, it } from 'vitest';
import { beginInput, nextRound, press, type RunState, startRun, timeout } from './judge';

/** A run in its input phase. */
const playing = (lives: number, sequence: number[]): RunState => beginInput(startRun(lives, sequence));

/** Presses each pad in turn and returns the last step. */
function pressAll(state: RunState, pads: number[]) {
  let step = { state, outcome: { kind: 'ignored' } as ReturnType<typeof press>['outcome'] };
  for (const pad of pads) step = press(step.state, pad);
  return step;
}

describe('startRun', () => {
  it('starts round 1 watching, with a copy of the sequence', () => {
    const sequence = [0, 1];
    const state = startRun(3, sequence);
    expect(state).toEqual({ round: 1, lives: 3, sequence: [0, 1], pos: 0, phase: 'watch', clean: true });
    expect(state.sequence).not.toBe(sequence);
  });

  it('never starts with less than one life', () => {
    expect(startRun(0, [0]).lives).toBe(1);
  });
});

describe('watching', () => {
  it('ignores presses and timeouts during playback', () => {
    const state = startRun(3, [0, 1]);
    expect(press(state, 0)).toEqual({ state, outcome: { kind: 'ignored' } });
    expect(press(state, 2)).toEqual({ state, outcome: { kind: 'ignored' } });
    expect(timeout(state)).toEqual({ state, outcome: { kind: 'ignored' } });
  });

  it('hands over to the player once', () => {
    const state = beginInput(startRun(3, [0, 1]));
    expect(state.phase).toBe('input');
    expect(beginInput(state)).toBe(state);
  });
});

describe('press', () => {
  it('accepts the right pads in order', () => {
    const first = press(playing(3, [2, 0, 3]), 2);
    expect(first.outcome).toEqual({ kind: 'correct', index: 0 });
    expect(first.state.pos).toBe(1);
    const second = press(first.state, 0);
    expect(second.outcome).toEqual({ kind: 'correct', index: 1 });
    expect(second.state).toMatchObject({ pos: 2, phase: 'input', lives: 3, clean: true });
  });

  it('clears the round on the last step', () => {
    const { state, outcome } = pressAll(playing(3, [2, 0, 3]), [2, 0, 3]);
    expect(outcome).toEqual({ kind: 'clear', index: 2, clean: true });
    expect(state).toMatchObject({ phase: 'cleared', pos: 3, lives: 3, round: 1 });
  });

  it('clears a one-step round at once', () => {
    expect(press(playing(1, [1]), 1).outcome).toEqual({ kind: 'clear', index: 0, clean: true });
  });

  it('does not change the state it was given', () => {
    const state = playing(3, [2, 0]);
    press(state, 2);
    press(state, 1);
    expect(state).toEqual({ round: 1, lives: 3, sequence: [2, 0], pos: 0, phase: 'input', clean: true });
  });

  it('costs a life for a wrong pad and sends the round back to playback', () => {
    const { state, outcome } = pressAll(playing(3, [2, 0, 3]), [2, 1]);
    expect(outcome).toEqual({ kind: 'miss', reason: 'wrong', expected: 0, over: false });
    expect(state).toMatchObject({ lives: 2, pos: 0, phase: 'watch', clean: false, round: 1 });
    expect(state.sequence).toEqual([2, 0, 3]);
  });

  it('ignores everything once the round is cleared', () => {
    const cleared = pressAll(playing(3, [1]), [1]).state;
    expect(press(cleared, 1)).toEqual({ state: cleared, outcome: { kind: 'ignored' } });
    expect(timeout(cleared)).toEqual({ state: cleared, outcome: { kind: 'ignored' } });
  });
});

describe('timeout', () => {
  it('counts as a miss on the step the player was on', () => {
    const waiting = press(playing(2, [3, 1, 1]), 3).state;
    const { state, outcome } = timeout(waiting);
    expect(outcome).toEqual({ kind: 'miss', reason: 'timeout', expected: 1, over: false });
    expect(state).toMatchObject({ lives: 1, pos: 0, phase: 'watch', clean: false });
  });
});

describe('lives', () => {
  it('ends the run on the last life, for a wrong pad or a timeout', () => {
    const wrong = press(playing(1, [0, 1]), 3);
    expect(wrong.outcome).toEqual({ kind: 'miss', reason: 'wrong', expected: 0, over: true });
    expect(wrong.state).toMatchObject({ lives: 0, phase: 'over' });
    const slow = timeout(playing(1, [0, 1]));
    expect(slow.outcome).toEqual({ kind: 'miss', reason: 'timeout', expected: 0, over: true });
    expect(slow.state.phase).toBe('over');
  });

  it('lasts exactly as many misses as there are lives', () => {
    let state = playing(3, [0]);
    const outcomes: boolean[] = [];
    for (let i = 0; i < 3; i++) {
      const step = press(state, 1);
      outcomes.push(step.outcome.kind === 'miss' && step.outcome.over);
      state = beginInput(step.state);
    }
    expect(outcomes).toEqual([false, false, true]);
    expect(state).toMatchObject({ lives: 0, phase: 'over' });
  });

  it('ignores input after the run is over', () => {
    const over = press(playing(1, [0]), 1).state;
    expect(press(over, 0)).toEqual({ state: over, outcome: { kind: 'ignored' } });
    expect(timeout(over)).toEqual({ state: over, outcome: { kind: 'ignored' } });
    expect(beginInput(over)).toBe(over);
    expect(nextRound(over, [0, 1])).toBe(over);
  });
});

describe('a replayed round', () => {
  it('can still be cleared, but no longer cleanly', () => {
    const missed = press(playing(3, [1, 2]), 0).state;
    const { state, outcome } = pressAll(beginInput(missed), [1, 2]);
    expect(outcome).toEqual({ kind: 'clear', index: 1, clean: false });
    expect(state).toMatchObject({ phase: 'cleared', lives: 2 });
  });
});

describe('nextRound', () => {
  it('moves a cleared run on, clean again, keeping its lives', () => {
    const missed = press(playing(3, [1]), 0).state;
    const cleared = press(beginInput(missed), 1).state;
    const next = nextRound(cleared, [1, 3]);
    expect(next).toEqual({ round: 2, lives: 2, sequence: [1, 3], pos: 0, phase: 'watch', clean: true });
  });

  it('does nothing unless the round is cleared', () => {
    const watching = startRun(3, [0]);
    expect(nextRound(watching, [0, 1])).toBe(watching);
    const input = beginInput(watching);
    expect(nextRound(input, [0, 1])).toBe(input);
  });

  it('plays several rounds end to end', () => {
    const rounds = [[0], [0, 2], [0, 2, 2], [0, 2, 2, 1]];
    let state = startRun(3, rounds[0]);
    for (let i = 0; i < rounds.length; i++) {
      const step = pressAll(beginInput(state), rounds[i]);
      expect(step.outcome.kind).toBe('clear');
      state = i + 1 < rounds.length ? nextRound(step.state, rounds[i + 1]) : step.state;
    }
    expect(state).toMatchObject({ round: 4, lives: 3, phase: 'cleared' });
  });
});
