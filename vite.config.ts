import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { BASE, gamePages } from './build/game-pages.ts';
import { licenses } from './build/licenses.ts';
import { PHONE_PAGE, phonePage } from './build/phone-page.ts';
import { fileIntegrity, thumbnailVersions } from './build/thumbnails.ts';
import { thumbnailUrl } from './games/registry.ts';
import registry from './games/registry.json' with { type: 'json' };
import { PHONE_HOST } from './shared/phone-host.ts';

const root = import.meta.dirname;
const thumbnails = thumbnailVersions(registry, resolve(root, 'public'));

/** Where the build is written, known once Vite has read its options. */
let outDir = '';

// Every games/<slug>/index.html becomes its own page. Folders starting with "_" (e.g. _template) are skipped.
function discoverGames(): Record<string, string> {
  const gamesDir = resolve(root, 'games');
  const entries: Record<string, string> = {};
  for (const dirent of readdirSync(gamesDir, { withFileTypes: true })) {
    if (!dirent.isDirectory() || dirent.name.startsWith('_')) continue;
    const html = resolve(gamesDir, dirent.name, 'index.html');
    if (existsSync(html)) entries[dirent.name] = html;
  }
  return entries;
}

export default defineConfig({
  // The site lives under a base path, set once in build/game-pages.ts beside its full address.
  base: BASE,
  // Read by the hub (src/hub/main.ts) to load each card thumbnail from its versioned address.
  define: { __THUMBNAIL_VERSIONS__: JSON.stringify(thumbnails) },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1600, // Phaser alone is ~1.5 MB minified; it is cached across games
    rollupOptions: {
      input: {
        hub: resolve(root, 'index.html'),
        // GitHub Pages serves dist/404.html for any missing address on the site.
        notFound: resolve(root, '404.html'),
        ...discoverGames(),
      },
      output: {
        manualChunks: (id) => ['phaser', 'three'].find((engine) => id.includes(`node_modules/${engine}/`)),
      },
    },
  },
  plugins: [
    { name: 'out-dir', configResolved: (config) => void (outDir = resolve(config.root, config.build.outDir)) },
    // Shared head tags, title, back link and loader for every game page.
    gamePages(registry),
    // licenses.txt: the licenses of the libraries and fonts the site ships.
    licenses(root),
    // The page a friend's phone is paired through, if the site offers that (shared/phone-host.ts).
    phonePage(PHONE_HOST),
    // Installable app with offline play: the service worker precaches the hub, every game and the shared
    // Phaser chunk, so once the arcade has loaded online it works with no connection at all.
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false, // registered from shared/pwa.ts on every page
      // Every built file (icons included) is picked up by globPatterns below, so nothing is listed twice.
      includeManifestIcons: false,
      manifest: {
        name: 'GH Arcade',
        short_name: 'GH Arcade',
        description: 'A neon arcade of free browser games. Plays offline once installed.',
        id: BASE,
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        orientation: 'any',
        background_color: '#05050d',
        theme_color: '#05050d',
        categories: ['games', 'entertainment'],
        shortcuts: registry.slice(0, 4).map((game) => ({
          name: game.title,
          description: game.description,
          url: `${BASE}games/${game.slug}/`,
          icons: [{ src: 'pwa-192.png', sizes: '192x192', type: 'image/png' }],
        })),
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      // The worker is src/sw/sw.ts; the list of files to save is put into it here.
      strategies: 'injectManifest',
      srcDir: 'src/sw',
      filename: 'sw.ts',
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,woff2}'],
        // Only link previews fetch the share image, so it does not need to work offline. The card
        // thumbnails are listed below by the versioned address the hub loads them from. Pairing a phone needs the network anyway.
        globIgnores: ['social.jpg', PHONE_PAGE, ...Object.keys(thumbnails)],
        // The worker checks every file against these, both when it saves one and when it uses it.
        manifestTransforms: [
          (files) => ({ manifest: files.map((file) => ({ ...file, integrity: fileIntegrity(resolve(outDir, file.url)) })), warnings: [] }),
        ],
        // No revision: the version is in the address, so the worker installs each thumbnail through the
        // HTTP cache and reuses what the hub has just downloaded (build/thumbnails.ts).
        additionalManifestEntries: Object.keys(thumbnails).map((path) => ({
          url: thumbnailUrl(path, thumbnails),
          revision: null,
          integrity: fileIntegrity(resolve(root, 'public', path)),
        })),
        // Raised from Workbox's 2 MB default so the ~1.5 MB shared Phaser chunk keeps fitting as it grows.
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
});
