import { afterEach, describe, expect, it, vi } from 'vitest';
import { PAD } from './gamepad';
import { openSharePanel, padButtonDown } from './share-panel';

afterEach(() => vi.unstubAllGlobals());

/** Just enough of an element for the panel: a tree, attributes, listeners, focus and selection. */
class FakeElement {
  className = '';
  textContent = '';
  value = '';
  type = '';
  readOnly = false;
  rows = 0;
  selected = false;
  parent: FakeElement | null = null;
  readonly children: FakeElement[] = [];
  readonly attributes: Record<string, string> = {};
  private readonly listeners: Record<string, Array<() => void>> = {};

  constructor(
    readonly tag: string,
    private readonly page: { activeElement: FakeElement | null },
  ) {}

  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }

  append(...nodes: FakeElement[]): void {
    for (const node of nodes) {
      node.parent = this;
      this.children.push(node);
    }
  }

  remove(): void {
    this.parent?.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }

  addEventListener(type: string, fn: () => void): void {
    (this.listeners[type] ??= []).push(fn);
  }

  click(): void {
    for (const fn of this.listeners.click ?? []) fn();
  }

  focus(): void {
    this.page.activeElement = this;
  }

  select(): void {
    this.selected = true;
  }

  /** Every element under this one, itself included. */
  all(): FakeElement[] {
    return [this, ...this.children.flatMap((c) => c.all())];
  }
}

type Pads = ({ connected: boolean; buttons: { pressed: boolean }[] } | null)[];

const pad = (...down: number[]) => ({ connected: true, buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: down.includes(i) })) });

/** A page with a body, a window that records its key listener, one animation frame at a time and gamepads to set. */
function installPage(clipboard?: { writeText: (text: string) => Promise<void> }) {
  const page: { activeElement: FakeElement | null; body: FakeElement; createElement: (tag: string) => FakeElement } = {
    activeElement: null,
    body: undefined as unknown as FakeElement,
    createElement: (tag) => new FakeElement(tag, page),
  };
  page.body = new FakeElement('body', page);
  let onKey: ((e: unknown) => void) | undefined;
  let onKeyUp: ((e: unknown) => void) | undefined;
  let nextFrame: (() => void) | undefined;
  const state = { pads: [] as Pads };
  vi.stubGlobal('document', page);
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: (e: unknown) => void, capture: boolean) => {
      if (type === 'keydown' && capture) onKey = fn;
      if (type === 'keyup' && capture) onKeyUp = fn;
    },
    removeEventListener: (type: string, fn: (e: unknown) => void) => {
      if (type === 'keydown' && fn === onKey) onKey = undefined;
      if (type === 'keyup' && fn === onKeyUp) onKeyUp = undefined;
    },
  });
  vi.stubGlobal('requestAnimationFrame', (fn: () => void) => {
    nextFrame = fn;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => void (nextFrame = undefined));
  vi.stubGlobal('navigator', { getGamepads: () => state.pads, clipboard });
  return {
    page,
    state,
    find: (className: string) => page.body.all().find((el) => el.className.split(' ').includes(className)),
    buttonNamed: (label: string) => page.body.all().find((el) => el.tag === 'button' && el.textContent === label),
    /** Presses a key; returns the event, or undefined when nothing listens any more. */
    key: (key: string, shiftKey = false) => {
      if (!onKey) return undefined;
      const event = { key, shiftKey, stopPropagation: vi.fn(), preventDefault: vi.fn() };
      onKey(event);
      return event;
    },
    /** Lets a key go; returns the event, or undefined when nothing listens any more. */
    keyUp: (key: string) => {
      if (!onKeyUp) return undefined;
      const event = { key, stopPropagation: vi.fn(), preventDefault: vi.fn() };
      onKeyUp(event);
      return event;
    },
    /** Runs the pending animation frame; false when there is none. */
    frame: () => {
      const fn = nextFrame;
      nextFrame = undefined;
      fn?.();
      return fn !== undefined;
    },
  };
}

const TEXT = 'Neon Hop: 10';
const URL = 'https://example.test/hop/';

describe('padButtonDown', () => {
  it('is true while any connected gamepad holds the button', () => {
    const pads = (...list: Pads) => list as unknown as (Gamepad | null)[];
    expect(padButtonDown(pads(), PAD.b)).toBe(false);
    expect(padButtonDown(pads(null, pad(PAD.a)), PAD.b)).toBe(false);
    expect(padButtonDown(pads(null, pad(PAD.b)), PAD.b)).toBe(true);
    expect(padButtonDown(pads({ ...pad(PAD.b), connected: false }), PAD.b)).toBe(false);
  });
});

