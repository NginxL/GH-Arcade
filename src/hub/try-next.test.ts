import { describe, expect, it } from 'vitest';
import type { GameEntry } from '../../games/registry';
import { suggested } from './try-next';

const game = (slug: string, ...tags: string[]): GameEntry => ({ slug, title: slug, description: '', tags, accent: '#fff' });
const GAMES = [game('snake', 'classic', 'daily'), game('astro', 'shooter', 'daily'), game('mines', 'puzzle', 'daily'), game('siege', 'shooter'), game('crates', 'puzzle')];
const plays = (played: Record<string, number>) => (slug: string) => ({ plays: played[slug] ?? 0 });
const slugs = (list: GameEntry[]) => list.map((g) => g.slug);

describe('suggested', () => {
  it('keeps the order of the arcade before anything is played', () => {
    expect(slugs(suggested(GAMES, slugs(GAMES), plays({})))).toEqual(slugs(GAMES));
  });

  it('puts games like the ones played most first, and leaves out played ones', () => {
    expect(slugs(suggested(GAMES, ['snake', 'siege', 'crates'], plays({ mines: 9, astro: 2 })))).toEqual(['crates', 'siege', 'snake']);
  });

  it('does not take a daily challenge for a taste', () => {
    expect(slugs(suggested(GAMES, ['snake', 'siege'], plays({ mines: 9 })))).toEqual(['snake', 'siege']);
  });

  it('has nothing to suggest once every game is played', () => {
    expect(suggested(GAMES, [], plays({ snake: 1 }))).toEqual([]);
  });
});
