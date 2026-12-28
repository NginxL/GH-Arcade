import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from './settings';
import { freshModules, installMemoryStorage, installWindow } from './test-utils';

afterEach(() => vi.unstubAllGlobals());

const KEY = 'gh-arcade:settings';
const TOUCH = { haptics: true, scale: 1, mirrored: false };

it('keeps every setting across a reload', async () => {
  installMemoryStorage();
  installWindow(false);
  let { settings } = await freshModules();
  const key = (label: string) => ({ code: label.charCodeAt(0), label });
  // No field at its default, so a setting that is dropped on load shows.
  const changed: Settings = {
    volume: 0.35,
    muted: true,
    reducedMotion: true,
    palette: 'colorblind',
    bindings: { left: key('J') },
    seatBindings: { 1: { up: key('T') }, 2: { alt: key('K') } },
    padBindings: { action: { button: 5 } },
    ownKeys: { stack: { hold: { code: 75, label: 'K' } } },
    ownButtons: { stack: { hold: { button: 11 } } },
    rumble: false,
    touch: { haptics: false, scale: 1.3, mirrored: true },
    gameSpeed: 0.7,
  };
  const before = settings.getSettings();
  for (const field of Object.keys(before) as (keyof Settings)[]) expect(changed[field], field).not.toEqual(before[field]);
  settings.updateSettings(changed);
  ({ settings } = await freshModules());
  expect(settings.getSettings()).toEqual(changed);
});

describe('defaults', () => {
  it('uses the defaults when nothing is stored', async () => {
    installMemoryStorage();
    installWindow(false);
    const { settings } = await freshModules();
    expect(settings.getSettings()).toEqual({ volume: 0.8, muted: false, reducedMotion: false, palette: 'neon', bindings: {}, seatBindings: {}, padBindings: {}, ownKeys: {}, ownButtons: {}, rumble: true, touch: TOUCH, gameSpeed: 1 });
  });

  it('reduced motion follows the OS preference', async () => {
    installMemoryStorage();
    installWindow(true);
    const { settings } = await freshModules();
    expect(settings.getSettings().reducedMotion).toBe(true);
  });

  it('falls back to no reduced motion when matchMedia is unavailable', async () => {
    installMemoryStorage();
    const { settings } = await freshModules();
    expect(settings.getSettings().reducedMotion).toBe(false);
  });
});

describe('loading', () => {
  it('merges a stored partial over the defaults', async () => {
    installMemoryStorage({ [KEY]: JSON.stringify({ volume: 0.25, palette: 'colorblind' }) });
    installWindow();
    const { settings } = await freshModules();
    expect(settings.getSettings()).toMatchObject({ volume: 0.25, palette: 'colorblind', muted: false });
  });

  it('ignores malformed fields and clamps the volume', async () => {
    installMemoryStorage({ [KEY]: JSON.stringify({ volume: 7, muted: 'yes', palette: 'x', bindings: [1, 2] }) });
    installWindow();
    const { settings } = await freshModules();
    expect(settings.getSettings()).toEqual({ volume: 1, muted: false, reducedMotion: false, palette: 'neon', bindings: {}, seatBindings: {}, padBindings: {}, ownKeys: {}, ownButtons: {}, rumble: true, touch: TOUCH, gameSpeed: 1 });
  });

  it('keeps only well-formed bindings', async () => {
    const bindings = { action: { code: 75, label: 'K' }, left: { code: 'x' }, nonsense: { code: 1, label: 'Q' } };
    installMemoryStorage({ [KEY]: JSON.stringify({ bindings }) });
    installWindow();
    const { settings } = await freshModules();
    expect(settings.getSettings().bindings).toEqual({ action: { code: 75, label: 'K' } });
  });

  it('drops a key code that no key can have, and trims an overlong label', async () => {
    const bindings = { action: { code: 1e9, label: 'K' }, left: { code: 37.5, label: 'L' }, right: { code: -3, label: 'R' }, up: { code: 87, label: 'W'.repeat(200) } };
    installMemoryStorage({ [KEY]: JSON.stringify({ bindings }) });
    installWindow();
    const { settings } = await freshModules();
    expect(settings.getSettings().bindings).toEqual({ up: { code: 87, label: 'W'.repeat(24) } });
  });

  it('keeps only well-formed seat keys, for real seats and seat actions', async () => {
    const seatBindings = {
      1: { left: { code: 74, label: 'J' }, right: { code: 1e9, label: 'X' }, up: { code: 37.5, label: 'U' }, down: { code: 0, label: 'D' }, action: { code: 75 }, pause: { code: 80, label: 'P' } },
      2: { alt: { code: 76, label: 'L'.repeat(200) }, nonsense: { code: 70, label: 'F' } },
      3: { left: { code: 70, label: 'F' } },
    };
    installMemoryStorage({ [KEY]: JSON.stringify({ seatBindings }) });
    installWindow();
    const { settings } = await freshModules();
    expect(settings.getSettings().seatBindings).toEqual({ 1: { left: { code: 74, label: 'J' } }, 2: { alt: { code: 76, label: 'L'.repeat(24) } } });
  });

  it('ignores seat keys that are not a map of seats', async () => {
    installMemoryStorage({ [KEY]: JSON.stringify({ seatBindings: [1, 2] }) });
    installWindow();
    let { settings } = await freshModules();
    expect(settings.getSettings().seatBindings).toEqual({});

    installMemoryStorage({ [KEY]: JSON.stringify({ seatBindings: { 1: 'wasd', 2: { left: { code: 74, label: 'J' } } } }) });
    ({ settings } = await freshModules());
    expect(settings.getSettings().seatBindings).toEqual({ 2: { left: { code: 74, label: 'J' } } });
  });
});

