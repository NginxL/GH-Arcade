import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { givePageKeysBack } from './page-keys';

type Listener = (e: unknown) => void;

let listeners: { type: string; fn: Listener; capture: boolean }[];

/** An element that matches the given selectors, as far as closest() is concerned. */
const element = (...selectors: string[]) => ({ closest: (selector: string) => (selectors.includes(selector) ? {} : null) });
const BUTTON = element('.game-button');
const LINK = element('.back-to-arcade');
const BODY = element();
const ENTER = 13;
const SPACE = 32;

/** Sends a key event down the window's capture listeners; true when it goes on to the game. */
function send(type: 'keydown' | 'keyup', keyCode: number, target: unknown, repeat = false): boolean {
  const event = { keyCode, target, repeat, stopPropagation: vi.fn() };
  for (const l of listeners) if (l.type === type && l.capture) l.fn(event);
  return event.stopPropagation.mock.calls.length === 0;
}

beforeEach(() => {
  listeners = [];
  vi.stubGlobal('window', { addEventListener: (type: string, fn: Listener, capture = false) => listeners.push({ type, fn, capture }) });
  givePageKeysBack();
});
afterEach(() => vi.unstubAllGlobals());

describe('givePageKeysBack', () => {
  it('keeps Enter and Space on a page button from the game, press and release', () => {
    for (const key of [ENTER, SPACE]) {
      expect(send('keydown', key, BUTTON)).toBe(false);
      expect(send('keyup', key, BUTTON)).toBe(false);
    }
  });

  it('keeps Enter on the Arcade link from the game, and leaves Space there to it', () => {
    expect(send('keydown', ENTER, LINK)).toBe(false);
    expect(send('keyup', ENTER, LINK)).toBe(false);
    expect(send('keydown', SPACE, LINK)).toBe(true);
    expect(send('keyup', SPACE, LINK)).toBe(true);
  });

  it('leaves every key to the game while nothing on the page has the focus', () => {
    expect(send('keydown', ENTER, BODY)).toBe(true);
    expect(send('keyup', SPACE, BODY)).toBe(true);
    expect(send('keydown', SPACE, { notAnElement: true })).toBe(true);
  });

  it('leaves the other keys to the game even on a button', () => {
    expect(send('keydown', 37, BUTTON)).toBe(true);
  });

  it('holds on to a press whose button lost the focus until the key is let go', () => {
    send('keydown', ENTER, BUTTON);
    expect(send('keydown', ENTER, BODY, true)).toBe(false);
    expect(send('keyup', ENTER, BODY)).toBe(false);
    expect(send('keydown', ENTER, BODY)).toBe(true);
  });

  it('leaves a key held in the game to the game when a button takes the focus', () => {
    send('keydown', SPACE, BODY);
    expect(send('keydown', SPACE, BUTTON, true)).toBe(true);
    expect(send('keyup', SPACE, BUTTON)).toBe(true);
  });

  it('forgets a press when the window loses the focus', () => {
    send('keydown', ENTER, BUTTON);
    for (const l of listeners) if (l.type === 'blur') l.fn({});
    expect(send('keyup', ENTER, BODY)).toBe(true);
  });
});