describe('openSharePanel', () => {
  it('shows the result and its link, selected, in a dialog over the page', () => {
    const { page, find, buttonNamed } = installPage();
    openSharePanel(TEXT, URL, () => undefined);
    expect(find('share-panel')?.attributes).toMatchObject({ role: 'dialog', 'aria-modal': 'true' });
    const field = find('share-panel-text');
    expect(field).toMatchObject({ tag: 'textarea', value: `${TEXT}\n${URL}`, readOnly: true, selected: true });
    expect(page.activeElement).toBe(field);
    expect(buttonNamed('COPY')).toBeDefined();
    expect(buttonNamed('CLOSE')).toBeDefined();
  });

  it('keeps the release of a key from the game too, so Space presses COPY and CLOSE', () => {
    const { keyUp } = installPage();
    const panel = openSharePanel(TEXT, URL, () => undefined);
    const release = keyUp(' ');
    expect(release?.stopPropagation).toHaveBeenCalled();
    expect(release?.preventDefault).not.toHaveBeenCalled();
    panel.close();
    expect(keyUp(' ')).toBeUndefined();
  });

  it('closes on Esc, once, and gives the focus back', () => {
    const { page, find, key, frame } = installPage();
    const hadFocus = page.createElement('a');
    hadFocus.focus();
    const onClose = vi.fn();
    const panel = openSharePanel(TEXT, URL, onClose);
    const esc = key('Escape');
    expect(esc?.preventDefault).toHaveBeenCalled();
    expect(find('share-panel')).toBeUndefined();
    expect(page.activeElement).toBe(hadFocus);
    // Nothing is left behind: no key listener, no gamepad polling, and a second close does nothing.
    expect(key('Escape')).toBeUndefined();
    expect(frame()).toBe(false);
    panel.close();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps every key from the game under it while it is open', () => {
    const { find, key } = installPage();
    const onClose = vi.fn();
    openSharePanel(TEXT, URL, onClose);
    for (const name of ['Enter', ' ', 'ArrowLeft', 'c']) {
      const event = key(name);
      expect(event?.stopPropagation).toHaveBeenCalled();
      // The key still does its own job in the panel (Enter on a button, Ctrl+C on the text).
      expect(event?.preventDefault).not.toHaveBeenCalled();
    }
    expect(onClose).not.toHaveBeenCalled();
    expect(find('share-panel')).toBeDefined();
  });

  it('keeps Tab among the text and the two buttons', () => {
    const { page, find, buttonNamed, key } = installPage();
    openSharePanel(TEXT, URL, () => undefined);
    key('Tab');
    expect(page.activeElement).toBe(buttonNamed('COPY'));
    key('Tab');
    expect(page.activeElement).toBe(buttonNamed('CLOSE'));
    key('Tab');
    expect(page.activeElement).toBe(find('share-panel-text'));
    key('Tab', true);
    expect(page.activeElement).toBe(buttonNamed('CLOSE'));
  });

  it('closes on a gamepad B press, but not for a B already held as it opens', () => {
    const { state, find, frame } = installPage();
    const onClose = vi.fn();
    state.pads = [pad(PAD.b)];
    openSharePanel(TEXT, URL, onClose);
    frame();
    frame();
    expect(onClose).not.toHaveBeenCalled();
    state.pads = [pad()];
    frame();
    // A is not the way out: it is what picked SHARE.
    state.pads = [pad(PAD.a)];
    frame();
    expect(onClose).not.toHaveBeenCalled();
    state.pads = [pad(PAD.b)];
    frame();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(find('share-panel')).toBeUndefined();
    expect(frame()).toBe(false);
  });

  it('closes from its CLOSE button', () => {
    const { buttonNamed } = installPage();
    const onClose = vi.fn();
    openSharePanel(TEXT, URL, onClose);
    buttonNamed('CLOSE')?.click();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('copies the result and the link from its COPY button, and says so', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    const { find, buttonNamed } = installPage({ writeText });
    openSharePanel(TEXT, URL, () => undefined);
    buttonNamed('COPY')?.click();
    await vi.waitFor(() => expect(find('share-panel-status')?.textContent).toMatch(/^Copied/));
    expect(writeText).toHaveBeenCalledWith(`${TEXT}\n${URL}`);
  });

  it('leaves the text selected for Ctrl+C when the clipboard refuses or is missing', async () => {
    for (const clipboard of [{ writeText: () => Promise.reject(new Error('denied')) }, undefined]) {
      const { page, find, buttonNamed } = installPage(clipboard);
      openSharePanel(TEXT, URL, () => undefined);
      buttonNamed('COPY')?.focus();
      buttonNamed('COPY')?.click();
      await vi.waitFor(() => expect(find('share-panel-status')?.textContent).toMatch(/^Couldn't copy/));
      expect(page.activeElement).toBe(find('share-panel-text'));
    }
  });
});