describe('touch settings', () => {
  it('loads saved touch options and clamps the size', async () => {
    installMemoryStorage({ [KEY]: JSON.stringify({ touch: { haptics: false, scale: 9, mirrored: true } }) });
    installWindow();
    const { settings } = await freshModules();
    expect(settings.getSettings().touch).toEqual({ haptics: false, scale: 1.5, mirrored: true });
  });

  it('fills in defaults for missing or malformed touch fields', async () => {
    installMemoryStorage({ [KEY]: JSON.stringify({ touch: { haptics: 'yes', scale: 'big', mirrored: true } }) });
    installWindow();
    let { settings } = await freshModules();
    expect(settings.getSettings().touch).toEqual({ haptics: true, scale: 1, mirrored: true });

    installMemoryStorage({ [KEY]: JSON.stringify({ touch: 'left' }) });
    ({ settings } = await freshModules());
    expect(settings.getSettings().touch).toEqual(TOUCH);
  });

  it('saves a change and keeps it across a reload', async () => {
    installMemoryStorage();
    installWindow();
    let { settings } = await freshModules();
    settings.updateSettings({ touch: { ...settings.getSettings().touch, mirrored: true, scale: 1.2 } });
    ({ settings } = await freshModules());
    expect(settings.getSettings().touch).toEqual({ haptics: true, scale: 1.2, mirrored: true });
  });

  it('steps the button size up by 10% and wraps back to the smallest', async () => {
    installMemoryStorage();
    installWindow();
    const { settings } = await freshModules();
    const seen: number[] = [];
    let scale = 1;
    for (let i = 0; i < 8; i++) seen.push((scale = settings.nextTouchScale(scale)));
    expect(seen).toEqual([1.1, 1.2, 1.3, 1.4, 1.5, 0.8, 0.9, 1]);
    // A size the hub's slider left between two steps lands on the next whole step.
    expect(settings.nextTouchScale(1.25)).toBe(1.4);
    expect(settings.nextTouchScale(1.5)).toBe(0.8);
  });
});

