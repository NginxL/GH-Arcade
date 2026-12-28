#!/usr/bin/env node
// Usage: npm run new-game -- <slug> ["Display Title"] [--daily] [--tags a,b] [--description "..."]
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

const USAGE = [
  'Usage: npm run new-game -- <slug> ["Display Title"] [--daily] [--tags a,b] [--description "..."]',
  '  slug: lowercase letters, numbers and dashes, e.g. space-dodge',
  '  --daily: start with a Daily mode (the same run for everyone on a given date) and the daily tag',
  '  --tags: the hub card tags, separated by commas',
  '  --description: the hub card description',
].join('\n');

/** The registry tag of a game with a Daily mode (DAILY_TAG in shared/rng.ts). */
const DAILY_TAG = 'daily';

// eslint-disable-next-line no-control-regex -- rejecting control characters is the point
const hasControlChars = (s) => /[\u0000-\u001f\u007f]/.test(s);

/**
 * Template lines for one kind of game only. A line starting with "// +daily " is kept, without
 * the marker, in a game with a Daily mode and dropped otherwise; a line ending in "// -daily" is
 * the reverse. This keeps the Daily pieces beside the code they change, and the template itself
 * a game that compiles.
 */
function applyDailyMarkers(text, daily) {
  return text
    .replace(/^([ \t]*)\/\/ \+daily (.*)(\r?\n)/gm, (_m, indent, code, eol) => (daily ? indent + code + eol : ''))
    .replace(/^(.*?)[ \t]*\/\/ -daily(\r?\n)/gm, (_m, code, eol) => (daily ? '' : code + eol));
}

/**
 * Creates games/<slug> from games/_template under `root` and adds it to games/registry.json.
 * Everything is validated before the first write, so a rejected request changes nothing.
 * `daily` writes the four Daily mode pieces (CONTRIBUTING.md, "Daily mode") into the scenes and
 * adds the daily tag; `tags` and `description` fill the hub card in place of the placeholders.
 * Returns the slug and the resolved title.
 */
export function scaffold({ root, slug, title: titleArg, daily = false, tags: tagsArg, description: descriptionArg }) {
  if (!slug || !SLUG_PATTERN.test(slug)) {
    throw new ScaffoldError('The slug must be lowercase letters, numbers and dashes, e.g. space-dodge.');
  }

  const dest = join(root, 'games', slug);
  if (existsSync(dest)) throw new ScaffoldError(`games/${slug} already exists.`);

  const title = (titleArg ?? slug.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ')).trim();
  if (!title || hasControlChars(title)) {
    throw new ScaffoldError('The title must not be empty or contain control characters.');
  }

  const description = (descriptionArg ?? 'A brand new game. Describe it here.').trim();
  if (!description || hasControlChars(description)) {
    throw new ScaffoldError('The description must not be empty or contain control characters.');
  }

  const tags = [...new Set((tagsArg ?? ['new']).map((t) => t.trim()))];
  if (tags.length === 0 || tags.some((t) => !t || hasControlChars(t))) {
    throw new ScaffoldError('Give at least one tag, and no empty ones, e.g. --tags arcade,reflex.');
  }
  // A test (games/registry.test.ts) fails when the daily tag and the menu disagree, so they are set together.
  if (tags.includes(DAILY_TAG) && !daily) {
    throw new ScaffoldError(`The "${DAILY_TAG}" tag is for games with a Daily mode: pass --daily to add both.`);
  }
  if (daily && !tags.includes(DAILY_TAG)) tags.push(DAILY_TAG);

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
      const text = applyDailyMarkers(readFileSync(path, 'utf8'), daily)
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
    description,
    tags,
    accent: '#ff2e97',
    controls: 'Arrows / touch',
    // The hub marks the game as new for a while after this day.
    added: new Date().toISOString().slice(0, 10),
  });
  writeFileSync(registryPath, JSON.stringify(registry, null, 2) + '\n');
  return { slug, title };
}

/**
 * Splits the command line into scaffold() options. Flags may come before or after the slug and
 * title, and take their value as the next argument or after "=".
 */
export function parseArgs(argv) {
  const options = { daily: false };
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    const eq = arg.indexOf('=');
    const name = eq < 0 ? arg : arg.slice(0, eq);
    if (name === '--daily' && eq < 0) {
      options.daily = true;
      continue;
    }
    if (name !== '--tags' && name !== '--description') throw new ScaffoldError(`Unknown option ${arg}.`);
    const value = eq < 0 ? argv[++i] : arg.slice(eq + 1);
    if (value === undefined) throw new ScaffoldError(`${name} needs a value.`);
    if (name === '--tags') options.tags = value.split(',');
    else options.description = value;
  }
  if (positional.length > 2) throw new ScaffoldError(`Unexpected argument "${positional[2]}". Put a title of several words in quotes.`);
  [options.slug, options.title] = positional;
  return options;
}

function main() {
  let slug;
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
    if (!options.slug) throw new ScaffoldError(USAGE);
    ({ slug } = scaffold({ root: resolve(import.meta.dirname, '..'), ...options }));
  } catch (err) {
    if (!(err instanceof ScaffoldError)) throw err;
    console.error(err.message === USAGE ? USAGE : `${err.message}\n\n${USAGE}`);
    process.exit(1);
  }

  console.log(`Created games/${slug} and added it to games/registry.json.`);
  console.log(`Run "npm run dev" and open games/${slug}/ under the URL it prints.`);
  console.log(formatNextSteps(slug, options));
}

/** Formats the post-scaffold checklist printed by the CLI. */
export function formatNextSteps(slug, options = {}) {
  // The hub card fields that were not given on the command line.
  const card = [!options.description && 'description', !options.tags && 'tags', 'accent color', 'controls hint'].filter(Boolean);
  return [
    '',
    'Still to do by hand:',
    `  - games/registry.json: write the ${card.join(', ').replace(/, ([^,]*)$/, ' and $1')} for the hub card`,
    `  - public/thumbs/${slug}.jpg: add a 16:9 screenshot and set "thumbnail" in the registry entry (optional)`,
    `  - README.md, once you set "thumbnail": add ── ${slug}/ to the project layout tree, a game card, and rows to the controls and scoring tables`,
    '  - README.md, too: raise the counts of games, daily games and trophies (the tests compare them)',
    `  - games/${slug}/trophies.ts: add trophies for the game (optional)`,
    '  - Keep the scene keys Menu, Game and GameOver (SCENE in shared/scenes.ts); pause and game over rely on them',
    ...(options.daily
      ? ["  - Daily mode: take every random number that shapes a run from this.daily.rng('<part>'), as the dots do (CONTRIBUTING.md, \"Daily mode\")"]
      : []),
  ].join('\n');
}

// Run the CLI only when this file is executed directly, so tests can import scaffold() without side effects.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
