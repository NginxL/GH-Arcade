import { afterEach, describe, expect, it, vi } from 'vitest';
import { CUSTOM_MAX_CHARS } from './custom';
import { openCustomPanel } from './custom-panel';
import { PAD } from '../../shared/gamepad';

afterEach(() => vi.unstubAllGlobals());

/** Just enough of an element for the panel: a tree, attributes, classes, listeners and focus. */
class FakeElement {
  className = '';
  textContent = '';
  value = '';
  type = '';
  rows = 0;
  maxLength = 0;
  spellcheck = false;
  wrap = '';
  selected = false;
  parent: FakeElement | null = null;
  readonly children: FakeElement[] = [];
  readonly attributes: Record<string, string> = {};
  private readonly listeners: Record<string, Array<() => void>> = {};

  readonly classList = {
    toggle: (name: string, force?: boolean) => {
      const names = new Set(this.className.split(/\s+/).filter(Boolean));
      const on = force ?? !names.has(name);
      if (on) names.add(name);
      else names.delete(name);
      this.className = [...names].join(' ');
      return on;
    },
  };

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

  all(): FakeElement[] {
    return [this, ...this.children.flatMap((c) => c.all())];
  }
}

type Pads = ({ connected: boolean; buttons: { pressed: boolean }[] } | null)[];

const pad = (...down: number[]) => ({ connected: true, buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: down.includes(i) })) });
const hasClass = (el: FakeElement | undefined, name: string) => el?.className.split(' ').includes(name) ?? false;

/** A page with a body, a window that records its key listener, one animation frame at a time and gamepads to set. */
function installPage(clipboard?: { readText: () => Promise<string> }) {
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
    find: (className: string) => page.body.all().find((el) => hasClass(el, className)),
    buttonNamed: (label: string) => page.body.all().find((el) => el.tag === 'button' && el.textContent === label),
    key: (key: string, opts: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean } = {}) => {
      if (!onKey) return undefined;
      const event = { key, shiftKey: false, ctrlKey: false, metaKey: false, ...opts, stopPropagation: vi.fn(), preventDefault: vi.fn() };
      onKey(event);
      return event;
    },
    keyUp: (key: string) => {
      if (!onKeyUp) return undefined;
      const event = { key, stopPropagation: vi.fn(), preventDefault: vi.fn() };
      onKeyUp(event);
      return event;
    },
    frame: () => {
      const fn = nextFrame;
      nextFrame = undefined;
      fn?.();
      return fn !== undefined;
    },
  };
}

const LEVEL = '#####\n#@$.#\n#####';

