import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { expect, it } from 'vitest';

/** Every module and package main.ts pulls in, followed through relative imports. Type-only imports are left out, as the build drops them. */
function imports(entry: string): Set<string> {
  const seen = new Set<string>();
  const visit = (file: string): void => {
    if (seen.has(file)) return;
    seen.add(file);
    if (!file.endsWith('.ts')) return;
    const source = readFileSync(file, 'utf8');
    for (const [, from] of source.matchAll(/^(?:import|export)\s(?!type\b)(?:[^;]*?\sfrom\s)?'([^']+)'/gm)) {
      if (!from.startsWith('.')) seen.add(from);
      else {
        const path = resolve(dirname(file), from);
        visit(existsSync(`${path}.ts`) ? `${path}.ts` : path);
      }
    }
  };
  visit(resolve(import.meta.dirname, entry));
  return seen;
}

it('shares the arcade shell without loading Phaser', () => {
  const used = imports('main.ts');
  expect(used).toContain('three');
  for (const shared of ['boot', 'chrome', 'run-record', 'rng', 'share-run']) expect(used, shared).toContain(resolve(import.meta.dirname, `../../shared/${shared}.ts`));
  expect(used).not.toContain('phaser');
});
