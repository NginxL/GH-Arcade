import { BLANK, FILLED, MARKED } from './clues';

/**
 * Painting cells: one press sets a state, and dragging (or moving the cursor with the button held)
 * carries that same state along the path. No Phaser here.
 */

/** FILL paints cells in, MARK puts an X on cells known to be empty. */
export type Tool = 'fill' | 'mark';

export interface Stroke {
  tool: Tool;
  /** What the stroke turns cells into, decided by its first cell. */
  target: number;
}

/** The state a tool paints. */
export function toolState(tool: Tool): number {
  return tool === 'fill' ? FILLED : MARKED;
}

/** Starts a stroke on a cell: a cell already in the tool's state is cleared, any other takes it. */
export function beginStroke(current: number, tool: Tool): Stroke {
  const state = toolState(tool);
  return { tool, target: current === state ? BLANK : state };
}

/**
 * What a cell becomes when a stroke reaches it. The first cell always takes the target. After that
 * a stroke is careful: one that paints only touches blank cells, so a drag never wipes out an X or
 * a filled cell it passes over, and one that clears only clears what its own tool painted.
 */
export function strokeResult(current: number, stroke: Stroke, first: boolean): number {
  if (first) return stroke.target;
  if (stroke.target === BLANK) return current === toolState(stroke.tool) ? BLANK : current;
  return current === BLANK ? stroke.target : current;
}

/**
 * The cells from one cell to another, as [col, row] pairs, leaving out the first and ending on the
 * last. Meant for straight runs along a row or column; a slanted pair steps along the longer side.
 */
export function cellsBetween(c0: number, r0: number, c1: number, r1: number): [number, number][] {
  const steps = Math.max(Math.abs(c1 - c0), Math.abs(r1 - r0));
  const out: [number, number][] = [];
  for (let i = 1; i <= steps; i++) out.push([Math.round(c0 + ((c1 - c0) * i) / steps), Math.round(r0 + ((r1 - r0) * i) / steps)]);
  return out;
}

/**
 * Keeps a drag on the row or column it set off along, so a wobbly finger paints a clean line. The
 * axis is fixed by the first cell the drag reaches away from where it started.
 */
export function lockToAxis(c0: number, r0: number, c: number, r: number, axis: 'h' | 'v' | null): { c: number; r: number; axis: 'h' | 'v' | null } {
  const locked = axis ?? (c === c0 && r === r0 ? null : Math.abs(c - c0) >= Math.abs(r - r0) ? 'h' : 'v');
  if (locked === 'h') return { c, r: r0, axis: locked };
  if (locked === 'v') return { c: c0, r, axis: locked };
  return { c: c0, r: r0, axis: null };
}
