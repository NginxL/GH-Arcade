import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GAMES, thumbnailUrl } from './registry';
import { TROPHIES } from '../shared/achievements';

/**
 * The list of games has two sources: Vite builds a page for every games/<slug>/index.html and the
 * hub (and the "play every game" trophy) lists registry.json. Trophies are declared per game in
 * games/<slug>/trophies.ts. These checks keep them in step.
 */

const gamesDir = import.meta.dirname;
const publicDir = resolve(gamesDir, '..', 'public');
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const games = GAMES;
const slugs = games.map((g) => g.slug);

/** Folders Vite turns into pages: not starting with "_" and containing index.html (see vite.config.ts). */
const folders = readdirSync(gamesDir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith('_') && existsSync(resolve(gamesDir, d.name, 'index.html')))
  .map((d) => d.name);

describe('registry.json', () => {
  it('has unique, well-formed slugs', () => {
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) expect(slug).toMatch(SLUG);
  });

  it('lists exactly the game folders that are built', () => {
    expect([...slugs].sort()).toEqual([...folders].sort());
  });

  it.each(games)('$slug has complete card details', (game) => {
    expect(game.title.trim()).not.toBe('');
    expect(game.description.trim()).not.toBe('');
    expect((game.controls ?? '').trim()).not.toBe('');
    expect(game.tags.length).toBeGreaterThan(0);
    for (const tag of game.tags) expect(tag.trim()).not.toBe('');
    expect(game.accent).toMatch(/^#[0-9a-f]{6}$/i);
    // Optional: the day the game was added, a real date the hub can compare with today.
    if (game.added !== undefined) expect(new Date(`${game.added}T00:00:00Z`).toISOString().slice(0, 10)).toBe(game.added);
  });

  it('points every thumbnail at a file under public/', () => {
    for (const game of games) {
      if (game.thumbnail) expect(existsSync(resolve(publicDir, game.thumbnail)), game.thumbnail).toBe(true);
    }
  });
});

describe('thumbnailUrl', () => {
  it('adds the version the build took from the file', () => {
    expect(thumbnailUrl('thumbs/snake.jpg', { 'thumbs/snake.jpg': '1a2b3c4d5e' })).toBe('thumbs/snake.jpg?v=1a2b3c4d5e');
  });

  it('keeps the plain path when the build has no version for it', () => {
    expect(thumbnailUrl('thumbs/snake.jpg', { 'thumbs/stack.jpg': '1a2b3c4d5e' })).toBe('thumbs/snake.jpg');
  });
});

describe('trophies', () => {
  it('have unique ids', () => {
    const ids = TROPHIES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('belong to a registered game or to the arcade', () => {
    for (const t of TROPHIES) {
      if (t.game !== 'arcade') expect(slugs, t.id).toContain(t.game);
    }
  });

  it('use their game\'s slug as the id prefix', () => {
    for (const t of TROPHIES) expect(t.id.startsWith(`${t.game}.`), t.id).toBe(true);
  });

  it('are collected from every game that declares some', async () => {
    const withTrophies = folders.filter((slug) => existsSync(resolve(gamesDir, slug, 'trophies.ts')));
    for (const slug of withTrophies) {
      const mod = (await import(`./${slug}/trophies`)) as { TROPHIES?: readonly unknown[] };
      if ((mod.TROPHIES?.length ?? 0) > 0) expect(TROPHIES.some((t) => t.game === slug), slug).toBe(true);
    }
    expect(TROPHIES.some((t) => t.game.startsWith('_'))).toBe(false);
  });

  it('set counter and target together or not at all', () => {
    for (const t of TROPHIES) expect(t.counter === undefined, t.id).toBe(t.target === undefined);
  });
});

describe('daily challenge tag', () => {
  /** Where a game builds its menu: a game that does not run on Phaser has no menu scene (games/drift). */
  const menuOf = (slug: string) => [resolve(gamesDir, slug, 'scenes', 'MenuScene.ts'), resolve(gamesDir, slug, 'main.ts')].find((file) => existsSync(file))!;

  it('is on exactly the games whose menu offers a daily mode', () => {
    const tagged = games.filter((g) => g.tags.includes('daily')).map((g) => g.slug).sort();
    const offering = games
      .filter((g) => readFileSync(menuOf(g.slug), 'utf8').match(/DAILY_MODES|DAILY_MODE_LABEL/))
      .map((g) => g.slug)
      .sort();
    expect(tagged).toEqual(offering);
  });
});

describe('2-player tag', () => {
  const menuOf = (slug: string) => [resolve(gamesDir, slug, 'scenes', 'MenuScene.ts'), resolve(gamesDir, slug, 'main.ts')].find((file) => existsSync(file))!;

  it('is on every game whose menu offers TURNS', () => {
    const offering = games
      .filter((g) => /\bturns:\s*true\b/.test(readFileSync(menuOf(g.slug), 'utf8')))
      .map((g) => g.slug);
    expect(offering).toEqual(expect.arrayContaining(['stack', 'pinball', 'echo']));
    for (const slug of offering) expect(games.find((g) => g.slug === slug)!.tags, slug).toContain('2-player');
  });
});

describe('README project layout', () => {
  it('lists every game folder', () => {
    const readme = readFileSync(resolve(gamesDir, '..', 'README.md'), 'utf8');
    // Freshly scaffolded games have no thumbnail yet and are not required in the README layout tree.
    const missing = games.filter((g) => g.thumbnail && !readme.includes(`── ${g.slug}/`)).map((g) => g.slug);
    expect(missing).toEqual([]);
  });
});

describe('README counts', () => {
  const readme = readFileSync(resolve(gamesDir, '..', 'README.md'), 'utf8');
  // As above, a game counts once it has its thumbnail.
  const listed = games.filter((g) => g.thumbnail);
  const daily = listed.filter((g) => g.tags.includes('daily')).length;
  const trophies = TROPHIES.filter((t) => t.game === 'arcade' || listed.some((g) => g.slug === t.game)).length;
  const words = (n: number) => {
    const small = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
    const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
    const text = n < 20 ? small[n] : [tens[Math.floor(n / 10)], small[n % 10]].filter(Boolean).join('-');
    return text[0].toUpperCase() + text.slice(1);
  };

  it.each([
    ['the badge', `badge/games-${listed.length}-`],
    ['the summary line', `<b>${listed.length} games</b> · <b>${daily}</b> with a daily challenge`],
    ['the two-player games in the summary line', `<b>${listed.filter((g) => g.tags.includes('2-player')).length}</b> with modes for two or more players`],
    ['the trophies in the summary line', `<b>${trophies}</b> trophies to earn`],
    ['the daily challenges row', `| ${words(daily)} games have a Daily mode`],
    ['the trophies row', `| ${trophies} trophies across the arcade`],
    ['the roadmap', `[${words(listed.length)} games](#games)`],
  ])('are right in %s', (_place, text) => {
    expect(readme).toContain(text);
  });

  it('says DAILY on the card of every game with a daily challenge, and on no other', () => {
    // A card's line of labels is the first <sub> after its heading.
    const labels = (g: (typeof games)[number]) => {
      const at = readme.indexOf(`>${g.title}</a></h3>`);
      return at < 0 ? '' : (/<sub>(.*?)<\/sub>/.exec(readme.slice(at))?.[1] ?? '');
    };
    const said = listed.filter((g) => labels(g).split(' · ').includes('DAILY')).map((g) => g.slug);
    expect(said).toEqual(listed.filter((g) => g.tags.includes('daily')).map((g) => g.slug));
  });
});
