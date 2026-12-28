import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage, installWindow } from './test-utils';

beforeEach(() => {
  installMemoryStorage();
  installWindow();
  vi.resetModules();
});
afterEach(() => vi.unstubAllGlobals());

describe('a run with a score of its own', () => {
  it('counts as a play and as the day\'s result, and leaves the best scores alone', async () => {
    const { recordGameOver } = await import('./run-record');
    const { getHighScore, getStats, getTopScores } = await import('./achievements');
    const { getDailyBest } = await import('./rng');
    recordGameOver({ gameId: 'crates', score: 400 });
    const daily = recordGameOver({ gameId: 'crates', score: 950, daily: '2026-12-27', ownScore: true });
    expect(daily).toMatchObject({ isRecord: false, rank: 0 });
    expect(getDailyBest('crates', '2026-12-27')).toBe(950);
    expect(getHighScore('crates')).toBe(400);
    expect(getTopScores('crates').map((s) => s.score)).toEqual([400]);
    expect(getStats('crates').plays).toBe(2);
  });

  it('keeps out of the assisted scores as well', async () => {
    const { recordGameOver } = await import('./run-record');
    const { getAssistScores } = await import('./achievements');
    recordGameOver({ gameId: 'crates', score: 950, daily: '2026-12-27', ownScore: true, assisted: true });
    expect(getAssistScores('crates')).toEqual([]);
  });
});
