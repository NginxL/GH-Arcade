import { describe, expect, it } from 'vitest';
import { BLANK, FILLED, MARKED } from './clues';
import { beginStroke, cellsBetween, lockToAxis, strokeResult, toolState } from './paint';

describe('strokes', () => {
  it('paints the tool state on a cell that does not have it, and clears one that does', () => {
    expect(toolState('fill')).toBe(FILLED);
    expect(toolState('mark')).toBe(MARKED);
    expect(beginStroke(BLANK, 'fill')).toEqual({ tool: 'fill', target: FILLED });
    expect(beginStroke(MARKED, 'fill')).toEqual({ tool: 'fill', target: FILLED });
    expect(beginStroke(FILLED, 'fill')).toEqual({ tool: 'fill', target: BLANK });
    expect(beginStroke(BLANK, 'mark')).toEqual({ tool: 'mark', target: MARKED });
    expect(beginStroke(FILLED, 'mark')).toEqual({ tool: 'mark', target: MARKED });
    expect(beginStroke(MARKED, 'mark')).toEqual({ tool: 'mark', target: BLANK });
  });

  it('always gives the first cell the target', () => {
    for (const tool of ['fill', 'mark'] as const) {
      for (const current of [BLANK, FILLED, MARKED]) {
        const stroke = beginStroke(current, tool);
        expect(strokeResult(current, stroke, true)).toBe(stroke.target);
      }
    }
  });

  it('carries a fill over blank cells only', () => {
    const stroke = beginStroke(BLANK, 'fill');
    expect(strokeResult(BLANK, stroke, false)).toBe(FILLED);
    expect(strokeResult(MARKED, stroke, false)).toBe(MARKED);
    expect(strokeResult(FILLED, stroke, false)).toBe(FILLED);
  });

  it('carries an X over blank cells only', () => {
    const stroke = beginStroke(BLANK, 'mark');
    expect(strokeResult(BLANK, stroke, false)).toBe(MARKED);
    expect(strokeResult(FILLED, stroke, false)).toBe(FILLED);
    expect(strokeResult(MARKED, stroke, false)).toBe(MARKED);
  });

  it('clears only what its own tool painted', () => {
    const unfill = beginStroke(FILLED, 'fill');
    expect(strokeResult(FILLED, unfill, false)).toBe(BLANK);
    expect(strokeResult(MARKED, unfill, false)).toBe(MARKED);
    expect(strokeResult(BLANK, unfill, false)).toBe(BLANK);
    const unmark = beginStroke(MARKED, 'mark');
    expect(strokeResult(MARKED, unmark, false)).toBe(BLANK);
    expect(strokeResult(FILLED, unmark, false)).toBe(FILLED);
  });
});

describe('cellsBetween', () => {
  it('lists the cells after the first up to the last', () => {
    expect(cellsBetween(1, 2, 4, 2)).toEqual([[2, 2], [3, 2], [4, 2]]);
    expect(cellsBetween(3, 4, 3, 2)).toEqual([[3, 3], [3, 2]]);
  });

  it('is empty for the same cell', () => {
    expect(cellsBetween(2, 2, 2, 2)).toEqual([]);
  });
});

describe('lockToAxis', () => {
  it('has no axis until the drag leaves its first cell', () => {
    expect(lockToAxis(3, 3, 3, 3, null)).toEqual({ c: 3, r: 3, axis: null });
  });

  it('locks to the row or column the drag sets off along', () => {
    expect(lockToAxis(3, 3, 4, 3, null)).toEqual({ c: 4, r: 3, axis: 'h' });
    expect(lockToAxis(3, 3, 3, 1, null)).toEqual({ c: 3, r: 1, axis: 'v' });
    // A fast drag can skip cells: the longer side wins.
    expect(lockToAxis(3, 3, 4, 6, null)).toEqual({ c: 3, r: 6, axis: 'v' });
  });

  it('stays on its axis afterwards', () => {
    expect(lockToAxis(3, 3, 6, 5, 'h')).toEqual({ c: 6, r: 3, axis: 'h' });
    expect(lockToAxis(3, 3, 6, 5, 'v')).toEqual({ c: 3, r: 5, axis: 'v' });
    // Back over the start, the axis holds.
    expect(lockToAxis(3, 3, 3, 3, 'h')).toEqual({ c: 3, r: 3, axis: 'h' });
  });
});