describe('game speed', () => {
  it('is full speed for a save from before the setting existed', async () => {
    installMemoryStorage({ [KEY]: JSON.stringify({ version: 1, volume: 0.25 }) });
    installWindow();
    const { settings } = await freshModules();
    expect(settings.getSettings().gameSpeed).toBe(1);
  });

  it('loads a saved speed', async () => {
    installMemoryStorage({ [KEY]: JSON.stringify({ gameSpeed: 0.85 }) });
    installWindow();
    const { settings } = await freshModules();
    expect(settings.getSettings().gameSpeed).toBe(0.85);
  });

  it('brings an out-of-range or in-between saved speed to the nearest one on offer', async () => {
    for (const [saved, loaded] of [[3, 1], [0, 0.7], [-1, 0.7], [0.01, 0.7], [0.8, 0.85], [0.95, 1]]) {
      installMemoryStorage({ [KEY]: JSON.stringify({ gameSpeed: saved }) });
      installWindow();
      const { settings } = await freshModules();
      expect(settings.getSettings().gameSpeed).toBe(loaded);
    }
  });

  it('ignores a saved speed that is not a number', async () => {
    for (const saved of ['0.7', null, true, [0.7], { speed: 0.7 }]) {
      installMemoryStorage({ [KEY]: JSON.stringify({ gameSpeed: saved }) });
      installWindow();
      const { settings } = await freshModules();
      expect(settings.getSettings().gameSpeed).toBe(1);
    }
  });

  it('saves a change, keeps it across a reload and goes back to full speed on reset', async () => {
    const storage = installMemoryStorage();
    installWindow();
    const first = (await freshModules()).settings;
    first.updateSettings({ gameSpeed: 0.7 });
    expect(JSON.parse(storage.data.get(KEY)!).gameSpeed).toBe(0.7);
    const second = (await freshModules()).settings;
    expect(second.getSettings().gameSpeed).toBe(0.7);
    expect(second.resetSettings().gameSpeed).toBe(1);
  });

  it('steps down a speed at a time and wraps back to full speed', async () => {
    installMemoryStorage();
    installWindow();
    const { nextGameSpeed } = (await freshModules()).settings;
    expect(nextGameSpeed(1)).toBe(0.85);
    expect(nextGameSpeed(0.85)).toBe(0.7);
    expect(nextGameSpeed(0.7)).toBe(1);
    // A speed that is not one of the steps moves on from the nearest one.
    expect(nextGameSpeed(0.9)).toBe(0.7);
  });
});

describe('updateSettings', () => {
  it('persists, notifies each listener once and returns the new settings', async () => {
    const storage = installMemoryStorage();
    installWindow();
    const { settings } = await freshModules();
    const a = vi.fn();
    const b = vi.fn();
    settings.onSettingsChange(a);
    settings.onSettingsChange(b);
    const next = settings.updateSettings({ muted: true });
    expect(next.muted).toBe(true);
    expect(settings.getSettings()).toBe(next);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    expect(a).toHaveBeenCalledWith(next);
    expect(JSON.parse(storage.data.get(KEY)!)).toMatchObject({ muted: true });
  });

  it('stops notifying after unsubscribe', async () => {
    installMemoryStorage();
    installWindow();
    const { settings } = await freshModules();
    const fn = vi.fn();
    const off = settings.onSettingsChange(fn);
    off();
    settings.updateSettings({ volume: 0.5 });
    expect(fn).not.toHaveBeenCalled();
  });

  it('saves only what the player changed, so reduced motion keeps following the OS', async () => {
    const storage = installMemoryStorage();
    installWindow(false);
    let { settings } = await freshModules();
    settings.updateSettings({ muted: true });
    expect(JSON.parse(storage.data.get(KEY)!)).not.toHaveProperty('reducedMotion');

    // The OS preference changes; the next load picks it up because nothing was frozen.
    installWindow(true);
    ({ settings } = await freshModules());
    expect(settings.getSettings()).toMatchObject({ muted: true, reducedMotion: true });
  });

  it('an explicit reduced-motion choice wins over the OS', async () => {
    installMemoryStorage();
    installWindow(true);
    let { settings } = await freshModules();
    settings.updateSettings({ reducedMotion: false });
    ({ settings } = await freshModules());
    expect(settings.getSettings().reducedMotion).toBe(false);
  });
});