describe('openCustomPanel', () => {
  it('shows an empty level box, help text, PLAY and CLOSE without PASTE when the clipboard cannot be read', () => {
    const { page, find, buttonNamed } = installPage();
    openCustomPanel({ text: '', onPlay: () => null, onClose: () => undefined });
    expect(find('crates-custom')?.attributes).toMatchObject({ role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Play a custom level' });
    const field = find('crates-custom-text');
    expect(field).toMatchObject({ tag: 'textarea', value: '', rows: 9, maxLength: CUSTOM_MAX_CHARS, spellcheck: false, wrap: 'off', selected: false });
    expect(field?.attributes).toMatchObject({ autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', 'aria-label': 'The level, one row per line' });
    expect(page.activeElement).toBe(field);
    expect(page.body.all().find((el) => el.tag === 'strong')?.textContent).toBe('Custom level');
    expect(page.body.all().find((el) => el.tag === 'p' && el.textContent.startsWith('Paste a level'))).toBeDefined();
    expect(find('crates-custom-status')?.textContent).toBe('Custom levels have no par and earn no trophies.');
    expect(hasClass(find('crates-custom-status'), 'bad')).toBe(false);
    expect(buttonNamed('PLAY')).toBeDefined();
    expect(buttonNamed('PASTE')).toBeUndefined();
    expect(buttonNamed('CLOSE')).toBeDefined();
  });

  it('starts with the previous level capped to the limit and offers PASTE when available', () => {
    const { find, buttonNamed } = installPage({ readText: () => Promise.resolve(LEVEL) });
    openCustomPanel({ text: LEVEL, onPlay: () => null, onClose: () => undefined });
    expect(find('crates-custom-text')?.value).toBe(LEVEL);
    expect(find('crates-custom-status')?.textContent).toBe('This is the level you played last. PLAY starts it again.');
    expect(buttonNamed('PASTE')).toBeDefined();

    const { find: findLong } = installPage();
    openCustomPanel({ text: '#'.repeat(CUSTOM_MAX_CHARS + 50), onPlay: () => null, onClose: () => undefined });
    expect(findLong('crates-custom-text')?.value).toHaveLength(CUSTOM_MAX_CHARS);
  });

  it('keeps the release of a key from the game too, so Space presses the buttons', () => {
    const { keyUp } = installPage();
    const panel = openCustomPanel({ text: '', onPlay: () => null, onClose: () => undefined });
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
    const panel = openCustomPanel({ text: '', onPlay: () => null, onClose });
    const esc = key('Escape');
    expect(esc?.preventDefault).toHaveBeenCalled();
    expect(find('crates-custom')).toBeUndefined();
    expect(page.activeElement).toBe(hadFocus);
    expect(key('Escape')).toBeUndefined();
    expect(frame()).toBe(false);
    panel.close();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps every key from the game under it while it is open', () => {
    const { find, key } = installPage();
    const onPlay = vi.fn(() => null);
    const onClose = vi.fn();
    openCustomPanel({ text: LEVEL, onPlay, onClose });
    for (const name of ['Enter', ' ', 'ArrowLeft', 'v']) {
      const event = key(name);
      expect(event?.stopPropagation).toHaveBeenCalled();
      expect(event?.preventDefault).not.toHaveBeenCalled();
    }
    expect(onPlay).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(find('crates-custom')).toBeDefined();
  });

  it('keeps Tab among the text box and the buttons', () => {
    const withoutPaste = installPage();
    openCustomPanel({ text: '', onPlay: () => null, onClose: () => undefined });
    withoutPaste.key('Tab');
    expect(withoutPaste.page.activeElement).toBe(withoutPaste.buttonNamed('PLAY'));
    withoutPaste.key('Tab');
    expect(withoutPaste.page.activeElement).toBe(withoutPaste.buttonNamed('CLOSE'));
    withoutPaste.key('Tab');
    expect(withoutPaste.page.activeElement).toBe(withoutPaste.find('crates-custom-text'));
    withoutPaste.key('Tab', { shiftKey: true });
    expect(withoutPaste.page.activeElement).toBe(withoutPaste.buttonNamed('CLOSE'));

    const withPaste = installPage({ readText: () => Promise.resolve(LEVEL) });
    openCustomPanel({ text: '', onPlay: () => null, onClose: () => undefined });
    withPaste.key('Tab');
    expect(withPaste.page.activeElement).toBe(withPaste.buttonNamed('PLAY'));
    withPaste.key('Tab');
    expect(withPaste.page.activeElement).toBe(withPaste.buttonNamed('PASTE'));
    withPaste.key('Tab');
    expect(withPaste.page.activeElement).toBe(withPaste.buttonNamed('CLOSE'));
    withPaste.key('Tab');
    expect(withPaste.page.activeElement).toBe(withPaste.find('crates-custom-text'));
    withPaste.key('Tab', { shiftKey: true });
    expect(withPaste.page.activeElement).toBe(withPaste.buttonNamed('CLOSE'));
  });

  it('plays on Ctrl+Enter or Cmd+Enter, closing only when accepted', () => {
    const { find, key } = installPage();
    const onPlay = vi.fn((_text: string): string | null => null).mockReturnValueOnce('Not a level.').mockReturnValueOnce(null);
    const onClose = vi.fn();
    openCustomPanel({ text: LEVEL, onPlay, onClose });
    const bad = key('Enter', { ctrlKey: true });
    expect(bad?.preventDefault).toHaveBeenCalled();
    expect(find('crates-custom-status')?.textContent).toBe('Not a level.');
    expect(hasClass(find('crates-custom-status'), 'bad')).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    const ok = key('Enter', { metaKey: true });
    expect(ok?.preventDefault).toHaveBeenCalled();
    expect(onPlay).toHaveBeenNthCalledWith(2, LEVEL);
    expect(find('crates-custom')).toBeUndefined();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('plays on gamepad A and closes on B, ignoring buttons already held as it opens', () => {
    const { state, find, frame } = installPage();
    const onPlay = vi.fn((_text: string): string | null => null).mockReturnValueOnce('Bad level.').mockReturnValueOnce(null);
    const onClose = vi.fn();
    state.pads = [pad(PAD.a, PAD.b)];
    openCustomPanel({ text: LEVEL, onPlay, onClose });
    frame();
    frame();
    expect(onPlay).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    state.pads = [pad()];
    frame();
    state.pads = [pad(PAD.a)];
    frame();
    frame();
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(find('crates-custom-status')?.textContent).toBe('Bad level.');
    expect(hasClass(find('crates-custom-status'), 'bad')).toBe(true);
    state.pads = [pad(PAD.b)];
    frame();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(find('crates-custom')).toBeUndefined();
    expect(frame()).toBe(false);

    const accept = installPage();
    const onAcceptClose = vi.fn();
    accept.state.pads = [pad()];
    openCustomPanel({ text: LEVEL, onPlay: () => null, onClose: onAcceptClose });
    accept.frame();
    accept.state.pads = [pad(PAD.a)];
    accept.frame();
    expect(onAcceptClose).toHaveBeenCalledTimes(1);
    expect(accept.find('crates-custom')).toBeUndefined();
    expect(accept.frame()).toBe(false);
  });

  it('closes on B before checking A when both are pressed on the same frame', () => {
    const { state, frame } = installPage();
    const onPlay = vi.fn(() => null);
    const onClose = vi.fn();
    state.pads = [pad()];
    openCustomPanel({ text: LEVEL, onPlay, onClose });
    frame();
    state.pads = [pad(PAD.a, PAD.b)];
    frame();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onPlay).not.toHaveBeenCalled();
  });

  it('closes from its CLOSE button', () => {
    const { buttonNamed } = installPage();
    const onClose = vi.fn();
    openCustomPanel({ text: '', onPlay: () => null, onClose });
    buttonNamed('CLOSE')?.click();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('plays from its PLAY button and shows why a level was refused', () => {
    const { find, buttonNamed } = installPage();
    const onPlay = vi.fn((_text: string): string | null => null).mockReturnValueOnce('Missing robot.').mockReturnValueOnce(null);
    const onClose = vi.fn();
    openCustomPanel({ text: '###', onPlay, onClose });
    buttonNamed('PLAY')?.click();
    expect(find('crates-custom-status')?.textContent).toBe('Missing robot.');
    expect(hasClass(find('crates-custom-status'), 'bad')).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    find('crates-custom-text')!.value = LEVEL;
    buttonNamed('PLAY')?.click();
    expect(onPlay).toHaveBeenLastCalledWith(LEVEL);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('pastes from the clipboard, caps the length and clears a previous error', async () => {
    const pasted = '#'.repeat(CUSTOM_MAX_CHARS + 20);
    const { find, buttonNamed } = installPage({ readText: () => Promise.resolve(pasted) });
    openCustomPanel({ text: '', onPlay: () => 'Wrong.', onClose: () => undefined });
    buttonNamed('PLAY')?.click();
    expect(hasClass(find('crates-custom-status'), 'bad')).toBe(true);
    buttonNamed('PASTE')?.click();
    await vi.waitFor(() => expect(find('crates-custom-status')?.textContent).toBe('Pasted. PLAY starts it.'));
    expect(hasClass(find('crates-custom-status'), 'bad')).toBe(false);
    expect(find('crates-custom-text')?.value).toHaveLength(CUSTOM_MAX_CHARS);
  });

  it('focuses the box and explains when the clipboard refuses PASTE', async () => {
    const { page, find, buttonNamed } = installPage({ readText: () => Promise.reject(new Error('denied')) });
    openCustomPanel({ text: '', onPlay: () => null, onClose: () => undefined });
    buttonNamed('PASTE')?.focus();
    buttonNamed('PASTE')?.click();
    await vi.waitFor(() => expect(find('crates-custom-status')?.textContent).toBe('The browser kept the clipboard to itself. Paste into the box instead.'));
    expect(hasClass(find('crates-custom-status'), 'bad')).toBe(true);
    expect(page.activeElement).toBe(find('crates-custom-text'));
  });

  it('ignores a clipboard paste that finishes after the panel has closed', async () => {
    let resolvePaste!: (value: string) => void;
    const readText = () => new Promise<string>((resolve) => void (resolvePaste = resolve));
    const { find, buttonNamed } = installPage({ readText });
    const panel = openCustomPanel({ text: LEVEL, onPlay: () => null, onClose: () => undefined });
    const field = find('crates-custom-text');
    const status = find('crates-custom-status');
    buttonNamed('PASTE')?.click();
    panel.close();
    resolvePaste('#####\n#+$.#\n#####');
    await Promise.resolve();
    await Promise.resolve();
    expect(field?.value).toBe(LEVEL);
    expect(status?.textContent).toBe('This is the level you played last. PLAY starts it again.');
  });
});
