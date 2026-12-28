import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { replaceKeepingFocus } from './keep-focus';

/** A row or card with some buttons, and just enough of a list around it. */
class Row {
  readonly dataset: { key: string };
  readonly buttons: { name: string; focus: () => void }[];
  constructor(key: string, ...names: string[]) {
    this.dataset = { key };
    this.buttons = names.map((name) => {
      const button = { name: `${key} ${name}`, focus: () => void (page.activeElement = button) };
      return button;
    });
  }
  contains(el: unknown): boolean {
    return this.buttons.includes(el as never);
  }
  querySelectorAll() {
    return this.buttons;
  }
}

const page: { activeElement: { name: string } | null } = { activeElement: null };
let list: { children: Row[]; replaceChildren: (...rows: Row[]) => void };

const redraw = (...rows: Row[]) => replaceKeepingFocus(list as unknown as HTMLElement, rows as unknown as HTMLElement[]);

beforeEach(() => {
  page.activeElement = null;
  vi.stubGlobal('document', page);
  list = {
    children: [new Row('left', 'change'), new Row('right', 'change', 'default')],
    replaceChildren(...rows) {
      // Removing the focused element sends the focus back to the page, as in a browser.
      if (this.children.some((row) => row.contains(page.activeElement))) page.activeElement = null;
      this.children = rows;
    },
  };
});
afterEach(() => vi.unstubAllGlobals());

it('focuses the same button of the same row, wherever that row is now', () => {
  list.children[1].buttons[1].focus();
  redraw(new Row('right', 'change', 'default'), new Row('left', 'change'));
  expect(page.activeElement).toBe(list.children[0].buttons[1]);
});

it('falls back to the first button when the focused one is gone', () => {
  list.children[1].buttons[1].focus();
  redraw(new Row('left', 'change'), new Row('right', 'change'));
  expect(page.activeElement?.name).toBe('right change');
});

it('leaves the focus alone when it was elsewhere, or when the card is filtered away', () => {
  const search = { name: 'search' };
  page.activeElement = search;
  redraw(new Row('left', 'change'));
  expect(page.activeElement).toBe(search);
  list.children[0].buttons[0].focus();
  redraw(new Row('right', 'change'));
  expect(page.activeElement).toBeNull();
});
