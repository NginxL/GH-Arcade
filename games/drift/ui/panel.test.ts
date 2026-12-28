import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPanel, type Panel } from './panel';

type Listener = (e: Record<string, unknown>) => void;

/** Just enough of an element for the panel: children, classes, focus and clicks. */
class FakeElement {
  className = '';
  textContent = '';
  id = '';
  type = '';
  hidden = true;
  children: FakeElement[] = [];
  private readonly listeners: Listener[] = [];
  append(...nodes: FakeElement[]): void {
    this.children.push(...nodes);
  }
  replaceChildren(...nodes: FakeElement[]): void {
    this.children = nodes;
  }
  setAttribute(): void {}
  all(): FakeElement[] {
    return [this, ...this.children.flatMap((c) => c.all())];
  }
  querySelectorAll(selector: string): FakeElement[] {
    return this.all().filter((el) => el.className === selector.slice(1));
  }
  contains(el: FakeElement | null): boolean {
    return el !== null && this.all().includes(el);
  }
  addEventListener(_type: string, fn: Listener): void {
    this.listeners.push(fn);
  }
  click(): void {
    for (const fn of this.listeners) fn({});
  }
  focus(): void {
    page.activeElement = this;
  }
}
class FakeAnchor extends FakeElement {
  href = '';
}

const page: { activeElement: FakeElement | null } = { activeElement: null };
let onKeyDown: Listener;
let now: number;
let panel: Panel;
let chosen: string[];

const CODES: Record<string, number> = { ' ': 32, Enter: 13, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };

/** Presses a key; true when the panel kept it from the browser. */
function key(name: string, more: object = {}): boolean {
  const preventDefault = vi.fn();
  onKeyDown({ key: name, keyCode: CODES[name] ?? name.charCodeAt(0), repeat: false, preventDefault, ...more });
  return preventDefault.mock.calls.length > 0;
}

const focused = () => page.activeElement?.all().find((el) => el.className === 'panel-label')?.textContent;

beforeEach(() => {
  now = 1000;
  chosen = [];
  page.activeElement = null;
  vi.stubGlobal('HTMLAnchorElement', FakeAnchor);
  vi.stubGlobal('document', Object.assign(page, { createElement: (tag: string) => (tag === 'a' ? new FakeAnchor() : new FakeElement()) }));
  vi.stubGlobal('window', { addEventListener: (type: string, fn: Listener) => type === 'keydown' && (onKeyDown = fn) });
  vi.stubGlobal('performance', { now: () => now });
  panel = createPanel(new FakeElement() as unknown as HTMLElement);
  panel.show({ title: 'Pick', items: ['one', 'two', 'three'].map((label) => ({ label, onSelect: () => void chosen.push(label) })) });
});
afterEach(() => vi.unstubAllGlobals());

describe('the panel', () => {
  it('opens on its first item and wraps the focus at both ends', () => {
    expect(focused()).toBe('one');
    key('ArrowUp');
    expect(focused()).toBe('three');
    key('ArrowRight');
    expect(focused()).toBe('one');
    key('ArrowDown');
    expect(focused()).toBe('two');
  });

  it('does not take a choice in the first moment after it opens', () => {
    now += 249;
    key('Enter');
    expect(chosen).toEqual([]);
    now += 1;
    key('Enter');
    expect(chosen).toEqual(['one']);
  });

  it('ignores the repeats of a key held from the fight, but keeps them from the browser', () => {
    now += 1000;
    for (const name of ['ArrowRight', 'ArrowDown', 'Enter', ' ']) expect(key(name, { repeat: true })).toBe(true);
    expect(focused()).toBe('one');
    expect(chosen).toEqual([]);
  });

  it('chooses by number, and shows the new value of a setting', () => {
    now += 1000;
    panel.select(2);
    expect(chosen).toEqual(['three']);
    let on = true;
    panel.show({ title: 'Paused', items: [{ label: () => `Sound: ${on ? 'on' : 'off'}`, onSelect: () => void (on = !on) }] });
    now += 1000;
    panel.select();
    expect(focused()).toBe('Sound: off');
  });

  it('leaves every key alone once it is closed', () => {
    panel.hide();
    expect(panel.isOpen()).toBe(false);
    expect(key('Enter')).toBe(false);
  });
});
