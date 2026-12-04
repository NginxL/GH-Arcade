/**
 * Neon Circuit's rules: a grid of wire tiles, one of them the power source. The player turns tiles
 * until every tile is wired to the source and no wire end is left open. No Phaser here.
 *
 * A tile is a mask of the sides its wires reach (N, E, S, W bits). Cells are indexed row by row.
 */

export const N = 1;
export const E = 2;
export const S = 4;
export const W = 8;

/** The four sides in clockwise order, with the step to the neighbor on that side. */
export const SIDES: readonly { bit: number; dc: number; dr: number }[] = [
  { bit: N, dc: 0, dr: -1 },
  { bit: E, dc: 1, dr: 0 },
  { bit: S, dc: 0, dr: 1 },
  { bit: W, dc: -1, dr: 0 },
];

export type Shape = 'end' | 'straight' | 'elbow' | 'tee' | 'cross';

/** Each shape as it is drawn before any turn. Every tile mask is one of these turned 0 to 3 times. */
export const SHAPE_MASK: Readonly<Record<Shape, number>> = {
  end: N,
  straight: N | S,
  elbow: N | E,
  tee: N | E | S,
  cross: N | E | S | W,
};

export interface Board {
  cols: number;
  rows: number;
  /** The index of the power source. */
  source: number;
  /** Each tile as it is turned now. */
  masks: number[];
  /** The wiring the board was built from: one arrangement that solves it. */
  solution: number[];
  /** The fewest quarter turns that take the scrambled board back to `solution`. */
  par: number;
}

/** The side opposite `bit`. */
export function opposite(bit: number): number {
  return bit === N ? S : bit === S ? N : bit === E ? W : E;
}

/** A mask turned clockwise by `turns` quarter turns (negative turns go the other way). */
export function rotate(mask: number, turns: number): number {
  const t = ((turns % 4) + 4) % 4;
  return ((mask << t) | (mask >> (4 - t))) & 15;
}

/** How many sides a mask reaches. */
export function arms(mask: number): number {
  return (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1) + ((mask >> 3) & 1);
}

/** The shape of a tile, and how many clockwise quarter turns from its drawn position it is at. */
export function shapeOf(mask: number): { shape: Shape; turns: number } {
  const count = arms(mask);
  const shape: Shape = count === 4 ? 'cross' : count === 3 ? 'tee' : count === 1 ? 'end' : mask === (N | S) || mask === (E | W) ? 'straight' : 'elbow';
  const base = SHAPE_MASK[shape];
  for (let turns = 0; turns < 4; turns++) if (rotate(base, turns) === mask) return { shape, turns };
  // Only an empty mask gets here; the generator never makes one.
  return { shape: 'end', turns: 0 };
}

/** The fewest quarter turns, either way, that take `from` to `to` (0 if they are the same). */
export function turnsBetween(from: number, to: number): number {
  let best = Infinity;
  for (let t = 0; t < 4; t++) if (rotate(from, t) === to) best = Math.min(best, t, 4 - t);
  return best;
}

/** The neighbor of `index` on the side `bit`, or -1 at the edge of the board. */
export function neighbor(cols: number, rows: number, index: number, bit: number): number {
  const side = SIDES.find((s) => s.bit === bit);
  if (!side) return -1;
  const c = (index % cols) + side.dc;
  const r = Math.floor(index / cols) + side.dr;
  return c >= 0 && c < cols && r >= 0 && r < rows ? r * cols + c : -1;
}

/**
 * A random spanning tree over the grid, as the mask of each tile. `winding` is the chance of growing
 * on from the newest tile rather than from a random earlier one.
 */
