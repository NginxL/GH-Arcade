import { afterEach, describe, expect, it, vi } from 'vitest';
import { gridStep, movePanelFocus, stepIndex, steppedValue } from './navigation';

describe('stepIndex', () => {
  it('starts at the first control when nothing is chosen yet', () => {
    expect(stepIndex(5, -1, 1)).toBe(0);
    expect(stepIndex(5, -1, -1)).toBe(0);
  });

  it('moves one control at a time and stops at both ends', () => {
    expect(stepIndex(5, 0, 1)).toBe(1);
    expect(stepIndex(5, 3, -1)).toBe(2);
    expect(stepIndex(5, 4, 1)).toBe(4);
    expect(stepIndex(5, 0, -1)).toBe(0);
  });

  it('has nowhere to go in an empty list', () => {
    expect(stepIndex(0, -1, 1)).toBe(-1);
  });
});

describe('steppedValue', () => {
  it('moves by one step', () => {
    expect(steppedValue(50, 0, 100, 5, 1)).toBe(55);
    expect(steppedValue(50, 0, 100, 5, -1)).toBe(45);
  });

  it('stays inside the range', () => {
    expect(steppedValue(100, 0, 100, 5, 1)).toBe(100);
    expect(steppedValue(0, 0, 100, 5, -1)).toBe(0);
    expect(steppedValue(150, 80, 150, 10, 1)).toBe(150);
  });

  it('keeps to the step grid, measured from the minimum', () => {
    expect(steppedValue(83, 80, 150, 10, 1)).toBe(90);
    expect(steppedValue(87, 80, 150, 10, -1)).toBe(80);
  });

  it('treats a missing step as 1', () => {
    expect(steppedValue(3, 0, 10, 0, 1)).toBe(4);
  });
});

describe('gridStep', () => {
  // Ten cards in rows of four: the last row has two.
  it('goes to the first card when none is focused yet', () => {
    expect(gridStep(10, -1, 1, 0, 4)).toBe(0);
    expect(gridStep(10, -1, 0, -1, 4)).toBe(0);
  });

  it('moves one card sideways and one row up or down', () => {
    expect(gridStep(10, 5, 1, 0, 4)).toBe(6);
    expect(gridStep(10, 5, -1, 0, 4)).toBe(4);
    expect(gridStep(10, 1, 0, 1, 4)).toBe(5);
    expect(gridStep(10, 5, 0, -1, 4)).toBe(1);
  });

  it('stops at the last card going down from the last row', () => {
    expect(gridStep(10, 8, 0, 1, 4)).toBe(9);
    expect(gridStep(10, 7, 0, 1, 4)).toBe(9);
    expect(gridStep(10, 9, 1, 0, 4)).toBe(9);
  });

  it('stops at the first card going up from the first row', () => {
    expect(gridStep(10, 2, 0, -1, 4)).toBe(0);
    expect(gridStep(10, 0, -1, 0, 4)).toBe(0);
  });

  it('has nowhere to go without cards', () => {
    expect(gridStep(0, -1, 1, 0, 4)).toBe(-1);
  });
});

describe('movePanelFocus in the Trophies panel', () => {
  const HEADER = 130;
  const VIEW = 800;
  const SECTION = 200;

  /** A dialog with a sticky header (Close, Jump to) over 24 sections, each with one link 40 px down, and a button at the end. */
  function trophies(jumpedTo?: number) {
    const page = { activeElement: null as unknown, querySelectorAll: () => [] };
    vi.stubGlobal('document', page);
    const end = HEADER + 24 * SECTION;
    const dialog = {
      scrollTop: 0,
      clientHeight: VIEW,
      getBoundingClientRect: () => ({ top: 0, bottom: VIEW }),
      scrollBy({ top }: { top: number }) {
        dialog.scrollTop = Math.max(0, Math.min(end + 60 - VIEW, dialog.scrollTop + top));
      },
      querySelectorAll: () => controls,
      querySelector: (selector: string) => (selector === '.trophy-nav' ? header : jumpedTo === undefined ? null : section),
    };
    const control = (name: string, box: () => { top: number; bottom: number }, order: number) => ({
      name,
      order,
      getAttribute: () => null,
      getClientRects: () => [{}],
      getBoundingClientRect: box,
      classList: { add: () => undefined },
      focus(this: object) {
        page.activeElement = this;
      },
      scrollIntoView: () => undefined,
    });
    const placed = (name: string, y: number, order: number) => control(name, () => ({ top: y - dialog.scrollTop, bottom: y + 30 - dialog.scrollTop }), order);
    const inHeader = [control('close', () => ({ top: 10, bottom: 40 }), -2), control('jump', () => ({ top: 90, bottom: 120 }), -1)];
    const controls = [...inHeader, ...Array.from({ length: 24 }, (_, i) => placed(`link${i}`, HEADER + i * SECTION + 40, i)), placed('reset', end, 24)];
    const header = { contains: (el: unknown) => inHeader.includes(el as never), getBoundingClientRect: () => ({ top: 0, bottom: HEADER }) };
    const section = { compareDocumentPosition: (el: { order: number }) => (el.order >= jumpedTo! ? 4 : 2) };
    if (jumpedTo !== undefined) dialog.scrollBy({ top: jumpedTo * SECTION });
    page.activeElement = inHeader[1];
    const press = (dir: number) => movePanelFocus(dialog as unknown as HTMLDialogElement, dir);
    const focused = () => page.activeElement as (typeof controls)[number];
    return { press, focused };
  }
  afterEach(() => vi.unstubAllGlobals());

  it.each([0, 10, 23])('goes to the first link of game %i after a jump to it', (game) => {
    const { press, focused } = trophies(game);
    press(1);
    expect(focused().name).toBe(`link${game}`);
  });

  it('starts at the top of the list when nothing was jumped to', () => {
    const { press, focused } = trophies();
    press(1);
    expect(focused().name).toBe('link0');
  });

  it('never leaves the focus behind the header or off screen, going down or up', () => {
    const { press, focused } = trophies(12);
    const visited = new Set<string>();
    for (const dir of [...Array(60).fill(1), ...Array(120).fill(-1)]) {
      const before = focused();
      press(dir);
      if (focused() === before) continue;
      visited.add(focused().name);
      const { top, bottom } = focused().getBoundingClientRect();
      if (focused().order >= 0) expect(top, focused().name).toBeGreaterThanOrEqual(HEADER);
      expect(bottom, focused().name).toBeLessThanOrEqual(VIEW);
    }
    // All the way down, then back up through every link into the header.
    expect(visited.size).toBe(27);
    expect(focused().name).toBe('close');
  });
});
