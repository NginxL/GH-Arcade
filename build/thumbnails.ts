import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Card thumbnails keep their plain names in public/ (the README and each game's link preview point at
 * them), so the hub asks for them with a version taken from their bytes: thumbs/snake.jpg?v=1a2b3c4d5e.
 * The service worker precaches that same address. An address that changes with the picture needs no
 * revision of its own, so Workbox installs it through the browser's HTTP cache and a first visit
 * downloads each thumbnail once, not once for the page and again for the worker.
 */

/** A version for every registered thumbnail that exists under publicDir, keyed by its path there. */
export function thumbnailVersions(games: { thumbnail?: string }[], publicDir: string): Record<string, string> {
  const versions: Record<string, string> = {};
  for (const { thumbnail } of games) {
    if (!thumbnail) continue;
    const file = resolve(publicDir, thumbnail);
    if (existsSync(file)) versions[thumbnail] = createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 10);
  }
  return versions;
}

/** The integrity value of a built file, as `integrity` attributes and the service worker's file list write it. */
export function fileIntegrity(file: string): string {
  return `sha256-${createHash('sha256').update(readFileSync(file)).digest('base64')}`;
}