export function buildTree(cols: number, rows: number, next: () => number, winding: number): number[] {
  const size = cols * rows;
  const masks = new Array<number>(size).fill(0);
  const seen = new Array<boolean>(size).fill(false);
  const start = Math.floor(next() * size);
  seen[start] = true;
  const active = [start];
  while (active.length) {
    const at = next() < winding ? active.length - 1 : Math.floor(next() * active.length);
    const cell = active[at];
    const open = SIDES.filter((s) => {
      const n = neighbor(cols, rows, cell, s.bit);
      return n >= 0 && !seen[n];
    });
    if (!open.length) {
      active.splice(at, 1);
      continue;
    }
    const side = open[Math.floor(next() * open.length)];
    const n = neighbor(cols, rows, cell, side.bit);
    masks[cell] |= side.bit;
    masks[n] |= opposite(side.bit);
    seen[n] = true;
    active.push(n);
  }
  return masks;
}

/**
 * A new board: a random tree of wires, a source on one of its tiles, and every tile turned at
 * random. `next` is a random source like Math.random; the same sequence gives the same board. The
 * board is never handed over already solved. Needs at least two tiles.
 */
export function generateBoard(cols: number, rows: number, next: () => number, winding = 0.6): Board {
  const size = cols * rows;
  const solution = buildTree(cols, rows, next, winding);
  const source = Math.floor(next() * size);
  const masks = solution.map((mask) => rotate(mask, Math.floor(next() * 4)));
  const board: Board = { cols, rows, source, masks, solution, par: 0 };
  if (isSolved(board)) {
    // Every tree has a dead end, and a dead end turned away from its wire leaves the board unsolved.
    const leaf = solution.findIndex((mask) => arms(mask) === 1);
    masks[leaf] = rotate(masks[leaf], 1);
  }
  board.par = masks.reduce((sum, mask, i) => sum + turnsBetween(mask, solution[i]), 0);
  return board;
}

/** Turns one tile a quarter turn: clockwise for `dir` 1, counter-clockwise for -1. */
export function turnTile(board: Board, index: number, dir: 1 | -1): void {
  board.masks[index] = rotate(board.masks[index], dir);
}

/** True when the wire on side `bit` of `index` meets a wire coming back from the neighbor. */
export function linked(board: Board, index: number, bit: number): boolean {
  if (!(board.masks[index] & bit)) return false;
  const n = neighbor(board.cols, board.rows, index, bit);
  return n >= 0 && (board.masks[n] & opposite(bit)) !== 0;
}

/**
 * How far each tile is from the source along joined wires, in tiles: 0 for the source, -1 for a
 * tile the power does not reach.
 */
export function powerDepths(board: Board): number[] {
  const depth = new Array<number>(board.masks.length).fill(-1);
  depth[board.source] = 0;
  const queue = [board.source];
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    for (const { bit } of SIDES) {
      if (!linked(board, cell, bit)) continue;
      const n = neighbor(board.cols, board.rows, cell, bit);
      if (depth[n] >= 0) continue;
      depth[n] = depth[cell] + 1;
      queue.push(n);
    }
  }
  return depth;
}

/** Which tiles have power. */
export function litTiles(board: Board): boolean[] {
  return powerDepths(board).map((d) => d >= 0);
}

/** How many wire ends point at a wall or at a tile that does not point back. */
export function looseEnds(board: Board): number {
  let count = 0;
  for (let i = 0; i < board.masks.length; i++) {
    for (const { bit } of SIDES) if (board.masks[i] & bit && !linked(board, i, bit)) count++;
  }
  return count;
}

/** Solved: power reaches every tile and no wire end is left open. */
export function isSolved(board: Board): boolean {
  return looseEnds(board) === 0 && powerDepths(board).every((d) => d >= 0);
}

/** The cell one step from `index` by (dc, dr), staying put at the edge of the board. */
export function moveCursor(board: Board, index: number, dc: number, dr: number): number {
  const c = (index % board.cols) + dc;
  const r = Math.floor(index / board.cols) + dr;
  return c >= 0 && c < board.cols && r >= 0 && r < board.rows ? r * board.cols + c : index;
}
