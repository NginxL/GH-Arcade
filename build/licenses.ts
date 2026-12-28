import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

/**
 * The licenses of everything the site ships that was made by others, as one text file at
 * LICENSES_FILE. Minifying drops the notices from the code, and the licenses ask for them to go
 * with every copy. The packages are read from what the build really bundled, so a new dependency is
 * covered without anyone thinking of it, and the build fails if one has no license text.
 */
export const LICENSES_FILE = 'licenses.txt';

export interface Notice {
  name: string;
  /** What to know besides the text: the version, and where the source is. */
  about: string;
  text: string;
}

/** The folder of the package or vendored library a bundled module came from, or null for the arcade's own code. */
export function packageDir(moduleId: string): string | null {
  const id = moduleId.replaceAll('\\', '/').split('?')[0];
  return /^.*\/node_modules\/(?:@[^/]+\/)?[^/]+(?=\/)/.exec(id)?.[0] ?? /^.*\/vendor\/[^/]+(?=\/)/.exec(id)?.[0] ?? null;
}

/** The notice of the package in `dir`. Throws if it has no license text. */
export function packageNotice(dir: string): Notice {
  const file = readdirSync(dir).find((name) => /^licen[cs]e(\.(md|txt))?$/i.test(name));
  if (!file) throw new Error(`${dir} is part of the site, but has no license file to publish with it`);
  const manifest = resolve(dir, 'package.json');
  const pkg = existsSync(manifest) ? (JSON.parse(readFileSync(manifest, 'utf8')) as { name: string; version: string; license?: string; repository?: string | { url: string } }) : null;
  const repository = typeof pkg?.repository === 'string' ? pkg.repository : pkg?.repository?.url;
  const source = repository?.replace(/^git\+/, '').replace(/\/\/[^/@]+@/, '//').replace(/\.git$/, '');
  return {
    name: pkg?.name ?? dir.split('/').at(-1)!,
    about: pkg ? `Version ${pkg.version}, ${pkg.license ?? 'license below'}. Source: ${[source, `https://www.npmjs.com/package/${pkg.name}/v/${pkg.version}`].filter(Boolean).join(' and ')}` : '',
    text: readFileSync(resolve(dir, file), 'utf8').trim(),
  };
}

/** The fonts in shared/fonts/, each with its OFL-<font>.txt. Throws for a font without one. */
export function fontNotices(dir: string): Notice[] {
  const files = readdirSync(dir);
  const licenses = files.filter((name) => /^OFL-.+\.txt$/.test(name)).map((name) => name.slice(4, -4));
  const orphan = files.find((name) => name.endsWith('.woff2') && !licenses.some((font) => name.startsWith(font)));
  if (orphan) throw new Error(`${orphan} has no OFL-<font>.txt beside it`);
  return licenses.map((font) => ({ name: `Font: ${font}`, about: 'SIL Open Font License 1.1', text: readFileSync(resolve(dir, `OFL-${font}.txt`), 'utf8').trim() }));
}

export function licensesText(notices: Notice[]): string {
  const rule = '='.repeat(80);
  const intro = 'GH Arcade is built with the work below. Each part is under its own license.\nThe arcade itself is under the MIT License: https://github.com/TMHSDigital/GH-Arcade/blob/main/LICENSE';
  return `${[intro, ...notices.map(({ name, about, text }) => `${rule}\n${name}\n${about ? `${about}\n` : ''}${rule}\n\n${text}`)].join('\n\n')}\n`;
}

/** Writes LICENSES_FILE with the build. */
export function licenses(root: string): Plugin {
  return {
    name: 'licenses',
    apply: 'build',
    generateBundle(_options, bundle) {
      const modules = Object.values(bundle).flatMap((out) => (out.type === 'chunk' ? Object.keys(out.modules) : []));
      const dirs = new Set(modules.map(packageDir).filter((dir) => dir !== null));
      // The service worker is bundled after the pages, from Workbox's own files.
      for (const name of ['core', 'precaching', 'routing', 'strategies']) dirs.add(resolve(root, `node_modules/workbox-${name}`).replaceAll('\\', '/'));
      const packages = [...dirs].map(packageNotice).sort((a, b) => a.name.localeCompare(b.name));
      this.emitFile({ type: 'asset', fileName: LICENSES_FILE, source: licensesText([...packages, ...fontNotices(resolve(root, 'shared/fonts'))]) });
    },
  };
}
