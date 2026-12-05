import { describe, expect, it } from 'vitest';
import { LEAD_IN_MS, MISS_PAUSE_MS, type ModeRules, MODES } from './config';
import { countsForModeBest, newTally, REPLAY_WAIT_MS, type RunTally, scoreClear, scoreStep } from './flow';
import { beginInput, nextRound, press, type RunState, startRun } from './judge';
import { clearBonus, perfectBonus, roundTotal, stepPoints } from './scoring';
import { perfectBudgetMs } from './timing';

const classic = MODES.classic;
const blitz = MODES.blitz;

/** Plays a whole round the way the scene does: every press through the judge, every outcome into the tally. */
function playRound(state: RunState, tally: RunTally, rules: ModeRules, inputMs: number): { state: RunState; tally: RunTally; perfect: boolean } {
  let run = beginInput(state);
  let perfect = false;
  for (const pad of state.sequence) {
    const before = run;
    const step = press(run, pad);
    run = step.state;
    expect(step.outcome.kind === 'correct' || step.outcome.kind === 'clear').toBe(true);
    tally = scoreStep(tally, rules, before.round);
    if (step.outcome.kind === 'clear') {
      const cleared = scoreClear(tally, rules, before.round, before.sequence.length, step.outcome.clean, inputMs);
      tally = cleared.tally;
      perfect = cleared.perfect;
    }
  }
  return { state: run, tally, perfect };
}

describe('scoreStep', () => {
  it('adds the step points of the round and nothing else', () => {
    const tally = scoreStep(newTally(), classic, 1);
    expect(tally).toEqual({ score: stepPoints(classic, 1), cleared: 0, perfects: 0 });
    expect(scoreStep(tally, classic, 4).score).toBe(stepPoints(classic, 1) + stepPoints(classic, 4));
  });

  it('does not change the tally it was given', () => {
    const tally = newTally();
    scoreStep(tally, classic, 3);
    expect(tally).toEqual(newTally());
  });
});

describe('scoreClear', () => {
  it('pays the clear bonus and counts the round', () => {
    const result = scoreClear({ score: 100, cleared: 2, perfects: 1 }, classic, 3, 5, false, 0);
    expect(result.bonus).toBe(clearBonus(classic, 3));
    expect(result.perfect).toBe(false);
    expect(result.extra).toBe(0);
    expect(result.tally).toEqual({ score: 100 + clearBonus(classic, 3), cleared: 3, perfects: 1 });
  });

  it('pays the perfect bonus for a clean round inside its budget', () => {
    const result = scoreClear(newTally(), classic, 2, 4, true, perfectBudgetMs(4));
    expect(result.perfect).toBe(true);
    expect(result.extra).toBe(perfectBonus(classic, 4));
    expect(result.tally).toEqual({ score: clearBonus(classic, 2) + perfectBonus(classic, 4), cleared: 1, perfects: 1 });
  });

  it('pays no perfect bonus for a clean round that took too long', () => {
    const result = scoreClear(newTally(), classic, 2, 4, true, perfectBudgetMs(4) + 1);
    expect(result.perfect).toBe(false);
    expect(result.tally).toEqual({ score: clearBonus(classic, 2), cleared: 1, perfects: 0 });
  });

  it('pays no perfect bonus for a replayed round, however fast', () => {
    const result = scoreClear(newTally(), blitz, 2, 4, false, 0);
    expect(result.perfect).toBe(false);
    expect(result.extra).toBe(0);
    expect(result.tally.perfects).toBe(0);
  });
});

describe('a round played through the judge', () => {
  it('pays steps plus clear plus perfect for a clean 3-step round in budget', () => {
    const start = startRun(classic.lives, [0, 2, 1]);
    const { tally, perfect, state } = playRound(start, newTally(), classic, perfectBudgetMs(3));
    expect(state.phase).toBe('cleared');
    expect(perfect).toBe(true);
    expect(tally.score).toBe(stepPoints(classic, 1) * 3 + clearBonus(classic, 1) + perfectBonus(classic, 3));
    expect(tally).toEqual({ score: roundTotal(classic, 1, 3, true), cleared: 1, perfects: 1 });
  });

  it('keeps the steps of a missed attempt but pays no perfect bonus for the replay', () => {
    const start = beginInput(startRun(classic.lives, [0, 2, 1]));
    // One right press, then a wrong one: the step is paid, a life goes and the round plays again.
    let tally = scoreStep(newTally(), classic, 1);
    const missed = press(press(start, 0).state, 3);
    expect(missed.outcome).toMatchObject({ kind: 'miss', over: false });
    const replay = playRound(missed.state, tally, classic, 0);
    tally = replay.tally;
    expect(replay.perfect).toBe(false);
    expect(tally).toEqual({ score: stepPoints(classic, 1) + roundTotal(classic, 1, 3, false), cleared: 1, perfects: 0 });
  });

  it('adds up to roundTotal for every round of a run, in both modes', () => {
    for (const rules of [classic, blitz]) {
      let state = startRun(rules.lives, [1, 3]);
      let tally = newTally();
      let expected = 0;
      for (let round = 1; round <= 8; round++) {
        const length = state.sequence.length;
        const fast = round % 2 === 1;
        const played = playRound(state, tally, rules, fast ? 0 : perfectBudgetMs(length) + 1);
        tally = played.tally;
        expected += roundTotal(rules, round, length, fast);
        expect(played.perfect).toBe(fast);
        expect(tally.score).toBe(expected);
        expect(tally.cleared).toBe(round);
        state = nextRound(played.state, [...state.sequence, round % 4]);
      }
      expect(tally.perfects).toBe(4);
    }
  });
});

describe('the end of a run', () => {
  it('replays a missed round after the miss message, less the playback lead-in', () => {
    expect(REPLAY_WAIT_MS).toBe(MISS_PAUSE_MS - LEAD_IN_MS);
    expect(REPLAY_WAIT_MS).toBeGreaterThan(0);
  });

  it('lets a normal run set its mode best, and not a daily run', () => {
    expect(countsForModeBest(false)).toBe(true);
    expect(countsForModeBest(true)).toBe(false);
  });
});
