import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveConfig, type UserConfig } from 'vite';
import type { ManifestOptions, VitePluginPWAAPI } from 'vite-plugin-pwa';
import registry from '../games/registry.json';
import { thumbnailUrl } from '../games/registry';
import { BASE } from './game-pages';
import { thumbnailVersions } from './thumbnails';

async function pwaApi(overrides: UserConfig = {}): Promise<VitePluginPWAAPI> {
  const { default: config } = await import('../vite.config');
  const resolved = await resolveConfig({ ...config, ...overrides, build: { ...config.build, ...overrides.build }, configFile: false }, 'build');
  return resolved.plugins.find((plugin) => plugin.name === 'vite-plugin-pwa')?.api as VitePluginPWAAPI;
}

async function manifest(): Promise<ManifestOptions> {
  const api = await pwaApi();
  const asset = api.generateBundle({})?.['manifest.webmanifest'];
  if (!asset || asset.type !== 'asset' || typeof asset.source !== 'string') {
    throw new Error('PWA plugin did not emit the web manifest');
  }
  return JSON.parse(asset.source) as ManifestOptions;
}

afterEach(() => {
  vi.doUnmock('../games/registry.json');
  vi.resetModules();
});

describe('PWA manifest shortcuts', () => {
  it('links the first four featured games under the Pages base path', async () => {
    const result = await manifest();
    expect(result.shortcuts).toHaveLength(4);
    for (const [index, shortcut] of result.shortcuts!.entries()) {
      const game = registry[index]!;
      expect(shortcut).toEqual({
        name: game.title,
        description: game.description,
        url: `${BASE}games/${game.slug}/`,
        icons: [{ src: 'pwa-192.png', sizes: '192x192', type: 'image/png' }],
      });
    }
  });

  it('follows a changed registry order and handles fewer than four games', async () => {
    vi.resetModules();
    vi.doMock('../games/registry.json', () => ({
      default: [
        { slug: 'second', title: 'Second game', description: 'Now featured first' },
        { slug: 'first', title: 'First game', description: 'Now featured second' },
      ],
    }));
    expect((await manifest()).shortcuts).toMatchObject([
      { name: 'Second game', description: 'Now featured first', url: `${BASE}games/second/` },
      { name: 'First game', description: 'Now featured second', url: `${BASE}games/first/` },
    ]);
  });
});

describe('service worker', () => {
  /** Builds the worker into an empty folder holding `files`, and returns its source. */
  async function worker(files: Record<string, string> = {}): Promise<string> {
    const outDir = mkdtempSync(join(tmpdir(), 'gh-arcade-sw-'));
    try {
      for (const [name, text] of Object.entries(files)) writeFileSync(join(outDir, name), text);
      await (await pwaApi({ logLevel: 'silent', build: { outDir, emptyOutDir: false } })).generateSW();
      return readFileSync(join(outDir, 'sw.js'), 'utf8');
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  }
  const listed = (sw: string) => JSON.parse(/\[\{"integrity".*?\}\]/.exec(sw)![0]) as { url: string; revision: string | null; integrity?: string }[];
  const integrity = (bytes: string | Buffer) => `sha256-${createHash('sha256').update(bytes).digest('base64')}`;

  // Without these a new version waits until every arcade tab is closed and the update notices never show.
  it('takes over as soon as a new version is installed', async () => {
    const sw = await worker();
    expect(sw).toContain('self.skipWaiting()');
    expect(sw).not.toContain('SKIP_WAITING');
    expect(sw).toContain('self.clients.claim()');
  }, 60_000);

  // A precache entry with a revision is fetched past the HTTP cache, so a first visit would download
  // every thumbnail in view twice: once for the hub's cards and again for the installing worker.
  it('precaches each card thumbnail at the versioned address the hub loads, with no revision', async () => {
    const files = listed(await worker());
    const publicDir = join(import.meta.dirname, '..', 'public');
    const versions = thumbnailVersions(registry, publicDir);
    const thumbnails = registry.flatMap((game) => ('thumbnail' in game && game.thumbnail ? [game.thumbnail] : []));
    expect(thumbnails.length).toBeGreaterThan(0);
    for (const thumbnail of thumbnails) {
      expect(files).toContainEqual({ url: thumbnailUrl(thumbnail, versions), revision: null, integrity: integrity(readFileSync(join(publicDir, thumbnail))) });
    }
  }, 60_000);

  it('lists every built file with the hash the worker checks its saved copy against', async () => {
    const files = listed(await worker({ 'index.html': '<p>hub</p>' }));
    expect(files.find((file) => file.url === 'index.html')?.integrity).toBe(integrity('<p>hub</p>'));
    expect(files.filter((file) => !file.integrity).map((file) => file.url)).toEqual(['manifest.webmanifest']);
  }, 60_000);
});
