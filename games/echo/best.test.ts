import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadBests, MODE_BEST_KEY, parseBests, recordModeScore, runDetail, shownBest } from './best';
import { BEST_KEYS, SAVE_KEYS } from './trophies';
import { installMemoryStorage } from '../../shared/test-utils';

afterEach(() => vi.unstubAllGlobals());

describe('best per mode', () => {
  it('reads only well-formed scores', () => {
    expect(parseBests({ classic: 900, blitz: 1400 })).toEqual({ classic: 900, blitz: 1400 });
    expect(parseBests({ classic: 'x', blitz: -5, other: 3 })).toEqual({ classic: 0, blitz: 0 });
    expect(parseBests({ classic: 12.5, blitz: 0 })).toEqual({ classic: 12.5, blitz: 0 });
    expect(parseBests({ classic: Infinity, blitz: NaN })).toEqual({ classic: 0, blitz: 0 });
    for (const bad of [null, undefined, 7, 'x', []]) expect(parseBests(bad)).toEqual({ classic: 0, blitz: 0 });
  });

  it('keeps a best for each mode, so a Blitz score never stands as the Classic best', () => {
    installMemoryStorage({ [`gh-arcade:${MODE_BEST_KEY}`]: '{"classic":500,"blitz":0}' });
    expect(recordModeScore('blitz', 2000, 0)).toBe(true);
    expect(loadBests()).toEqual({ classic: 500, blitz: 2000 });
    expect(recordModeScore('classic', 600, 0)).toBe(true);
    expect(loadBests()).toEqual({ classic: 600, blitz: 2000 });
  });

  it('leaves the bests alone for a score that does not beat the mode', () => {
    installMemoryStorage({ [`gh-arcade:${MODE_BEST_KEY}`]: '{"classic":500,"blitz":2000}' });
    expect(recordModeScore('classic', 500, 0)).toBe(false);
    expect(recordModeScore('blitz', 1999, 0)).toBe(false);
    expect(loadBests()).toEqual({ classic: 500, blitz: 2000 });
  });

  it('does not call the first run after an update a new best unless it beats the arcade best', () => {
    installMemoryStorage();
    expect(recordModeScore('classic', 900, 5000)).toBe(false);
    expect(loadBests()).toEqual({ classic: 900, blitz: 0 });
    // From then on the mode has a best of its own.
    expect(recordModeScore('classic', 1000, 5000)).toBe(true);
    expect(recordModeScore('blitz', 5001, 5000)).toBe(true);
    expect(shownBest({ classic: 0, blitz: 0 }, 'classic', 5000)).toBe(5000);
    expect(shownBest({ classic: 900, blitz: 0 }, 'classic', 5000)).toBe(900);
  });

  it('saves a new best and reads it back', () => {
    const storage = installMemoryStorage();
    expect(loadBests()).toEqual({ classic: 0, blitz: 0 });
    expect(recordModeScore('blitz', 1200, 0)).toBe(true);
    expect(recordModeScore('blitz', 800, 0)).toBe(false);
    expect(recordModeScore('classic', 300, 0)).toBe(true);
    expect(loadBests()).toEqual({ classic: 300, blitz: 1200 });
    expect(JSON.parse(storage.data.get(`gh-arcade:${MODE_BEST_KEY}`) ?? 'null')).toEqual({ classic: 300, blitz: 1200 });
  });

  it('reads malformed saves as zero, keeps fractions, and stores a first mode score below the arcade best', () => {
    const storage = installMemoryStorage({ [`gh-arcade:${MODE_BEST_KEY}`]: '[1,2' });
    expect(loadBests()).toEqual({ classic: 0, blitz: 0 });
    expect(recordModeScore('classic', 0, 0)).toBe(false);
    expect(recordModeScore('classic', -5, 0)).toBe(false);
    expect(storage.data.get(`gh-arcade:${MODE_BEST_KEY}`)).toBe('[1,2');
    expect(recordModeScore('classic', 900.5, 5000)).toBe(false);
    expect(storage.data.get(`gh-arcade:${MODE_BEST_KEY}`)).toBe('{"classic":900.5,"blitz":0}');
    expect(recordModeScore('classic', 900.5, 5000)).toBe(false);
    expect(recordModeScore('classic', 1000, 5000)).toBe(true);
    expect(storage.data.get(`gh-arcade:${MODE_BEST_KEY}`)).toBe('{"classic":1000,"blitz":0}');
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
