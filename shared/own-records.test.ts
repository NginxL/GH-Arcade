import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recordCustomSolve } from '../games/crates/custom';
import { recordSolve } from '../games/crates/progress';
import { recordModeScore as recordEcho } from '../games/echo/best';
import { recordRound } from '../games/golf/best';
import { recordModeScore as recordMatch } from '../games/match/best';
import { finishedStreak } from '../games/tanks/match';
import { bestTimes } from './best-times';
import { countsAsRecord, markRunStart, notePlayedFrame, setGameSpeed } from './frame';
import { installMemoryStorage } from './test-utils';
import { setTurnRun } from './turns';

let storage: ReturnType<typeof installMemoryStorage>;
beforeEach(() => {
  storage = installMemoryStorage();
  markRunStart();
});
afterEach(() => {
  setGameSpeed(1);
  setTurnRun(false);
  markRunStart();
  vi.unstubAllGlobals();
});

/** Plays one frame at 70% speed, then turns the speed back up: the run stays an assisted one. */
const slowTheRun = () => {
  setGameSpeed(0.7);
  notePlayedFrame(16);
  setGameSpeed(1);
};

describe('records a game keeps for itself', () => {
  const saves: Record<string, () => void> = {
    'a best time (Mines, Nonogram)': () => bestTimes('mines:best-times', ['easy']).save('easy', 42),
    'an Echo mode best': () => recordEcho('classic', 900, 0),
    'a Match mode best': () => recordMatch('moves', 900),
    'a Golf best round': () => recordRound(27, 0),
  };

  it.each(Object.entries(saves))('%s is saved at full speed and left alone by a slowed run', (_name, save) => {
    slowTheRun();
    save();
    expect(storage.data.size).toBe(0);
    markRunStart();
    save();
    expect(storage.data.size).toBe(1);
  });

  it('Crates bests, of built-in and custom levels', () => {
    slowTheRun();
    expect(recordSolve({ First: 12 }, 'First', 9)).toEqual({ progress: { First: 12 }, improved: false });
    expect(recordCustomSolve({ abc: 12 }, 'abc', 9)).toEqual({ bests: { abc: 12 }, improved: false });
    markRunStart();
    expect(recordSolve({ First: 12 }, 'First', 9)).toEqual({ progress: { First: 9 }, improved: true });
    expect(recordCustomSolve({ abc: 12 }, 'abc', 9)).toEqual({ bests: { abc: 9 }, improved: true });
  });

  it('a Tanks streak, which a slowed match neither lengthens nor ends', () => {
    const before = { current: 3, best: 5 };
    for (const won of [true, false]) expect(finishedStreak(before, 'hard', won, false)).toEqual(before);
    expect(finishedStreak(before, 'hard', true, true)).toEqual({ current: 4, best: 5 });
    expect(finishedStreak(before, 'hard', false, true)).toEqual({ current: 0, best: 5 });
  });

  it('does not count a TURNS run either', () => {
    expect(countsAsRecord()).toBe(true);
    setTurnRun(true);
    expect(countsAsRecord()).toBe(false);
  });
});
