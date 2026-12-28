import type { SaveKeyMerge } from './backup';
import type { TrophyDef } from './trophy-types';

/**
 * What each game tells the arcade about itself, read from the exports of its games/<slug>/trophies.ts.
 * This is the one place that collects those files: it skips folders starting with "_" (the template),
 * works out the slug, and checks every export, so a misspelt name (SAVE_KEY, bestLabels) stops the
 * tests instead of being quietly ignored. No Phaser here.
 */
export interface GameManifest {
  /** The game's folder name. */
  slug: string;
  /** The game's trophies. */
  TROPHIES: readonly TrophyDef[];
  /** Storage keys of bests the game keeps for itself, cleared by "reset best scores". */
  BEST_KEYS?: readonly string[];
  /** Storage keys the game saves for itself, and how two copies combine when backups merge. */
  SAVE_KEYS?: Readonly<Record<string, SaveKeyMerge>>;
  /**
   * Storage key of the unfinished board the game offers on CONTINUE, so its hub card can say one is
   * waiting. What is saved there has a `day`: 0, or for a daily its date as a number (dayNumber in shared/rng.ts).
   */
  UNFINISHED_KEY?: string;
  /** The game's own wording of its arcade best for the hub card; null hides it. */
  bestLabel?: (highScore: number) => string | null;
}

/** One per-game file found by a glob. */
export interface GameModule<T> {
  slug: string;
  mod: T;
}

/**
 * The modules found by an `import.meta.glob` over one file per game folder (trophies.ts, controls.ts),
 * by game, in folder order, without the folders starting with "_". Every per-game file is collected
 * through this, so the rules match.
 */
export function gameModules<T>(found: Record<string, T>): GameModule<T>[] {
  return Object.entries(found)
    .map(([path, mod]) => ({ path, slug: path.split('/').at(-2) ?? '', mod }))
    .filter(({ slug }) => slug !== '' && !slug.startsWith('_'))
    .sort((a, b) => a.path.localeCompare(b.path))
    .map(({ slug, mod }) => ({ slug, mod }));
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** What each export of a trophies.ts must be. A name that is not listed here is refused. */
const EXPORTS: Record<Exclude<keyof GameManifest, 'slug'>, { check: (value: unknown) => boolean; expected: string }> = {
  TROPHIES: {
    check: (value) => Array.isArray(value) && value.every((t) => isObject(t) && typeof t.id === 'string' && typeof t.title === 'string'),
    expected: 'a list of trophies',
  },
  BEST_KEYS: {
    check: (value) => Array.isArray(value) && value.every((key) => typeof key === 'string'),
    expected: 'a list of storage keys',
  },
  SAVE_KEYS: {
    check: (value) => isObject(value) && Object.values(value).every((merge) => merge === 'lower' || merge === 'higher' || merge === 'device'),
    expected: "storage keys mapped to 'lower', 'higher' or 'device'",
  },
  UNFINISHED_KEY: { check: (value) => typeof value === 'string', expected: 'a storage key' },
  bestLabel: { check: (value) => typeof value === 'function', expected: 'a function' },
};

/** Checks the exports of one game's trophies.ts and returns them as its manifest. Throws on anything unexpected. */
export function readManifest(slug: string, mod: Record<string, unknown>): GameManifest {
  const where = `games/${slug}/trophies.ts`;
  for (const [name, value] of Object.entries(mod)) {
    if (!Object.hasOwn(EXPORTS, name)) throw new Error(`${where} exports "${name}", which the arcade does not read. Expected one of: ${Object.keys(EXPORTS).join(', ')}.`);
    const { check, expected } = EXPORTS[name as keyof typeof EXPORTS];
    if (!check(value)) throw new Error(`${where}: ${name} must be ${expected}.`);
  }
  if (!Object.hasOwn(mod, 'TROPHIES')) throw new Error(`${where} must export TROPHIES.`);
  return { slug, ...mod } as GameManifest;
}

/** Every game's manifest, in the order of the game folders. */
export const GAME_MANIFESTS: readonly GameManifest[] = gameModules(import.meta.glob<Record<string, unknown>>('../games/*/trophies.ts', { eager: true })).map(
  ({ slug, mod }) => readManifest(slug, mod),
);
