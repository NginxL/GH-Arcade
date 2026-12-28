import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { ownControls, ownHelp } from './own-controls';
import { resetSettings, updateSettings } from './settings';

const CONTROLS = { hold: { keys: ['C', 'SHIFT'], buttons: [3, 4] }, drop: { keys: ['SPACE'] } };

beforeEach(() => resetSettings());

describe("a game's own controls", () => {
  it('stay as the game lists them until the player changes one', () => {
    expect(ownControls('stack', CONTROLS)).toEqual(CONTROLS);
  });

  it('take the chosen key or button in place of the defaults, in that game only', () => {
    updateSettings({ ownKeys: { stack: { hold: { code: 75, label: 'K' } } } });
    expect(ownControls('stack', CONTROLS)).toEqual({ ...CONTROLS, hold: { keys: [75], buttons: [3, 4] } });
    updateSettings({ ownButtons: { stack: { hold: { button: 11 } } } });
    expect(ownControls('stack', CONTROLS).hold).toEqual({ keys: [75], buttons: [11] });
    expect(ownControls('pinball', CONTROLS)).toEqual(CONTROLS);
  });

  it('are named in the help text by what works them now', () => {
    const own = ownHelp('stack', CONTROLS);
    expect([own.key('hold', 'C / Shift'), own.button('hold', 'Y')]).toEqual(['C / Shift', 'Y']);
    updateSettings({ ownKeys: { stack: { hold: { code: 75, label: 'K' } } }, ownButtons: { stack: { hold: { button: 11 } } } });
    expect([own.key('hold', 'C / Shift'), own.button('hold', 'Y')]).toEqual(['K', 'Right stick']);
  });

  it('reach every game that has some', () => {
    const games = resolve(import.meta.dirname, '../games');
    const sources = readdirSync(games, { recursive: true, encoding: 'utf8' }).map((file) => file.replaceAll('\\', '/')).filter((file) => /^[a-z][^.]*\.ts$/.test(file));
    const plain = sources.filter((file) => /new ArcadeControls(<\w+>)?\(this, EXTRA_CONTROLS/.test(readFileSync(resolve(games, file), 'utf8')));
    expect(plain).toEqual([]);
    for (const slug of sources.filter((file) => file.endsWith('/controls.ts')).map((file) => file.split('/')[0])) {
      expect(sources.some((file) => file.startsWith(`${slug}/`) && readFileSync(resolve(games, file), 'utf8').includes('ownControls(')), slug).toBe(true);
    }
  });
});
