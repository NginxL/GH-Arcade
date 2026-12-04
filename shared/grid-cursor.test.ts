import { describe, expect, it } from 'vitest';
import type { Dir } from './hold-repeat';
import { GridCursor } from './grid-cursor';

/** A cursor on a 4 by 3 grid, with keys that tests press and release. */
function setup() {
  const cursor = new GridCursor({ delayMs: 200, rateMs: 50 });
  cursor.setSize(4, 3);
  const down = new Set<Dir>();
  let pressed: Dir[] = [];
  const frame = (dtMs: number, press: Dir[] = []) => {
    pressed = press;
    for (const d of press) down.add(d);
    return cursor.update(
      dtMs,
      (d) => pressed.includes(d),
      (d) => down.has(d),
    );
  };
  return { cursor, down, frame };
}

describe('GridCursor', () => {
  it('starts hidden, and the first direction only shows it', () => {
    const { cursor, frame } = setup();
    expect(cursor.shown).toBe(false);
    expect(frame(16, ['right'])).toEqual([{ moved: false, col: 0, row: 0, index: 0 }]);
    expect(cursor.shown).toBe(true);
    expect([cursor.col, cursor.row]).toEqual([0, 0]);
  });

  it('moves a cell per press once shown', () => {
    const { cursor, down, frame } = setup();
    frame(16, ['right']);
    down.clear();
    frame(16);
    expect(frame(16, ['right'])).toEqual([{ moved: true, col: 1, row: 0, index: 1 }]);
    down.clear();
    frame(16);
    expect(frame(16, ['down'])).toEqual([{ moved: true, col: 1, row: 1, index: 5 }]);
    expect(cursor.index).toBe(5);
  });

  it('shows on the first of two directions pressed together and moves on the second', () => {
    const { cursor, frame } = setup();
    const steps = frame(16, ['right', 'down']);
    expect(steps.map((s) => s.moved)).toEqual([false, true]);
    expect([cursor.col, cursor.row]).toEqual([0, 1]);
  });

  it('stops at every edge and reports no step there', () => {
    const { cursor } = setup();
    cursor.press();
    expect(cursor.step('left')).toBeNull();
    expect(cursor.step('up')).toBeNull();
    cursor.moveTo(3, 2);
    expect(cursor.step('right')).toBeNull();
    expect(cursor.step('down')).toBeNull();
    expect(cursor.index).toBe(11);
    expect(cursor.step('left')).toEqual({ moved: true, col: 2, row: 2, index: 10 });
  });

  it('repeats a held direction after the delay, then at the rate', () => {
    const { cursor, frame } = setup();
    cursor.press();
    expect(frame(16, ['right'])).toHaveLength(1);
    expect(frame(100)).toEqual([]);
    expect(frame(99)).toEqual([]);
    expect(frame(1)).toHaveLength(1);
    expect(frame(49)).toEqual([]);
    expect(frame(1)).toHaveLength(1);
    expect(cursor.col).toBe(3);
    // Held against the edge, it has nowhere to go.
    expect(frame(50)).toEqual([]);
  });

  it('stops repeating when the direction is released', () => {
    const { cursor, down, frame } = setup();
    cursor.press();
    frame(16, ['right']);
    down.clear();
    expect(frame(500)).toEqual([]);
    expect(frame(500)).toEqual([]);
    expect(cursor.col).toBe(1);
  });

  it('lets the first press of an action only show the cursor', () => {
    const { cursor } = setup();
    expect(cursor.press()).toBe(false);
    expect(cursor.shown).toBe(true);
    expect(cursor.press()).toBe(true);
  });

  it('goes to the cell a pointer picks and hides', () => {
    const { cursor } = setup();
    cursor.press();
    cursor.pointAt(2, 1);
    expect(cursor.shown).toBe(false);
    expect([cursor.col, cursor.row, cursor.index]).toEqual([2, 1, 6]);
    cursor.press();
    cursor.pointAtIndex(11);
    expect(cursor.shown).toBe(false);
    expect([cursor.col, cursor.row]).toEqual([3, 2]);
    // The next key shows it where the pointer left it.
    expect(cursor.step('left')).toEqual({ moved: false, col: 3, row: 2, index: 11 });
  });

  it('hides without moving', () => {
    const { cursor } = setup();
    cursor.moveToIndex(5);
    cursor.press();
    cursor.hide();
    expect(cursor.shown).toBe(false);
    expect(cursor.index).toBe(5);
  });

  it('keeps moveTo on the grid and leaves the cursor as shown as it was', () => {
    const { cursor } = setup();
    cursor.moveTo(9, -4);
    expect([cursor.col, cursor.row]).toEqual([3, 0]);
    expect(cursor.shown).toBe(false);
    cursor.press();
    cursor.moveToIndex(6);
    expect([cursor.col, cursor.row]).toEqual([2, 1]);
    expect(cursor.shown).toBe(true);
  });

  it('tracks the cell under the mouse and says when it changed', () => {
    const { cursor } = setup();
    expect(cursor.hoverIndex).toBe(-1);
    expect(cursor.hoverAt(1, 2)).toBe(true);
    expect(cursor.hoverAt(1, 2)).toBe(false);
    expect([cursor.hoverCol, cursor.hoverRow, cursor.hoverIndex]).toEqual([1, 2, 9]);
    expect(cursor.hoverAtIndex(9)).toBe(false);
    expect(cursor.hoverAtIndex(3)).toBe(true);
    expect([cursor.hoverCol, cursor.hoverRow]).toEqual([3, 0]);
    expect(cursor.hoverAtIndex(-1)).toBe(true);
    expect([cursor.hoverCol, cursor.hoverRow, cursor.hoverIndex]).toEqual([-1, -1, -1]);
    expect(cursor.hoverAtIndex(-1)).toBe(false);
    // A cell off the grid is no cell.
    expect(cursor.hoverAt(4, 0)).toBe(false);
    cursor.hoverAt(0, 0);
    cursor.clearHover();
    expect(cursor.hoverIndex).toBe(-1);
  });

  it('keeps the cursor on a smaller grid and drops the hover', () => {
    const { cursor } = setup();
    cursor.moveTo(3, 2);
    cursor.hoverAt(3, 2);
    cursor.setSize(2, 2);
    expect([cursor.col, cursor.row, cursor.index]).toEqual([1, 1, 3]);
    expect(cursor.hoverIndex).toBe(-1);
    expect(cursor.step('right')).not.toBeNull();
  });

  it('resets for a new run: hidden, no hover, no held direction, same cell', () => {
    const { cursor, frame } = setup();
    cursor.press();
    frame(16, ['right']);
    cursor.hoverAt(2, 2);
    cursor.reset();
    expect(cursor.shown).toBe(false);
    expect(cursor.hoverIndex).toBe(-1);
    expect(cursor.col).toBe(1);
    // Right is still held from before the reset, and must not repeat.
    expect(frame(1000)).toEqual([]);
    expect(frame(1000)).toEqual([]);
  });
});
