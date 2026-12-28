import { describe, expect, it } from 'vitest';
import { reveal, seededBoard } from '../../games/mines/board';
import { DIFFICULTIES } from '../../games/mines/config';
import { gameToSaved } from '../../games/mines/saved';
import type { GameEntry } from '../../games/registry';
import { GAME_MANIFESTS } from '../../shared/game-manifests';
import { createRng } from '../../shared/rng';
import { boardWaiting, cardBest, cardHref, isNew, lastPlayedSlug, matchesSearch, NEW_FOR_DAYS, NOT_PLAYED, passesFilters, shouldRenderForStorage, sorted, type StatsFor, validFilters, validSort } from './cards';

describe('cardBest', () => {
  it('shows the arcade score, or nothing before a score', () => {
    expect(cardBest(7100)).toBe(`Best ${(7100).toLocaleString()}`);
    expect(cardBest(0)).toBeNull();
  });

  it('lets a game word its own best', () => {
    expect(cardBest(7100, (s) => `Best round ${s / 100}`)).toBe('Best round 71');
    expect(cardBest(7100, () => null)).toBeNull();
  });
});

const game = (slug: string, title: string, tags: string[] = []): GameEntry => ({ slug, title, description: '', tags, accent: '#fff' });

// Registry order: Snake, Hop, Astro, Pong.
const GAMES = [game('snake', 'Neon Snake', ['classic', 'daily']), game('hop', 'Neon Hop', ['daily']), game('astro', 'Astro Blaster', ['shooter']), game('pong', 'Neon Pong')];

/** Stats for the games named; any other game has never been played. */
const stats =
  (played: Record<string, { plays: number; lastPlayed?: number }>): StatsFor =>
  (slug) =>
    played[slug] ?? { plays: 0 };

const slugs = (list: GameEntry[]) => list.map((g) => g.slug);

describe('sorted', () => {
  it('keeps registry order when featured', () => {
    expect(sorted(GAMES, 'featured', stats({ pong: { plays: 9, lastPlayed: 5 } }))).toBe(GAMES);
  });

  it('puts the most recently played first and keeps registry order for games never played', () => {
    const order = sorted(GAMES, 'recent', stats({ astro: { plays: 1, lastPlayed: 200 }, pong: { plays: 3, lastPlayed: 900 } }));
    expect(slugs(order)).toEqual(['pong', 'astro', 'snake', 'hop']);
  });

  it('orders by plays, keeping registry order between equal counts', () => {
    const order = sorted(GAMES, 'plays', stats({ hop: { plays: 4 }, astro: { plays: 4 }, pong: { plays: 7 } }));
    expect(slugs(order)).toEqual(['pong', 'hop', 'astro', 'snake']);
  });

  it('orders by title', () => {
    expect(slugs(sorted(GAMES, 'title', stats({})))).toEqual(['astro', 'hop', 'pong', 'snake']);
  });

  it('leaves the list it was given alone', () => {
    const before = slugs(GAMES);
    sorted(GAMES, 'title', stats({}));
    expect(slugs(GAMES)).toEqual(before);
  });
});

describe('lastPlayedSlug', () => {
  it('is null when nothing has been played', () => {
    expect(lastPlayedSlug(GAMES, stats({}))).toBeNull();
    // Plays without a time (from before it was recorded) do not count.
    expect(lastPlayedSlug(GAMES, stats({ hop: { plays: 3 } }))).toBeNull();
  });

  it('names the game with the latest run', () => {
    expect(lastPlayedSlug(GAMES, stats({ snake: { plays: 1, lastPlayed: 50 }, astro: { plays: 1, lastPlayed: 80 }, pong: { plays: 1, lastPlayed: 20 } }))).toBe('astro');
  });
});

describe('boardWaiting', () => {
  it('is true for an unfinished normal board and for one of today, and for nothing else', () => {
    expect(boardWaiting({ day: 0 }, '2026-12-27')).toBe(true);
    expect(boardWaiting({ day: 20261227 }, '2026-12-27')).toBe(true);
    expect(boardWaiting({ day: 20261226 }, '2026-12-27')).toBe(false);
    for (const saved of [null, 7, [], {}]) expect(boardWaiting(saved, '2026-12-27')).toBe(false);
  });

  it('reads the boards that the games save', () => {
    const mines = seededBoard(DIFFICULTIES.easy, createRng(1).next);
    reveal(mines.board, mines.start);
    for (const day of [null, '2026-12-27']) expect(boardWaiting(gameToSaved({ difficulty: 'easy', day, elapsedMs: 5, placedFlag: false, board: mines.board }), '2026-12-27')).toBe(true);
    expect(GAME_MANIFESTS.filter((m) => m.UNFINISHED_KEY).map((m) => m.slug)).toEqual(['mines', 'nonogram']);
  });
});

