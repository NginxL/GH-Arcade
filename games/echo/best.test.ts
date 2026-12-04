import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadBests, MODE_BEST_KEY, parseBests, recordModeScore, runDetail, withScore } from './best';
import { BEST_KEYS, SAVE_KEYS } from './trophies';
import { installMemoryStorage } from '../../shared/test-utils';

afterEach(() => vi.unstubAllGlobals());

describe('best per mode', () => {
  it('reads only well-formed scores', () => {
    expect(parseBests({ classic: 900, blitz: 1400 })).toEqual({ classic: 900, blitz: 1400 });
    expect(parseBests({ classic: 'x', blitz: -5, other: 3 })).toEqual({ classic: 0, blitz: 0 });
    for (const bad of [null, undefined, 7, 'x', []]) expect(parseBests(bad)).toEqual({ classic: 0, blitz: 0 });
  });

  it('keeps a best for each mode, so a Blitz score never stands as the Classic best', () => {
    const start = { classic: 500, blitz: 0 };
    const blitz = withScore(start, 'blitz', 2000);
    expect(blitz).toEqual({ bests: { classic: 500, blitz: 2000 }, isBest: true });
    expect(withScore(blitz.bests, 'classic', 600)).toEqual({ bests: { classic: 600, blitz: 2000 }, isBest: true });
  });

  it('leaves the bests alone for a score that does not beat the mode', () => {
    const bests = { classic: 500, blitz: 2000 };
    expect(withScore(bests, 'classic', 500)).toEqual({ bests, isBest: false });
    expect(withScore(bests, 'blitz', 1999)).toEqual({ bests, isBest: false });
    expect(withScore({ classic: 0, blitz: 0 }, 'classic', 0).isBest).toBe(false);
  });

  it('saves a new best and reads it back', () => {
    const storage = installMemoryStorage();
    expect(loadBests()).toEqual({ classic: 0, blitz: 0 });
    expect(recordModeScore('blitz', 1200)).toBe(true);
    expect(recordModeScore('blitz', 800)).toBe(false);
    expect(recordModeScore('classic', 300)).toBe(true);
    expect(loadBests()).toEqual({ classic: 300, blitz: 1200 });
    expect(JSON.parse(storage.data.get(`gh-arcade:${MODE_BEST_KEY}`) ?? 'null')).toEqual({ classic: 300, blitz: 1200 });
  });

  it('is reset with the best scores and carried by backups, higher winning', () => {
    expect(BEST_KEYS).toContain(MODE_BEST_KEY);
    expect(SAVE_KEYS[MODE_BEST_KEY]).toBe('higher');
  });

  it('words the end screen line', () => {
    expect(runDetail('CLASSIC', false, 7, 0)).toBe('CLASSIC   ROUND 7');
    expect(runDetail('BLITZ', false, 4, 2)).toBe('BLITZ   ROUND 4   2 PERFECT');
    expect(runDetail('BLITZ', true, 9, 1)).toBe('NEW BLITZ BEST   ROUND 9   1 PERFECT');
  });
});
