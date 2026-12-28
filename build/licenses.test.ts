import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { fontNotices, licensesText, LICENSES_FILE, packageDir, packageNotice } from './licenses.ts';

const root = resolve(import.meta.dirname, '..');

it('finds the package a bundled module came from', () => {
  expect(packageDir('E:\\arcade\\node_modules\\three\\build\\three.core.js')).toBe('E:/arcade/node_modules/three');
  expect(packageDir('/arcade/node_modules/@scope/lib/index.js?v=1')).toBe('/arcade/node_modules/@scope/lib');
  expect(packageDir('/arcade/node_modules/a/node_modules/b/index.js')).toBe('/arcade/node_modules/a/node_modules/b');
  expect(packageDir('/arcade/vendor/controller-plus/sdk.js')).toBe('/arcade/vendor/controller-plus');
  expect(packageDir('/arcade/games/drift/main.ts')).toBeNull();
  expect(packageDir('\0virtual:helper')).toBeNull();
});

it('publishes the license of every library, with the way to the source', () => {
  const { dependencies } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { dependencies: Record<string, string> };
  const text = licensesText([...Object.keys(dependencies), 'workbox-build'].map((name) => packageNotice(`${root}/node_modules/${name}`)));
  for (const words of ['Mozilla Public License', 'github.com/NateTheGreatt/bitECS', 'three.js authors', 'Phaser', 'Permission is hereby granted', 'Google']) expect(text).toContain(words);
});

it('publishes the license of both fonts', () => {
  const text = licensesText(fontNotices(join(root, 'shared/fonts')));
  expect(text).toContain('The Press Start 2P Project Authors');
  expect(text).toContain('The Space Grotesk Project Authors');
});

it('refuses a library or a font without a license text', () => {
  const dir = mkdtempSync(join(tmpdir(), 'licenses-'));
  try {
    mkdirSync(join(dir, 'fonts'));
    writeFileSync(join(dir, 'fonts/new-font.woff2'), '');
    expect(() => packageNotice(dir)).toThrow('no license file');
    expect(() => fontNotices(join(dir, 'fonts'))).toThrow('new-font.woff2');
  } finally {
    rmSync(dir, { recursive: true });
  }
});

it('is linked from the hub', () => {
  expect(readFileSync(join(root, 'index.html'), 'utf8')).toContain(`href="./${LICENSES_FILE}"`);
});
