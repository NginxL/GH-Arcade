import { readdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GAME_MANIFESTS, gameModules, readManifest } from './game-manifests';

const TROPHIES = [{ id: 'demo.first', title: 'First', description: 'Do the thing' }];

describe('gameModules', () => {
  it('names each module by its game folder, in folder order, whatever the depth of the glob', () => {
    const found = { '../games/snake/trophies.ts': 's', '../../games/golf/trophies.ts': 'g', '../games/space-dodge/controls.ts': 'd' };
    expect(gameModules(found).map((m) => m.slug)).toEqual(['golf', 'snake', 'space-dodge']);
    expect(gameModules(found).map((m) => m.mod)).toEqual(['g', 's', 'd']);
  });

  it('skips folders starting with an underscore', () => {
    expect(gameModules({ '../games/_template/trophies.ts': 1, '../games/pong/trophies.ts': 2 })).toEqual([{ slug: 'pong', mod: 2 }]);
  });
});

describe('readManifest', () => {
  it('returns the exports with the slug', () => {
    const bestLabel = () => null;
    const mod = { TROPHIES, BEST_KEYS: ['demo:best'], SAVE_KEYS: { 'demo:best': 'lower', 'demo:board': 'device' }, bestLabel };
    expect(readManifest('demo', mod)).toEqual({ slug: 'demo', ...mod });
    expect(readManifest('bare', { TROPHIES: [] })).toEqual({ slug: 'bare', TROPHIES: [] });
  });

  it.each(['SAVE_KEY', 'bestLabels', 'BESTKEYS', 'default'])('refuses the unknown export %s, so a misspelt name is not silently ignored', (name) => {
    expect(() => readManifest('demo', { TROPHIES, [name]: {} })).toThrow(`games/demo/trophies.ts exports "${name}"`);
  });

  it('refuses a file without TROPHIES', () => {
    expect(() => readManifest('demo', { BEST_KEYS: [] })).toThrow('must export TROPHIES');
  });

  it.each([
    ['TROPHIES', { TROPHIES: [{ id: 'demo.first' }] }],
    ['TROPHIES', { TROPHIES: 'none' }],
    ['BEST_KEYS', { TROPHIES, BEST_KEYS: 'demo:best' }],
    ['BEST_KEYS', { TROPHIES, BEST_KEYS: [1] }],
    ['SAVE_KEYS', { TROPHIES, SAVE_KEYS: ['demo:best'] }],
    ['SAVE_KEYS', { TROPHIES, SAVE_KEYS: { 'demo:best': 'lowest' } }],
    ['bestLabel', { TROPHIES, bestLabel: 'Best round' }],
  ])('refuses a %s of the wrong shape', (name, mod) => {
    expect(() => readManifest('demo', mod)).toThrow(`games/demo/trophies.ts: ${name} must be`);
  });
});

describe('GAME_MANIFESTS', () => {
  const gamesDir = resolve(import.meta.dirname, '..', 'games');
  const folders = readdirSync(gamesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('_') && existsSync(resolve(gamesDir, d.name, 'trophies.ts')))
    .map((d) => d.name)
    .sort();

  it('holds one checked manifest for every game folder with a trophies.ts, and none for the template', () => {
    expect(GAME_MANIFESTS.map((m) => m.slug)).toEqual(folders);
    expect(folders.length).toBeGreaterThan(0);
  });

  it('carries the optional exports of the games that have them', () => {
    const golf = GAME_MANIFESTS.find((m) => m.slug === 'golf')!;
    expect(golf.bestLabel).toBeTypeOf('function');
    expect(Object.keys(golf.SAVE_KEYS ?? {})).toEqual(golf.BEST_KEYS);
  });
});
