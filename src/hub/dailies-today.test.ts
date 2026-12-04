import { describe, expect, it } from 'vitest';
import type { GameEntry } from '../../games/registry';
import { dailiesToday, dailiesTodayText } from './dailies-today';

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

describe('dailiesTodayText', () => {
  it('says how many of the dailies are played', () => {
    expect(dailiesTodayText({ total: 15, played: 4 })).toBe('Dailies today: 4 of 15 played');
    expect(dailiesTodayText({ total: 15, played: 0 })).toBe('Dailies today: 0 of 15 played');
  });

  it('says so when all of them are', () => {
    expect(dailiesTodayText({ total: 15, played: 15 })).toBe('Dailies today: all 15 played');
  });
});
