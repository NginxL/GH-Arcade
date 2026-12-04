#!/usr/bin/env node
// Usage: npm run new-game <slug> ["Display Title"]
// Copies games/_template to games/<slug> and registers it on the hub.
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** A problem with the request (bad slug, existing game), as opposed to an unexpected failure. */
export class ScaffoldError extends Error {}

// The title is free text, so escape it for each kind of file it is written into.
const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Escapes for the inside of a single-quoted TypeScript string literal. */
const escapeTsString = (s) => JSON.stringify(s).slice(1, -1).replace(/'/g, "\\'");

/**
 * Creates games/<slug> from games/_template under `root` and adds it to games/registry.json.
 * Everything is validated before the first write, so a rejected request changes nothing.
 * Returns the slug and the resolved title.
 */
export function scaffold({ root, slug, title: titleArg }) {
  if (!slug || !SLUG_PATTERN.test(slug)) {
    throw new ScaffoldError('The slug must be lowercase letters, numbers and dashes, e.g. space-dodge.');
  }

  const dest = join(root, 'games', slug);
  if (existsSync(dest)) throw new ScaffoldError(`games/${slug} already exists.`);

  const title = (titleArg ?? slug.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ')).trim();
  // eslint-disable-next-line no-control-regex -- rejecting control characters is the point
  if (!title || /[\u0000-\u001f\u007f]/.test(title)) {
    throw new ScaffoldError('The title must not be empty or contain control characters.');
  }

  // Read the registry before writing anything, so a broken registry.json cannot leave a half-made game behind.
  const registryPath = join(root, 'games', 'registry.json');
  const registry = JSON.parse(readFileSync(registryPath, 'utf8'));
  if (registry.some((g) => g.slug === slug)) {
    throw new ScaffoldError(`games/registry.json already has a game with the slug "${slug}".`);
  }

  try {
    cpSync(join(root, 'games', '_template'), dest, { recursive: true });
    for (const file of readdirSync(dest, { recursive: true })) {
      const path = join(dest, String(file));
      if (!/\.(ts|html|json|css)$/.test(path)) continue;
      const safeTitle = path.endsWith('.html') ? escapeHtml(title) : escapeTsString(title);
      // Function replacers: a plain replacement string would interpret "$$", "$&" and friends in the title.
      const text = readFileSync(path, 'utf8')
        .replaceAll('__SLUG__', () => slug)
        .replaceAll('__TITLE__', () => safeTitle);
      writeFileSync(path, text);
    }
  } catch (err) {
    rmSync(dest, { recursive: true, force: true });
    throw err;
  }

  registry.push({
    slug,
    title,
    description: 'A brand new game. Describe it here.',
    tags: ['new'],
    accent: '#ff2e97',
    controls: 'Arrows / touch',
    // The hub marks the game as new for a while after this day.
    added: new Date().toISOString().slice(0, 10),
  });
  writeFileSync(registryPath, JSON.stringify(registry, null, 2) + '\n');
  return { slug, title };
}

function main() {
  const [slugArg, titleArg] = process.argv.slice(2);
  if (!slugArg) {
    console.error('Usage: npm run new-game <slug> ["Display Title"]\n  slug: lowercase letters, numbers and dashes, e.g. space-dodge');
    process.exit(1);
  }
  let slug;
  try {
    ({ slug } = scaffold({ root: resolve(import.meta.dirname, '..'), slug: slugArg, title: titleArg }));
  } catch (err) {
    if (!(err instanceof ScaffoldError)) throw err;
    console.error(err.message);
    process.exit(1);
  }

  console.log(`Created games/${slug} and added it to games/registry.json.`);
  console.log(`Run "npm run dev" and open games/${slug}/ under the URL it prints.`);
  console.log(
    [
      '',
      'Still to do by hand:',
      '  - games/registry.json: write the description, tags, accent color and controls hint for the hub card',
      `  - public/thumbs/${slug}.jpg: add a 16:9 screenshot and set "thumbnail" in the registry entry (optional)`,
      `  - games/${slug}/trophies.ts: add trophies for the game (optional)`,
      '  - Keep the scene keys Menu, Game and GameOver (SCENE in shared/scenes.ts); pause and game over rely on them',
    ].join('\n'),
  );
}

// Run the CLI only when this file is executed directly, so tests can import scaffold() without side effects.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
