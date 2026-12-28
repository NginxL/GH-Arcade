import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { formatNextSteps, parseArgs, scaffold, ScaffoldError } from './new-game.mjs';

const repoRoot = resolve(import.meta.dirname, '..');
let root;

const registryPath = () => join(root, 'games', 'registry.json');
const readRegistry = () => JSON.parse(readFileSync(registryPath(), 'utf8'));
/** Every file under a scaffolded game, as text. */
function gameFiles(slug) {
  const dir = join(root, 'games', slug);
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => ({ name: d.name, text: readFileSync(join(d.parentPath, d.name), 'utf8') }));
}

beforeEach(() => {
  // A throwaway project root holding a copy of the real template and a one-game registry.
  root = mkdtempSync(join(tmpdir(), 'gh-arcade-scaffold-'));
  mkdirSync(join(root, 'games'));
  cpSync(join(repoRoot, 'games', '_template'), join(root, 'games', '_template'), { recursive: true });
  writeFileSync(registryPath(), JSON.stringify([{ slug: 'existing', title: 'Existing' }], null, 2) + '\n');
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('scaffold', () => {
  it('rejects invalid slugs without writing anything', () => {
    const before = readFileSync(registryPath(), 'utf8');
    for (const slug of [undefined, '', 'Space', 'space_dodge', '-lead', 'trail-', 'a--b', '../up']) {
      expect(() => scaffold({ root, slug })).toThrow(ScaffoldError);
    }
    expect(readFileSync(registryPath(), 'utf8')).toBe(before);
    expect(readdirSync(join(root, 'games')).sort()).toEqual(['_template', 'registry.json']);
  });

  it('rejects a slug whose folder already exists', () => {
    mkdirSync(join(root, 'games', 'taken'));
    expect(() => scaffold({ root, slug: 'taken' })).toThrow(/already exists/);
    expect(readRegistry()).toHaveLength(1);
  });

  it('rejects a slug that is already in the registry', () => {
    expect(() => scaffold({ root, slug: 'existing' })).toThrow(ScaffoldError);
    expect(existsSync(join(root, 'games', 'existing'))).toBe(false);
  });

  it('rejects an empty or control-character title before writing', () => {
    expect(() => scaffold({ root, slug: 'blank', title: '   ' })).toThrow(ScaffoldError);
    expect(() => scaffold({ root, slug: 'ctrl', title: 'a\nb' })).toThrow(ScaffoldError);
    expect(existsSync(join(root, 'games', 'blank'))).toBe(false);
    expect(existsSync(join(root, 'games', 'ctrl'))).toBe(false);
  });

  it('starts the scene from the conventions every game follows', () => {
    scaffold({ root, slug: 'space-dodge' });
    const scene = gameFiles('space-dodge').find((f) => f.name === 'GameScene.ts')?.text ?? '';
    // Run state is reset in init(data), and real time goes through frameSeconds (see shared/frame.ts).
    expect(scene).toContain('init(');
    expect(scene).toContain('frameSeconds(deltaMs)');
    expect(scene).not.toContain('deltaMs / 1000');
  });

  it('derives the title from the slug', () => {
    expect(scaffold({ root, slug: 'space-dodge' })).toEqual({ slug: 'space-dodge', title: 'Space Dodge' });
  });

  it('leaves no placeholder behind and adds exactly one valid registry entry', () => {
    scaffold({ root, slug: 'space-dodge', title: 'Space Dodge' });
    const files = gameFiles('space-dodge');
    expect(files.length).toBeGreaterThan(3);
    for (const { name, text } of files) {
      expect(text, name).not.toContain('__SLUG__');
      expect(text, name).not.toContain('__TITLE__');
    }
    const registry = readRegistry();
    expect(registry).toHaveLength(2);
    expect(registry[1]).toMatchObject({ slug: 'space-dodge', title: 'Space Dodge' });
    expect(registry[1].tags.length).toBeGreaterThan(0);
  });

  it('escapes a hostile title for each kind of file', () => {
    const title = 'Cash $$ `Grab` ${x} <b> & "q" it\'s';
    scaffold({ root, slug: 'cash', title });
    const files = gameFiles('cash');
    // The page title is not in index.html any more: the build takes it from the registry and escapes it.
    const menu = files.find((f) => f.name === 'MenuScene.ts').text;
    expect(menu).toContain(`'Cash $$ \`Grab\` \${x} <b> & \\"q\\" it\\'s'`);
    expect(readRegistry()[1].title).toBe(title);
  });

  it('stamps the day the game was added', () => {
    scaffold({ root, slug: 'space-dodge' });
    expect(readRegistry()[1].added).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('mentions the README layout tree in the post-scaffold checklist', () => {
    const text = formatNextSteps('space-dodge');
    expect(text).toContain('README.md');
    expect(text).toContain('── space-dodge/');
  });

  it('passes games/registry.test.ts for a freshly scaffolded game', () => {
    const copyRoot = mkdtempSync(join(tmpdir(), 'gh-arcade-registry-'));
    try {
      for (const dir of ['games', 'shared']) {
        cpSync(join(repoRoot, dir), join(copyRoot, dir), { recursive: true });
      }
      for (const file of ['README.md', 'package.json', 'vitest.config.ts']) {
        cpSync(join(repoRoot, file), join(copyRoot, file));
      }
      if (existsSync(join(repoRoot, 'tsconfig.json'))) {
        cpSync(join(repoRoot, 'tsconfig.json'), join(copyRoot, 'tsconfig.json'));
      }
      const linkType = process.platform === 'win32' ? 'junction' : 'dir';
      symlinkSync(join(repoRoot, 'public'), join(copyRoot, 'public'), linkType);
      symlinkSync(join(repoRoot, 'node_modules'), join(copyRoot, 'node_modules'), linkType);

      scaffold({ root: copyRoot, slug: 'space-dodge', title: 'Space Dodge' });
      scaffold({ root: copyRoot, slug: 'daily-dodge', title: 'Daily Dodge', daily: true, tags: ['arcade'] });

      execFileSync(
        process.execPath,
        [join(repoRoot, 'node_modules', 'vitest', 'vitest.mjs'), 'run', 'games/registry.test.ts'],
        { cwd: copyRoot, stdio: 'pipe' },
      );
    } finally {
      rmSync(copyRoot, { recursive: true, force: true });
    }
  });
});

describe('scaffold options', () => {
  const sceneText = (slug, name) => gameFiles(slug).find((f) => f.name === name).text;

  it('leaves every trace of a Daily mode out of a game scaffolded without --daily', () => {
    scaffold({ root, slug: 'plain' });
    for (const { name, text } of gameFiles('plain')) {
      expect(text, name).not.toMatch(/[+-]daily/);
      // games/registry.test.ts reads these two words in the menu as "this game has a Daily mode".
      expect(text, name).not.toMatch(/DAILY_MODES|DAILY_MODE_LABEL|dailyOutcome|dailyHudLabel|this\.daily/);
    }
    expect(sceneText('plain', 'GameScene.ts')).toContain('init(_data: object = {}): void {\n');
    expect(readRegistry()[1].tags).toEqual(['new']);
  });

  it('writes the four Daily mode pieces with --daily', () => {
    scaffold({ root, slug: 'dated', daily: true });
    for (const { name, text } of gameFiles('dated')) expect(text, name).not.toMatch(/[+-]daily/);
    const menu = sceneText('dated', 'MenuScene.ts');
    const game = sceneText('dated', 'GameScene.ts');
    expect(menu).toContain("import { DAILY_MODES } from '../../../shared/rng';");
    expect(menu).toContain('      modes: DAILY_MODES,\n');
    expect(game).toContain('    this.daily = dailyRunFrom(data, GAME_ID);\n');
    expect(game).toContain("this.daily.rng('dots')");
    expect(game).toContain('...dailyOutcome(this.daily)');
    expect(game).toContain('dailyHudLabel(');
    // The plain variant of each replaced line is gone: one init, one endRun, one dot placement.
    expect(game.match(/^ {2}init\(/gm)).toHaveLength(1);
    expect(game.match(/endRun\(this/g)).toHaveLength(1);
    expect(game).not.toContain('Phaser.Math.Between');
    expect(readRegistry()[1].tags).toEqual(['new', 'daily']);
  });

  it('writes the given tags and description into the registry entry', () => {
    scaffold({ root, slug: 'carded', tags: [' arcade', 'reflex ', 'arcade'], description: '  Dodge "rocks" & $& win.  ', daily: true });
    expect(readRegistry()[1]).toMatchObject({ tags: ['arcade', 'reflex', 'daily'], description: 'Dodge "rocks" & $& win.' });
    scaffold({ root, slug: 'twice', tags: ['daily', 'arcade'], daily: true });
    expect(readRegistry()[2].tags).toEqual(['daily', 'arcade']);
  });

  it('rejects bad tags and descriptions before writing', () => {
    expect(() => scaffold({ root, slug: 'a', tags: [] })).toThrow(ScaffoldError);
    expect(() => scaffold({ root, slug: 'a', tags: ['arcade', ' '] })).toThrow(ScaffoldError);
    expect(() => scaffold({ root, slug: 'a', description: ' ' })).toThrow(ScaffoldError);
    expect(() => scaffold({ root, slug: 'a', description: 'a\nb' })).toThrow(ScaffoldError);
    // The tag without the mode would fail the registry test, so it is refused.
    expect(() => scaffold({ root, slug: 'a', tags: ['daily'] })).toThrow(/--daily/);
    expect(existsSync(join(root, 'games', 'a'))).toBe(false);
    expect(readRegistry()).toHaveLength(1);
  });
});

describe('parseArgs', () => {
  it('reads the slug and title alone', () => {
    expect(parseArgs(['space-dodge', 'Space Dodge'])).toEqual({ slug: 'space-dodge', title: 'Space Dodge', daily: false });
    expect(parseArgs([])).toEqual({ slug: undefined, title: undefined, daily: false });
  });

  it('reads flags in any position, with a space or an equals sign', () => {
    expect(parseArgs(['--daily', 'space-dodge', '--tags', 'arcade,reflex', 'Space Dodge', '--description=Dodge = win'])).toEqual({
      slug: 'space-dodge',
      title: 'Space Dodge',
      daily: true,
      tags: ['arcade', 'reflex'],
      description: 'Dodge = win',
    });
  });

  it('rejects unknown options, missing values and stray words', () => {
    expect(() => parseArgs(['a', '--dialy'])).toThrow(ScaffoldError);
    expect(() => parseArgs(['a', '--daily=yes'])).toThrow(ScaffoldError);
    expect(() => parseArgs(['a', '--tags'])).toThrow(/needs a value/);
    expect(() => parseArgs(['a', 'Space', 'Dodge'])).toThrow(/quotes/);
  });
});