describe('shouldRenderForStorage', () => {
  const WATCHED = ['mines:board', 'nonogram:board'];

  it('re-renders for clears, trophies and daily records only', () => {
    const states = new Map<string, boolean>();
    const check = (key: string | null) => shouldRenderForStorage(key, WATCHED, () => false, states);
    for (const key of [null, 'gh-arcade:trophies', 'gh-arcade:snake:daily']) {
      expect(check(key), String(key)).toBe(true);
    }
    for (const key of [
      'other:trophies',
      'gh-arcade:settings',
      'gh-arcade:hub:tag',
      'gh-arcade:hub:sort',
      'gh-arcade:mines:best-times',
      'gh-arcade:crates:custom',
      'gh-arcade:persist-asked',
      'gh-arcade:storage-check',
      'gh-arcade:hub:ios-install-hint',
      'gh-arcade:stack:daily:2026-11-12',
    ]) {
      expect(check(key), key).toBe(false);
    }
  });

  it('re-renders when an unfinished board starts or ends, not on each saved move', () => {
    const today = '2026-12-27';
    const saved: Record<string, unknown> = {};
    const waiting = (key: string) => boardWaiting(saved[key] ?? null, today);
    const states = new Map(WATCHED.map((key) => [key, false]));
    let renders = 0;
    const onStorage = (key: string | null) => {
      if (!shouldRenderForStorage(key, WATCHED, waiting, states)) return;
      renders++;
      for (const watched of WATCHED) states.set(watched, waiting(watched));
    };

    saved['nonogram:board'] = { day: 0, cells: [1] };
    onStorage('gh-arcade:nonogram:board');
    expect(renders).toBe(1);

    saved['nonogram:board'] = { day: 0, cells: [1, 2] };
    onStorage('gh-arcade:nonogram:board');
    saved['nonogram:board'] = { day: 20261227, cells: [1, 2, 3] };
    onStorage('gh-arcade:nonogram:board');
    expect(renders).toBe(1);

    delete saved['nonogram:board'];
    onStorage('gh-arcade:nonogram:board');
    expect(renders).toBe(2);

    saved['mines:board'] = { day: 20261226 };
    onStorage('gh-arcade:mines:board');
    expect(renders).toBe(2);
  });
});

describe('cardHref', () => {
  it('opens the game on DAILY while the challenge of the day is waiting', () => {
    expect(cardHref('hop', true)).toBe('games/hop/?mode=daily');
  });

  it('opens the game plainly once the daily is played, or when it has none', () => {
    expect(cardHref('hop', false)).toBe('games/hop/');
  });

  it('escapes a slug that is not safe in a path', () => {
    expect(cardHref('odd slug', false)).toBe('games/odd%20slug/');
  });
});

describe('remembered choices', () => {
  it('keeps the filters that still mean something, once each', () => {
    expect(validFilters(['daily', NOT_PLAYED, 'retired', 7, 'daily'], GAMES)).toEqual(['daily', NOT_PLAYED]);
  });

  it('still reads the one tag, or "All", that was saved before', () => {
    expect(validFilters('daily', GAMES)).toEqual(['daily']);
    for (const saved of [null, 'retired', 7, { daily: true }]) expect(validFilters(saved, GAMES)).toEqual([]);
  });

  it('keeps a known sort and falls back to featured for anything else', () => {
    expect(validSort('plays')).toBe('plays');
    expect(validSort('bogus')).toBe('featured');
    expect(validSort(null)).toBe('featured');
    expect(validSort(2)).toBe('featured');
  });
});

describe('passesFilters', () => {
  const shown = (...filters: string[]) => slugs(GAMES.filter((g) => passesFilters(g, filters, ['hop', 'astro'])));

  it('shows everything without a filter, and only what matches all of several', () => {
    expect(shown()).toEqual(slugs(GAMES));
    expect(shown('daily')).toEqual(['snake', 'hop']);
    expect(shown('daily', 'classic')).toEqual(['snake']);
    expect(shown('classic', 'shooter')).toEqual([]);
  });

  it('lists the games not played yet, alone or with a tag', () => {
    expect(shown(NOT_PLAYED)).toEqual(['hop', 'astro']);
    expect(shown(NOT_PLAYED, 'daily')).toEqual(['hop']);
  });
});

describe('matchesSearch', () => {
  const game: GameEntry = { slug: 'stack', title: 'Neon Stack', description: 'Falling blocks. Clear lines to score.', tags: ['puzzle', 'classic'], accent: '#fff' };

  it('matches everything when nothing is typed', () => {
    expect(matchesSearch(game, '')).toBe(true);
    expect(matchesSearch(game, '   ')).toBe(true);
  });

  it('looks in the title, the description and the tags, in any case', () => {
    expect(matchesSearch(game, 'STACK')).toBe(true);
    expect(matchesSearch(game, 'falling')).toBe(true);
    expect(matchesSearch(game, 'classic')).toBe(true);
    expect(matchesSearch(game, 'pinball')).toBe(false);
  });

  it('needs every word, in any order', () => {
    expect(matchesSearch(game, 'lines neon')).toBe(true);
    expect(matchesSearch(game, 'neon pinball')).toBe(false);
  });
});

describe('isNew', () => {
  const game = (added?: string): GameEntry => ({ slug: 'glide', title: 'Neon Glide', description: 'd', tags: ['endless'], accent: '#fff', added });

  it('marks an unplayed game for a while after it was added', () => {
    expect(isNew(game('2026-12-03'), 0, '2026-12-03')).toBe(true);
    expect(isNew(game('2026-12-03'), 0, '2026-12-20')).toBe(true);
    expect(NEW_FOR_DAYS).toBe(30);
    expect(isNew(game('2026-12-03'), 0, '2027-01-01')).toBe(true);
    expect(isNew(game('2026-12-03'), 0, '2027-01-02')).toBe(false);
  });

  it('stops once the game has been played, and ignores games with no date or a date in the future', () => {
    expect(isNew(game('2026-12-03'), 1, '2026-12-04')).toBe(false);
    expect(isNew(game(), 0, '2026-12-04')).toBe(false);
    expect(isNew(game('2026-12-10'), 0, '2026-12-04')).toBe(false);
    expect(isNew(game('not a date'), 0, '2026-12-04')).toBe(false);
  });
});
