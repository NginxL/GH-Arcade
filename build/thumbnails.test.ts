import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { thumbnailVersions } from './thumbnails';

let dir: string | undefined;

function publicDirWith(files: Record<string, string>): string {
  dir = mkdtempSync(join(tmpdir(), 'gh-arcade-thumbs-'));
  mkdirSync(join(dir, 'thumbs'));
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
  return dir;
}

afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

describe('thumbnailVersions', () => {
  it('gives each registered thumbnail a short version, keyed by its path', () => {
    const publicDir = publicDirWith({ 'thumbs/a.jpg': 'one', 'thumbs/b.jpg': 'two' });
    const versions = thumbnailVersions([{ thumbnail: 'thumbs/a.jpg' }, { thumbnail: 'thumbs/b.jpg' }], publicDir);
    expect(Object.keys(versions)).toEqual(['thumbs/a.jpg', 'thumbs/b.jpg']);
    for (const version of Object.values(versions)) expect(version).toMatch(/^[0-9a-f]{10}$/);
    expect(versions['thumbs/a.jpg']).not.toBe(versions['thumbs/b.jpg']);
  });

  it('changes the version when the picture changes, and only then', () => {
    const games = [{ thumbnail: 'thumbs/a.jpg' }];
    const publicDir = publicDirWith({ 'thumbs/a.jpg': 'one' });
    const before = thumbnailVersions(games, publicDir);
    expect(thumbnailVersions(games, publicDir)).toEqual(before);
    writeFileSync(join(publicDir, 'thumbs/a.jpg'), 'one, retaken');
    expect(thumbnailVersions(games, publicDir)['thumbs/a.jpg']).not.toBe(before['thumbs/a.jpg']);
  });

  it('skips games without a thumbnail and thumbnails that are not on disk', () => {
    const publicDir = publicDirWith({ 'thumbs/a.jpg': 'one' });
    const versions = thumbnailVersions([{}, { thumbnail: 'thumbs/missing.jpg' }, { thumbnail: 'thumbs/a.jpg' }], publicDir);
    expect(Object.keys(versions)).toEqual(['thumbs/a.jpg']);
  });
});
