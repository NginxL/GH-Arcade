/**
 * Opens the built hub and every game in a real, headless Chrome and starts each game, so a page that
 * crashes, hangs on LOADING or breaks its own security policy fails before it is published. The unit
 * tests run without a browser and cannot see any of that.
 *
 *   npm run build && npm run boot-check            every game in games/registry.json, and the hub
 *   npm run boot-check -- stack drift              only these
 *
 * It uses the Chrome installed on the machine (GitHub's runners have one); set BOOT_BROWSER to the
 * path of another Chromium-based browser if there is none.
 */
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { chromium } from 'playwright-core';

const root = resolve(import.meta.dirname, '..');
const dist = join(root, 'dist');
const BASE = '/GH-Arcade/';
/** Pages open at the same time. Without a graphics card each one keeps a processor core busy. */
const PAGES_AT_ONCE = 3;
const LOAD_TIMEOUT_MS = 20_000;
/** Time for a menu to react to the start key, and then for the game to run for a bit. */
const MENU_MS = 1200;
const PLAY_MS = 2000;

const TYPES = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

/** Serves dist/ under the site's base path, on any free port. */
function serve() {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = resolve(dist, path.slice(BASE.length) + (path.endsWith('/') ? 'index.html' : ''));
    const found = path.startsWith(BASE) && file.startsWith(dist + sep) && statSync(file, { throwIfNoEntry: false })?.isFile();
    res.writeHead(found ? 200 : 404, { 'content-type': (found && TYPES[extname(file)]) || 'text/plain' });
    if (found) createReadStream(file).pipe(res);
    else res.end('Not found');
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)));
}

/** Opens one page and returns what went wrong with it, as short lines. */
async function check(browser, origin, path) {
  const problems = [];
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 960, height: 640 } });
  const page = await context.newPage();
  page.on('pageerror', (error) => problems.push(`error: ${error.message}`));
  // Covers a refused script or style (Content-Security-Policy) and a file that is missing.
  page.on('console', (message) => message.type() === 'error' && problems.push(`console: ${message.text()}`));
  try {
    await page.goto(`${origin}${BASE}${path}`, { timeout: LOAD_TIMEOUT_MS });
    if (path) {
      // The game takes the placeholder away with its first frame, and marks it when it could not start.
      await page.waitForSelector('.game-loading', { state: 'detached', timeout: LOAD_TIMEOUT_MS });
      // Twice, for the games with a second menu before the play itself (Crates' levels, Mines' sizes).
      for (const wait of [MENU_MS, PLAY_MS]) {
        await page.keyboard.press('Enter');
        await page.waitForTimeout(wait);
      }
    } else {
      await page.waitForSelector('#game-grid .card', { timeout: LOAD_TIMEOUT_MS });
    }
  } catch (error) {
    problems.push(String(error.message).split('\n')[0]);
  }
  await context.close();
  return problems;
}

const asked = process.argv.slice(2);
const slugs = JSON.parse(readFileSync(join(root, 'games/registry.json'), 'utf8')).map((game) => game.slug);
const unknown = asked.filter((slug) => !slugs.includes(slug));
if (unknown.length > 0) throw new Error(`Not in games/registry.json: ${unknown.join(', ')}`);
const paths = asked.length > 0 ? asked.map((slug) => `games/${slug}/`) : ['', ...slugs.map((slug) => `games/${slug}/`)];

const server = await serve();
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({
  headless: true,
  ...(process.env.BOOT_BROWSER ? { executablePath: process.env.BOOT_BROWSER } : { channel: 'chrome' }),
  // Drift Rig needs WebGL; this draws it in software where there is no graphics card.
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'],
});

let failed = 0;
const queue = [...paths];
await Promise.all(
  Array.from({ length: PAGES_AT_ONCE }, async () => {
    for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
      const problems = await check(browser, origin, path);
      if (problems.length > 0) failed++;
      console.log(`${problems.length > 0 ? 'FAIL' : 'ok  '} ${path || 'hub'}`);
      for (const problem of new Set(problems)) console.log(`       ${problem}`);
    }
  }),
);
await browser.close();
server.close();
console.log(failed > 0 ? `${failed} of ${paths.length} pages failed` : `All ${paths.length} pages start`);
process.exitCode = failed > 0 ? 1 : 0;