describe('resetSettings', () => {
  it('restores the defaults and notifies', async () => {
    installMemoryStorage();
    installWindow();
    const { settings } = await freshModules();
    settings.updateSettings({ volume: 0.1, palette: 'colorblind', bindings: { action: { code: 75, label: 'K' } } });
    const fn = vi.fn();
    settings.onSettingsChange(fn);
    const reset = settings.resetSettings();
    expect(reset).toEqual({ volume: 0.8, muted: false, reducedMotion: false, palette: 'neon', bindings: {}, seatBindings: {}, padBindings: {}, ownKeys: {}, ownButtons: {}, rumble: true, touch: TOUCH, gameSpeed: 1 });
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('key helpers', () => {
  it('follow a custom binding', async () => {
    installMemoryStorage();
    installWindow();
    const { settings } = await freshModules();
    expect(settings.keyCodesFor('action')).toEqual([32, 13]);
    expect(settings.keyLabel('action', true)).toBe('SPACE');
    expect(settings.keyLabel('pause')).toBe('P / ESC');
    settings.updateSettings({ bindings: { action: { code: 75, label: 'k' } } });
    expect(settings.keyCodesFor('action')).toEqual([75]);
    expect(settings.keyLabel('action', true)).toBe('K');
  });

  it('help text keeps its own wording until a key is rebound', async () => {
    installMemoryStorage();
    installWindow();
    const { settings } = await freshModules();
    expect(settings.helpKeys('pause', 'P')).toBe('P');
    expect(settings.helpKeys(['left', 'right'], '← →')).toBe('← →');
    settings.updateSettings({ bindings: { pause: { code: 75, label: 'K' }, left: { code: 74, label: 'J' } } });
    expect(settings.helpKeys('pause', 'P')).toBe('K');
    // One rebound key in a group lists every action's current keys, defaults included.
    expect(settings.helpKeys(['left', 'right'], '← →')).toBe('J, → / D');
    expect(settings.helpKeys('action', 'Space')).toBe('Space');
  });

  it('two-player modes share a rebound Pause or Mute key unless a seat uses it', async () => {
    installMemoryStorage();
    installWindow();
    const { settings } = await freshModules();
    expect(settings.sharedKeyCodes('pause')).toEqual([80, 27]);
    expect(settings.sharedKeyLabel('pause')).toBe('P / ESC');
    settings.updateSettings({ bindings: { pause: { code: 75, label: 'k' }, mute: { code: 87, label: 'W' } } });
    expect(settings.sharedKeyCodes('pause')).toEqual([75]);
    expect(settings.sharedKeyLabel('pause')).toBe('K');
    // W is player 1's up key, so Mute falls back to its default there.
    expect(settings.sharedKeyCodes('mute')).toEqual([77]);
    expect(settings.sharedKeyLabel('mute')).toBe('M');
    expect(settings.keyLabel('mute')).toBe('W');
  });

  it('re-exports key-binding rules, shared actions and action names from key-bindings', async () => {
    installMemoryStorage();
    installWindow();
    const { settings } = await freshModules();
    const keyBindings = await import('./key-bindings');
    expect(settings.keyCodesFor).toBe(keyBindings.keyCodesFor);
    expect(settings.SHARED_ACTIONS).toEqual(['pause', 'mute']);
    expect(settings.REBINDABLE.filter((action) => settings.isSharedAction(action))).toEqual([...settings.SHARED_ACTIONS]);
    expect(settings.REBINDABLE.filter((action) => !settings.isSharedAction(action))).toEqual([...settings.SEAT_ACTIONS]);
    expect(Object.keys(settings.ACTION_NAMES)).toEqual([...settings.REBINDABLE]);
  });
});

describe('gamepad bindings', () => {
  it('uses the standard buttons until the player picks others', async () => {
    installMemoryStorage();
    installWindow();
    const { settings } = await freshModules();
    expect(settings.getSettings().padBindings).toEqual({});
    expect(settings.padButtonFor('action')).toBe(0);
    expect(settings.padButtonFor('pause')).toBe(9);
    expect(settings.padButtonFor('left')).toBe(14);
  });

  it('saves a custom button and keeps it across a reload', async () => {
    installMemoryStorage();
    installWindow();
    let { settings } = await freshModules();
    settings.updateSettings({ padBindings: { action: { button: 5 } } });
    expect(settings.padButtonFor('action')).toBe(5);
    ({ settings } = await freshModules());
    expect(settings.padButtonFor('action')).toBe(5);
    expect(settings.padButtonFor('alt')).toBe(1);
  });

  it('drops malformed saved buttons', async () => {
    const padBindings = { action: { button: 5 }, alt: { button: -1 }, up: { button: 2.5 }, down: { button: 99 }, pause: 'start', fly: { button: 3 } };
    installMemoryStorage({ [KEY]: JSON.stringify({ padBindings }) });
    installWindow();
    const { settings } = await freshModules();
    expect(settings.getSettings().padBindings).toEqual({ action: { button: 5 } });
  });

  it('goes back to the defaults when settings are reset', async () => {
    installMemoryStorage();
    installWindow();
    const { settings } = await freshModules();
    settings.updateSettings({ padBindings: { pause: { button: 3 } } });
    settings.resetSettings();
    expect(settings.padButtonFor('pause')).toBe(9);
  });

  it('names buttons by the standard layout', async () => {
    installMemoryStorage();
    installWindow();
    const { settings } = await freshModules();
    expect(settings.padButtonLabel(0)).toBe('A');
    expect(settings.padButtonLabel(9)).toBe('Start');
    expect(settings.padButtonLabel(12)).toBe('D-pad up');
    expect(settings.padButtonLabel(17)).toBe('Button 17');
  });
});

describe('rebinding clashes', () => {
  async function fresh() {
    installMemoryStorage();
    installWindow();
    return (await freshModules()).settings;
  }

  it('finds the action a key already triggers, through its defaults or its custom key', async () => {
    const settings = await fresh();
    // M is Mute by default; K is free.
    expect(settings.keyClash('pause', 77)).toBe('mute');
    expect(settings.keyClash('pause', 75)).toBeUndefined();
    // An action never clashes with itself.
    expect(settings.keyClash('mute', 77)).toBeUndefined();
    settings.updateSettings({ bindings: { mute: { code: 75, label: 'K' } } });
    expect(settings.keyClash('pause', 75)).toBe('mute');
    // Mute has moved off M, so M is free again.
    expect(settings.keyClash('pause', 77)).toBeUndefined();
  });

  it('finds the action a gamepad button already triggers, including after one has moved', async () => {
    const settings = await fresh();
    // Start is Pause by default; LB (4) is free.
    expect(settings.padClash('mute', 9)).toBe('pause');
    expect(settings.padClash('mute', 4)).toBeUndefined();
    expect(settings.padClash('pause', 9)).toBeUndefined();
    settings.updateSettings({ padBindings: { pause: { button: 4 } } });
    expect(settings.padClash('mute', 4)).toBe('pause');
    expect(settings.padClash('mute', 9)).toBeUndefined();
  });

  it('blocks restoring default keys that another action has been given', async () => {
    const settings = await fresh();
    expect(settings.keyRestoreBlocker('mute')).toBeUndefined();
    // Mute moves to K, then Pause takes M, which is Mute's default.
    settings.updateSettings({ bindings: { mute: { code: 75, label: 'K' }, pause: { code: 77, label: 'M' } } });
    expect(settings.keyRestoreBlocker('mute')).toBe('pause');
    expect(settings.keyRestoreBlocker('pause')).toBeUndefined();
  });

  it('blocks restoring a default button that another action has been given', async () => {
    const settings = await fresh();
    expect(settings.padRestoreBlocker('pause')).toBeUndefined();
    // Pause moves to LB, then Mute takes Start, which is Pause's default.
    settings.updateSettings({ padBindings: { pause: { button: 4 }, mute: { button: 9 } } });
    expect(settings.padRestoreBlocker('pause')).toBe('mute');
    expect(settings.padRestoreBlocker('mute')).toBeUndefined();
  });
});

describe('seat keys for two-player modes', () => {
  async function fresh() {
    installMemoryStorage();
    installWindow();
    return (await freshModules()).settings;
  }

  it('uses each seat half of the keyboard until a seat key is changed, and keeps the change across a reload', async () => {
    let settings = await fresh();
    expect(settings.seatKeyCodesFor(1, 'up')).toEqual([87]);
    expect(settings.seatKeyCodesFor(2, 'action')).toEqual([13]);
    settings.updateSettings({ seatBindings: { 1: { up: { code: 73, label: 'I' } } } });
    expect(settings.seatKeyCodesFor(1, 'up')).toEqual([73]);
    // The other seat, and the solo keys, keep their own.
    expect(settings.seatKeyCodesFor(2, 'up')).toEqual([38]);
    expect(settings.keyCodesFor('up')).toEqual([38, 87]);
    ({ settings } = await freshModules());
    expect(settings.seatKeyCodesFor(1, 'up')).toEqual([73]);
  });

  it('finds the seat action or shared action a key already belongs to', async () => {
    const settings = await fresh();
    // W is player 1's up and the arrows are player 2's; K is free.
    expect(settings.seatKeyClash(2, 'up', 87)).toEqual({ seat: 1, action: 'up' });
    expect(settings.seatKeyClash(1, 'left', 39)).toEqual({ seat: 2, action: 'right' });
    expect(settings.seatKeyClash(1, 'up', 75)).toBeUndefined();
    // A seat action never clashes with itself.
    expect(settings.seatKeyClash(1, 'up', 87)).toBeUndefined();
    // Pause and Mute keep their default keys, and a rebound one, in two-player modes.
    expect(settings.seatKeyClash(1, 'up', 80)).toEqual({ action: 'pause' });
    expect(settings.seatKeyClash(1, 'up', 77)).toEqual({ action: 'mute' });
    settings.updateSettings({ bindings: { pause: { code: 75, label: 'K' } } });
    expect(settings.seatKeyClash(1, 'up', 75)).toEqual({ action: 'pause' });
    expect(settings.seatKeyClash(1, 'up', 80)).toEqual({ action: 'pause' });
  });

  it('frees a seat default key once that seat action moves, and takes the new key', async () => {
    const settings = await fresh();
    settings.updateSettings({ seatBindings: { 1: { up: { code: 73, label: 'I' } } } });
    // W is free now, and I is taken by player 1's up.
    expect(settings.seatKeyClash(2, 'up', 87)).toBeUndefined();
    expect(settings.seatKeyClash(2, 'up', 73)).toEqual({ seat: 1, action: 'up' });
    expect(settings.seatKeyClash(1, 'down', 73)).toEqual({ seat: 1, action: 'up' });
  });

  it('blocks restoring a seat default key that another seat action has been given', async () => {
    const settings = await fresh();
    expect(settings.seatKeyRestoreBlocker(1, 'up')).toBeUndefined();
    // Player 1's up moves to I, then player 2's up takes W, which is player 1's default.
    settings.updateSettings({ seatBindings: { 1: { up: { code: 73, label: 'I' } }, 2: { up: { code: 87, label: 'W' } } } });
    expect(settings.seatKeyRestoreBlocker(1, 'up')).toEqual({ seat: 2, action: 'up' });
    expect(settings.seatKeyRestoreBlocker(2, 'up')).toBeUndefined();
  });

  it('shares a rebound Pause or Mute key only while no seat has taken it', async () => {
    const settings = await fresh();
    settings.updateSettings({ bindings: { pause: { code: 75, label: 'K' } } });
    expect(settings.sharedKeyCodes('pause')).toEqual([75]);
    settings.updateSettings({ seatBindings: { 2: { action: { code: 75, label: 'K' } } } });
    expect(settings.sharedKeyCodes('pause')).toEqual([80, 27]);
    expect(settings.sharedKeyLabel('pause')).toBe('P / ESC');
    // A seat that has moved off its default key frees it for Mute.
    settings.updateSettings({ bindings: { mute: { code: 87, label: 'W' } } });
    expect(settings.sharedKeyCodes('mute')).toEqual([77]);
    settings.updateSettings({ seatBindings: { 1: { up: { code: 73, label: 'I' } } } });
    expect(settings.sharedKeyCodes('mute')).toEqual([87]);
  });

  it('help text names a seat rebound keys', async () => {
    const settings = await fresh();
    expect(settings.seatHelpKeys(1, ['up', 'left', 'down', 'right'], 'WASD')).toBe('WASD');
    settings.updateSettings({ seatBindings: { 1: { left: { code: 74, label: 'J' } } } });
    expect(settings.seatHelpKeys(1, ['up', 'left', 'down', 'right'], 'WASD')).toBe('W, J, S, D');
    expect(settings.seatHelpKeys(2, 'left', 'arrows')).toBe('arrows');
  });

  it('no game writes the keys of a seat as fixed text', () => {
    const games = fileURLToPath(new URL('../games', import.meta.url));
    const sources = readdirSync(games, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'));
    const fixed = /\bP[12]:? (WASD|[A-Z] [A-Z]\b|arrows|[←→↑↓])/i;
    expect(fixed.test('P1: WASD / PAD 1')).toBe(true);
    expect(sources.length).toBeGreaterThan(100);
    expect(sources.filter((file) => fixed.test(readFileSync(join(games, file), 'utf8')))).toEqual([]);
  });
});

describe("saved keys and buttons of the games' own controls", () => {
  it('keep what is well formed and drop the rest', async () => {
    const saved = {
      ownKeys: { stack: { hold: { code: 75, label: 'K' }, drop: { code: 0, label: '' }, 'no name': { code: 75, label: 'K' } }, pinball: 7, '__proto__x': {} },
      ownButtons: { stack: { hold: { button: 11 }, drop: { button: 99 } } },
    };
    installMemoryStorage({ 'gh-arcade:settings': JSON.stringify(saved) });
    vi.resetModules();
    const { getSettings } = await import('./settings');
    expect(getSettings().ownKeys).toEqual({ stack: { hold: { code: 75, label: 'K' } } });
    expect(getSettings().ownButtons).toEqual({ stack: { hold: { button: 11 } } });
  });
});
