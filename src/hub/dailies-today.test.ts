import { describe, expect, it } from 'vitest';
import type { GameEntry } from '../../games/registry';
import { dailyResultsText, dailiesToday, dailiesTodayText } from './dailies-today';

const game = (slug: string): GameEntry => ({ slug, title: slug, description: '', tags: ['daily'], accent: '#fff' });
const GAMES = [game('snake'), game('hop'), game('stack')];

describe('dailiesToday', () => {
  it('counts the dailies played today and lists the rest in the order given', () => {
    const today = dailiesToday(GAMES, (slug) => slug === 'hop');
    expect(today).toMatchObject({ total: 3, played: 1 });
    expect(today.left.map((g) => g.slug)).toEqual(['snake', 'stack']);
  });

  it('has nothing left once every daily is played', () => {
    expect(dailiesToday(GAMES, () => true)).toEqual({ total: 3, played: 3, left: [] });
  });

  it('lists every game before the first daily of the day', () => {
    expect(dailiesToday(GAMES, () => false)).toEqual({ total: 3, played: 0, left: GAMES });
  });
});

describe('dailyResultsText', () => {
  it('says when no daily has been played', () => {
    expect(dailyResultsText('2026-12-04', 15, [])).toBe(
      'GH Arcade dailies 2026-12-04: no dailies played yet (0 of 15)',
    );
  });

  it('lists every played result in the order supplied, including a zero score', () => {
    expect(dailyResultsText('2026-12-04', 3, [
      { title: 'Neon Stack', score: 48200 },
      { title: 'Neon Hop', score: 1330 },
      { title: 'Astro Blaster', score: 0 },
    ])).toBe('GH Arcade dailies 2026-12-04: Stack 48,200, Hop 1,330, Astro Blaster 0 (3 of 3)');
  });
});

describe('dailiesTodayText', () => {
  it('says how many of the dailies are played', () => {
    expect(dailiesTodayText({ total: 15, played: 4 })).toBe('Dailies today: 4 of 15 played');
    expect(dailiesTodayText({ total: 15, played: 0 })).toBe('Dailies today: 0 of 15 played');
  });

  it('says so when all of them are', () => {
    expect(dailiesTodayText({ total: 15, played: 15 })).toBe('Dailies today: all 15 played');
  });
});
