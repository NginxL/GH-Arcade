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

  it('are collected from every game that declares some', () => {
    const declaring = folders.filter((slug) => existsSync(resolve(gamesDir, slug, 'trophies.ts')));
    for (const slug of declaring) expect(TROPHIES.some((t) => t.game === slug), slug).toBe(true);
    expect(TROPHIES.some((t) => t.game.startsWith('_'))).toBe(false);
  });

  it('set counter and target together or not at all', () => {
    for (const t of TROPHIES) expect(t.counter === undefined, t.id).toBe(t.target === undefined);
  });
});

describe('daily challenge tag', () => {
  it('is on exactly the games whose menu offers a daily mode', () => {
    const tagged = games.filter((g) => g.tags.includes('daily')).map((g) => g.slug).sort();
    const offering = games
      .filter((g) => readFileSync(resolve(gamesDir, g.slug, 'scenes', 'MenuScene.ts'), 'utf8').match(/DAILY_MODES|DAILY_MODE_LABEL/))
      .map((g) => g.slug)
      .sort();
    expect(tagged).toEqual(offering);
  });
});

describe('README project layout', () => {
  it('lists every game folder', () => {
    const readme = readFileSync(resolve(gamesDir, '..', 'README.md'), 'utf8');
    const missing = games.filter((g) => !readme.includes(`── ${g.slug}/`)).map((g) => g.slug);
    expect(missing).toEqual([]);
  });
});
